import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, Subject } from 'rxjs';
import { Connectivity } from './connectivity';
import { MobileAccess, mobileAccessFor, MobileUser } from './mobile-access';
import { OfflineCache } from './offline-cache';
import { SessionToken } from './session-token';
import { TokenStore } from './token-store';

/**
 * - `restoring`: reading the stored token and checking it with the API (splash screen);
 * - `unreachable`: a token is stored but the API can't be reached; nothing is discarded;
 * - `signed-out` / `signed-in`.
 */
export type SessionStatus = 'restoring' | 'unreachable' | 'signed-out' | 'signed-in';

/** Why the sign-in form failed, mapped to the Spanish message the screen shows. */
export type SignInError = 'offline' | 'credentials' | 'unverified' | 'too-many' | 'unknown';

export const SIGN_IN_ERROR_MESSAGES: Record<SignInError, string> = {
  offline: 'No hay conexión a internet. Necesitas conexión para iniciar sesión.',
  credentials: 'Correo o contraseña incorrectos.',
  unverified: 'Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.',
  'too-many': 'Demasiados intentos. Espera un momento e intenta de nuevo.',
  unknown: 'No pudimos iniciar sesión. Intenta de nuevo.',
};

export class SignInFailed extends Error {
  constructor(readonly reason: SignInError) {
    super(SIGN_IN_ERROR_MESSAGES[reason]);
  }
}

interface SignInResponse {
  token?: string | null;
}

