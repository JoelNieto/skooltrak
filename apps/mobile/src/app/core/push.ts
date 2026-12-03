import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { resolveAppLink } from './app-links';
import { MySchools } from './my-schools';
import { Session } from './session';

/** The part of `@capacitor-firebase/messaging` the app uses; replaced in tests. */
export interface PushPlugin {
  checkPermissions(): Promise<{ receive: string }>;
  requestPermissions(): Promise<{ receive: string }>;
  getToken(): Promise<{ token: string }>;
  deleteToken(): Promise<void>;
  addListener(event: 'tokenReceived', fn: (e: { token: string }) => void): Promise<unknown>;
  addListener(
    event: 'notificationActionPerformed',
    fn: (e: { notification: { data?: unknown } }) => void,
  ): Promise<unknown>;
}

/**
 * The push plugin. None for now: `@capacitor-firebase/messaging` was taken out of the native app
 * (2026-12-03) until Firebase is set up, so the app runs with push off everywhere ('unsupported').
 * Reinstalling it means providing `FirebaseMessaging` here on native platforms again (see
 * docs/product/slices/MOB-002-S01-push-direct-message.md).
 */
export const PUSH_PLUGIN = new InjectionToken<PushPlugin | null>('PUSH_PLUGIN', {
  providedIn: 'root',
  factory: () => null,
});

/** `unsupported`: no push here (browser). Otherwise the system permission. */
export type PushStatus = 'unsupported' | 'prompt' | 'granted' | 'denied';

const INTRO_KEY = 'skooltrak.push.intro';

/**
 * MOB-002-S01, app side.
 * - FR .1: after the first sign-in the app explains why it wants notifications, then asks for the
 *   system permission; refusing changes nothing else, and Mi cuenta says how to turn them on.
 * - FR .2: while signed in, the phone is registered (`POST /me/devices`), again whenever FCM
 *   refreshes the token; signing out removes it (`DELETE /me/devices/:token`) and the FCM token.
 * - FR .6 / MOB-004 FR .3: tapping a notification opens its `deepLink` in the right school.
 * Push never blocks anything: every failure is swallowed and the app keeps working.
 */
@Injectable({ providedIn: 'root' })
export class Push {
  readonly #plugin = inject(PUSH_PLUGIN);
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #session = inject(Session);
  readonly #schools = inject(MySchools);

  readonly #status = signal<PushStatus>(this.#plugin ? 'prompt' : 'unsupported');
  readonly status = this.#status.asReadonly();
  #token: string | null = null;
  #listening = false;

  constructor() {
    this.#session.onBeforeSignOut(() => this.#unregister());
  }

  /**
   * Called once the guardian is in the family app. Registers the phone if notifications are
   * allowed, or shows the explanation the first time (FR .1).
   */
  async start(): Promise<void> {
    if (!this.#plugin) return;
    await this.listen();
    const status = await this.#check();
    if (status === 'granted') {
      await this.#register();
    } else if (status === 'prompt' && !this.#introSeen()) {
      await this.#router.navigate(['/notifications-intro']);
    }
  }

  /** Listeners for token refreshes and taps; safe to call early (cold start from a tap). */
  async listen(): Promise<void> {
    if (!this.#plugin || this.#listening) return;
    this.#listening = true;
    await this.#plugin.addListener('tokenReceived', (e) => void this.#register(e.token));
    await this.#plugin.addListener('notificationActionPerformed', (e) => void this.open(e.notification.data));
  }

  /** FR .1: the guardian chose to turn notifications on. */
  async enable(): Promise<PushStatus> {
    this.#markIntroSeen();
    if (!this.#plugin) return 'unsupported';
    try {
      const { receive } = await this.#plugin.requestPermissions();
      this.#status.set(asStatus(receive));
      if (receive === 'granted') await this.#register();
    } catch {
      // Leave the status as it was; Mi cuenta offers to try again.
    }
    return this.#status();
  }

  /** FR .1: "Ahora no". The app works the same; Mi cuenta offers it later. */
  later(): void {
    this.#markIntroSeen();
  }

  /** FR .6: open the item a notification is about, in its organization. */
  async open(data: unknown): Promise<void> {
    const link = typeof data === 'object' && data ? (data as Record<string, unknown>)['deepLink'] : null;
    const resolved = typeof link === 'string' ? resolveAppLink(link) : null;
    if (!resolved) return;
    await this.#session.ready();
    // Signed out or not a guardian: MOB-004-S03 adds "sign in, then continue".
    if (this.#session.status() !== 'signed-in' || this.#session.access() !== 'family') return;
    if (resolved.organizationId) {
      const ok = await this.#schools.chooseOrganization(resolved.organizationId).catch(() => false);
      if (!ok) return;
    } else {
      await this.#schools.restore();
    }
    await this.#router.navigate(resolved.route, { queryParams: resolved.queryParams });
  }

  async #check(): Promise<PushStatus> {
    try {
      const { receive } = await (this.#plugin as PushPlugin).checkPermissions();
      this.#status.set(asStatus(receive));
    } catch {
      // Unknown: keep the current status.
    }
    return this.#status();
  }

  async #register(token?: string): Promise<void> {
    if (!this.#plugin || this.#session.status() !== 'signed-in') return;
    try {
      const value = token ?? (await this.#plugin.getToken()).token;
      if (!value) return;
      const info = await App.getInfo().catch(() => null);
      await firstValueFrom(
        this.#http.post('/api/v1/me/devices', {
          token: value,
          platform: Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID',
          environment: environment.name,
          appVersion: info?.version,
          locale: navigator.language?.slice(0, 20),
        }),
      );
      this.#token = value;
    } catch {
      // No Firebase config in this build, or offline: try again on the next launch.
    }
  }

  async #unregister(): Promise<void> {
    const token = this.#token;
    this.#token = null;
    if (!this.#plugin || !token) return;
    try {
      await firstValueFrom(this.#http.delete(`/api/v1/me/devices/${encodeURIComponent(token)}`));
    } finally {
      await this.#plugin.deleteToken().catch(() => undefined);
    }
  }

  #introKey(): string | null {
    const userId = this.#session.user()?.id;
    return userId ? `${INTRO_KEY}.${userId}` : null;
  }

  #introSeen(): boolean {
    const key = this.#introKey();
    try {
      return !!key && localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  #markIntroSeen(): void {
    const key = this.#introKey();
    try {
      if (key) localStorage.setItem(key, '1');
    } catch {
      // Storage unavailable: the explanation may show again; harmless.
    }
  }
}

function asStatus(receive: string): PushStatus {
  if (receive === 'granted') return 'granted';
  if (receive === 'denied') return 'denied';
  return 'prompt';
}
