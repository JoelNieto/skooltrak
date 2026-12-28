import { Toast } from '#/ui';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  ApplicationRef,
  computed,
  effect,
  inject,
  linkedSignal,
  makeStateKey,
  PLATFORM_ID,
  Service,
  signal,
  TransferState,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import Auth from '../auth/auth';
import { DeviceLanguage, isLanguage } from './device-language';
import { I18n, Language } from './i18n/i18n';
import { SignedOutLanguage } from './signed-out-language';

/** What `PATCH /api/v1/auth/me/language` answers, and `GET /api/v1/auth/me` includes. */
export type UserLanguage = {
  language: Language | null;
  organizationLanguage: Language | null;
  effectiveLanguage: Language;
};

export const LANGUAGE_STORAGE_KEY = 'skooltrak-language';

/** The language the server rendered the page in. */
export const SERVER_LANGUAGE = makeStateKey<Language | null>('skooltrak-server-language');

/**
 * LOC-001: which language is on screen. Signed in, it comes from `/auth/me`; the browser only remembers it
 * so the next load doesn't start in Spanish and switch. Signed out, `SignedOutLanguage` decides it.
 */
@Service()
export class LanguageService {
  readonly #browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly #http = inject(HttpClient);
  readonly #auth = inject(Auth);
  readonly #toasts = inject(Toast);
  readonly #i18n = inject(I18n);
  readonly #signedOut = inject(SignedOutLanguage);
  readonly #state = inject(TransferState);

  /**
   * On a server-rendered page, the browser starts in the server's language so that hydration matches. The
   * normal rule takes over once the app is stable, or as soon as the switch is used.
   */
  readonly #server = linkedSignal<Language | null, Language | null>({
    source: inject(DeviceLanguage).choice,
    computation: (_, previous) => (previous || !this.#browser ? null : this.#state.get(SERVER_LANGUAGE, null)),
  });

  /** A choice on screen that the server hasn't confirmed yet. */
  readonly #pending = signal<{ choice: Language | null } | null>(null);
  readonly #user = computed(() => this.#auth.user() as Partial<UserLanguage> | null);

  /** The user's own choice; `null` follows the organization. */
  readonly choice = computed(() => {
    const pending = this.#pending();
    return pending ? pending.choice : (this.#user()?.language ?? null);
  });
  readonly organizationLanguage = computed((): Language => this.#user()?.organizationLanguage ?? 'es');

  readonly #target = computed((): Language => {
    const server = this.#server();
    if (server) return server;
    if (!this.#auth.isAuthenticated()) return this.#signedOut.language();
    const pending = this.#pending();
    if (pending) return pending.choice ?? this.#user()?.organizationLanguage ?? this.#signedOut.language();
    const user = this.#user();
    // Not loaded yet: the remembered language, else the one on screen, so signing in doesn't change it twice.
    if (!user) return this.#remembered() ?? this.#wanted;
    // BR-LOC-001.2: no choice and no organization follows the signed-out rule.
    if (!user.language && user.organizationLanguage === null) return this.#signedOut.language();
    return user.effectiveLanguage ?? 'es';
  });

  /** The last language asked for: a slower download of an earlier one must not win. */
  #wanted: Language = 'es';
  /** Counts choices (and sign-outs); an answer to an older one changes nothing on screen. */
  #latest = 0;
  /** Saves go one at a time, so the server ends on the last choice too. */
  #saving: Promise<void> = Promise.resolve();

  constructor() {
    effect(() => {
      const language = this.#target();
      untracked(() => void this.#apply(language));
    });
    effect(() => {
      if (!this.#auth.isAuthenticated()) {
        untracked(() => {
          this.#latest++;
          this.#pending.set(null);
        });
        this.#remember(null);
        return;
      }
      const user = this.#user();
      if (!user?.effectiveLanguage) return;
      const signedOutRule = !user.language && user.organizationLanguage === null;
      this.#remember(signedOutRule ? this.#signedOut.language() : user.effectiveLanguage);
    });
    if (this.#browser && untracked(this.#server)) {
      const app = inject(ApplicationRef);
      afterNextRender(() => void app.whenStable().then(() => this.#server.set(null)));
    }
  }

  /** Resolves once the current user's language is on screen. */
  async ready(): Promise<void> {
    await this.#apply(this.#target());
    if (!this.#browser) this.#state.set(SERVER_LANGUAGE, this.#i18n.language());
  }

  /** LOC-001-S02: an admin saved a new organization default; their own screen follows it unless they chose one. */
  organizationChanged(defaultLanguage: Language): Promise<void> {
    this.#auth.patchUser({
      organizationLanguage: defaultLanguage,
      effectiveLanguage: this.choice() ?? defaultLanguage,
    });
    return this.ready();
  }

  /** Shows the choice at once and saves it; a failed save brings the previous language back. */
  choose(choice: Language | null): Promise<void> {
    if (choice === this.choice()) return this.#saving;
    const turn = ++this.#latest;
    this.#pending.set({ choice });
    const shown = this.#apply(this.#target());
    this.#saving = this.#saving.then(() => this.#save(choice, turn, shown));
    return this.#saving;
  }

  async #save(choice: Language | null, turn: number, shown: Promise<boolean>): Promise<void> {
    if (turn !== this.#latest) return;
    try {
      if (!(await shown)) throw new Error('Language download failed');
      const saved = await firstValueFrom(
        this.#http.patch<UserLanguage>('/api/v1/auth/me/language', { language: choice }),
      );
      if (!this.#auth.isAuthenticated()) return;
      // Patched in place: reloading the user would swap the open page for a loader.
      this.#auth.patchUser(saved);
      if (turn === this.#latest) this.#pending.set(null);
    } catch {
      if (turn !== this.#latest) return;
      this.#pending.set(null);
      void this.#apply(this.#target());
      this.#toasts.showError(this.#i18n.t('language.saveFailed'));
    }
  }

  #apply(language: Language): Promise<boolean> {
    this.#wanted = language;
    if (this.#i18n.isLoaded(language)) {
      this.#i18n.activate(language);
      return Promise.resolve(true);
    }
    return this.#i18n.load(language).then((loaded) => {
      // A failed download leaves what Transloco fell back to; `<html lang>` still has to match it.
      if (this.#wanted === language) this.#i18n.activate(loaded ? language : this.#i18n.language());
      return loaded;
    });
  }

  /** Storage can be blocked (private windows, site settings); the language then only loses the head start. */
  #remembered(): Language | null {
    if (!this.#browser) return null;
    try {
      const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      return isLanguage(stored) ? stored : null;
    } catch {
      return null;
    }
  }

  #remember(language: Language | null): void {
    if (!this.#browser) return;
    try {
      if (language) localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      else localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    } catch {
      // Ignored: see `#remembered`.
    }
  }
}