/**
 * The phone's session (MOB-001-S01).
 *
 * Sign-in uses Better Auth's email endpoint; with the bearer plugin it returns the session token,
 * which is kept in secure storage (FR-MOB-001.3) and sent as `Authorization: Bearer` (BR-MOB-001.2).
 * Sign-out ends the session on the server first and then forgets everything stored on the phone
 * (FR-MOB-001.4). An expired or revoked session sends the user back to sign-in (FRD §7).
 */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #store = inject(TokenStore);
  readonly #token = inject(SessionToken);
  readonly #offline = inject(OfflineCache);
  readonly #connectivity = inject(Connectivity);

  readonly #status = signal<SessionStatus>('restoring');
  readonly #user = signal<MobileUser | null>(null);
  readonly #expired = signal(false);
  #restoring: Promise<void> | null = null;

  readonly status = this.#status.asReadonly();
  readonly user = this.#user.asReadonly();
  /** True after the API ended the session; the sign-in screen explains it once. */
  readonly expired = this.#expired.asReadonly();
  /**
   * Work that needs the session one last time before signing out, e.g. removing this phone's push
   * registration (FR-MOB-002.2). Failures are ignored: the user asked to leave.
   */
  readonly #beforeSignOut: (() => Promise<void>)[] = [];

  /** Emits after the session is forgotten on this phone, so other state can clear itself. */
  readonly signedOut = new Subject<void>();
  readonly access = computed<MobileAccess | null>(() => {
    const user = this.#user();
    return user ? mobileAccessFor(user) : null;
  });

  constructor() {
    this.#token.rejected.subscribe(() => void this.#onSessionRejected());
  }

  /** Resolves once the stored session has been checked. Safe to call many times. */
  ready(): Promise<void> {
    this.#restoring ??= this.#restore();
    return this.#restoring;
  }

  /** Retry after `unreachable`. */
  async retry(): Promise<void> {
    this.#restoring = this.#restore();
    await this.#restoring;
  }

  async signIn(email: string, password: string): Promise<MobileAccess> {
    let token: string | null | undefined;
    try {
      const response = await firstValueFrom(
        this.#http.post<SignInResponse>(
          '/api/auth/sign-in/email',
          { email: email.trim(), password, rememberMe: true },
          { observe: 'response' },
        ),
      );
      token = response.body?.token ?? response.headers.get('set-auth-token');
    } catch (error) {
      throw new SignInFailed(signInErrorOf(error));
    }
    if (!token) {
      throw new SignInFailed('unknown');
    }

    this.#token.value.set(token);
    try {
      const user = await this.#loadUser();
      await this.#store.write(token);
      this.#remember(token, user);
      this.#user.set(user);
      this.#expired.set(false);
      this.#status.set('signed-in');
      return mobileAccessFor(user);
    } catch (error) {
      this.#token.value.set(null);
      throw new SignInFailed(signInErrorOf(error));
    }
  }

  /**
   * Ends the session on the server, then removes everything this phone keeps for it. The local part
   * always runs, even offline: the user asked to leave.
   */
  /** Registers work to run while the session is still valid, before signing out. */
  onBeforeSignOut(hook: () => Promise<void>): void {
    this.#beforeSignOut.push(hook);
  }

  async signOut(): Promise<void> {
    if (this.#token.value()) {
      if (this.#beforeSignOut.length) {
        await Promise.all(this.#beforeSignOut.map((hook) => hook().catch(() => undefined)));
      }
      try {
        await firstValueFrom(this.#http.post('/api/auth/sign-out', {}));
      } catch {
        // Offline or already expired: the server session ends on its own when it expires.
      }
    }
    await this.#forgetLocally();
    this.#expired.set(false);
    await this.#router.navigateByUrl('/sign-in', { replaceUrl: true });
  }

  /**
   * The server already ended every session of this user (MOB-001-S04: a deletion request), so only
   * the phone's part is left: forget the token, the user and what was kept.
   */
  async endedOnServer(): Promise<void> {
    await this.#forgetLocally();
    this.#expired.set(false);
  }

  async #restore(): Promise<void> {
    this.#status.set('restoring');
    const token = await this.#store.read();
    if (!token) {
      this.#status.set('signed-out');
      return;
    }
    this.#token.value.set(token);
    this.#offline.prune();
    try {
      const user = await this.#loadUser();
      this.#remember(token, user);
      this.#user.set(user);
      this.#status.set('signed-in');
    } catch (error) {
      if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
        await this.#forgetLocally();
        this.#expired.set(true);
        return;
      }
      // MOB-003-S06 (FR-MOB-003.11): offline, open with the last signed-in user to read what the phone
      // kept; the server checks the session again on the first request that gets through.
      const known = error instanceof HttpErrorResponse && error.status === 0 ? this.#offline.readSession(token) : null;
      if (known) {
        this.#offline.setUser(known.id);
        this.#connectivity.markOffline();
        this.#user.set(known);
        this.#status.set('signed-in');
        return;
      }
      // Offline with nothing kept, or the API is down: keep the stored session and let the user retry.
      this.#status.set('unreachable');
    }
  }

  /** MOB-003-S06: the cache belongs to this user, and the app can open offline with this session. */
  #remember(token: string, user: MobileUser): void {
    this.#offline.setUser(user.id);
    this.#offline.saveSession(token, user);
  }

  #loadUser(): Promise<MobileUser> {
    return firstValueFrom(this.#http.get<MobileUser>('/api/v1/auth/me'));
  }

  async #onSessionRejected(): Promise<void> {
    if (this.#status() !== 'signed-in') {
      return;
    }
    await this.#forgetLocally();
    this.#expired.set(true);
    await this.#router.navigateByUrl('/sign-in', { replaceUrl: true });
  }

  /**
   * Removes the token and the user from the phone, then tells `signedOut` subscribers (the chosen
   * school and its branding, MOB-001-S02), and the data kept for reading offline (MOB-003-S06,
   * BR-MOB-003.4). This phone's push registration (MOB-002) hooks in before (FR-MOB-001.4).
   */
  async #forgetLocally(): Promise<void> {
    this.#token.value.set(null);
    this.#user.set(null);
    this.#status.set('signed-out');
    this.#offline.clear();
    await this.#store.clear();
    this.signedOut.next();
  }
}

export function signInErrorOf(error: unknown): SignInError {
  if (!(error instanceof HttpErrorResponse)) {
    return 'unknown';
  }
  if (error.status === 0) {
    return 'offline';
  }
  if (error.status === 401) {
    return 'credentials';
  }
  if (error.status === 403) {
    // Better Auth answers 403 for an unverified email, and also for a request from an origin it
    // doesn't trust (a build/server misconfiguration, not the user's fault).
    const code = (error.error as { code?: string } | null)?.code;
    return code === 'EMAIL_NOT_VERIFIED' ? 'unverified' : 'unknown';
  }
  if (error.status === 429) {
    return 'too-many';
  }
  return 'unknown';
}
