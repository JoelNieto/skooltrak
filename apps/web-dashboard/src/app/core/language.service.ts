import { Toast } from '#/ui';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import Auth from '../auth/auth';
import { I18n, Language } from './i18n/i18n';

/** What `PATCH /api/v1/auth/me/language` answers, and `GET /api/v1/auth/me` includes. */
export type UserLanguage = {
  language: Language | null;
  organizationLanguage: Language | null;
  effectiveLanguage: Language;
};

export const LANGUAGE_STORAGE_KEY = 'skooltrak-language';

/**
 * LOC-001-S01: which language the signed-in user sees. It comes from `/auth/me`; the browser only remembers
 * it so the next load doesn't start in Spanish and switch. Signed out, everything is Spanish.
 */
@Service()
export class LanguageService {
  readonly #browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly #http = inject(HttpClient);
  readonly #auth = inject(Auth);
  readonly #toasts = inject(Toast);
  readonly #i18n = inject(I18n);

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
    if (!this.#auth.isAuthenticated()) return 'es';
    const pending = this.#pending();
    if (pending) return pending.choice ?? this.organizationLanguage();
    const user = this.#user();
    return user ? (user.effectiveLanguage ?? 'es') : this.#remembered();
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
      const language = this.#user()?.effectiveLanguage;
      if (language) this.#remember(language);
    });
  }

  /** Resolves once the current user's language is on screen. */
  async ready(): Promise<void> {
    await this.#apply(this.#target());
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
  #remembered(): Language {
    if (!this.#browser) return 'es';
    try {
      return localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'es';
    } catch {
      return 'es';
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
