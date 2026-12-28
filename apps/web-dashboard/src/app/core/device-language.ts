import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, REQUEST, Service, signal } from '@angular/core';
import type { Language } from './i18n/i18n';

export const LANGUAGE_COOKIE = 'skooltrak-lang';
const ONE_YEAR_S = 365 * 24 * 60 * 60;

export function isLanguage(value: unknown): value is Language {
  return value === 'es' || value === 'en';
}

/**
 * LOC-001-S05: the language chosen with the ES / EN switch on this device. A cookie, because the server
 * renders `/login` and has to read it. Anything but `es` or `en` counts as no choice.
 */
@Service()
export class DeviceLanguage {
  readonly #document = inject(DOCUMENT);
  readonly #browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly #request = inject(REQUEST, { optional: true });
  readonly #choice = signal(this.#read());

  readonly choice = this.#choice.asReadonly();

  /** Only the switch calls this. With cookies blocked the choice lasts while the page is open. */
  choose(language: Language): void {
    this.#choice.set(language);
    if (!this.#browser) return;
    try {
      const secure = this.#document.location?.protocol === 'https:' ? '; Secure' : '';
      this.#document.cookie = `${LANGUAGE_COOKIE}=${language}; Path=/; Max-Age=${ONE_YEAR_S}; SameSite=Lax${secure}`;
    } catch {
      // Ignored: the signal above keeps it for this page.
    }
  }

  #read(): Language | null {
    try {
      const cookies = this.#browser ? this.#document.cookie : (this.#request?.headers.get('cookie') ?? '');
      const value = cookies.match(new RegExp(`(?:^|;)\\s*${LANGUAGE_COOKIE}=([^;]*)`))?.[1];
      return isLanguage(value) ? value : null;
    } catch {
      return null;
    }
  }
}
