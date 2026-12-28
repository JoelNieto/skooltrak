import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, REQUEST, Service, signal } from '@angular/core';
import { DeviceLanguage, isLanguage } from './device-language';
import type { Language } from './i18n/i18n';

/** `en-US` → `en`; null for a language the app doesn't have. */
function supported(tag: string): Language | null {
  const primary = tag.trim().split('-')[0].toLowerCase();
  return isLanguage(primary) ? primary : null;
}

export function firstSupported(tags: readonly string[]): Language | null {
  for (const tag of tags) {
    const language = supported(tag);
    if (language) return language;
  }
  return null;
}

/** The tags of an `Accept-Language` header, most wanted first. `q=0` means "not this one". */
export function acceptedTags(header: string): string[] {
  return header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.split(';').map((piece) => piece.trim());
      const q = params.find((param) => param.startsWith('q='));
      return { tag, quality: q ? Number(q.slice(2)) : 1 };
    })
    .filter(({ tag, quality }) => tag && quality > 0)
    .sort((a, b) => b.quality - a.quality)
    .map(({ tag }) => tag);
}

/**
 * BR-LOC-001.3: the language of someone who isn't signed in. The choice on this device, else the inviting
 * organization's language, else the browser's first supported one, else Spanish.
 */
@Service()
export class SignedOutLanguage {
  readonly #device = inject(DeviceLanguage);
  readonly #browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly #window = inject(DOCUMENT).defaultView;
  readonly #request = inject(REQUEST, { optional: true });
  /** Set while an invitation is on screen (see `invitation-language.ts`). */
  readonly #invitation = signal<Language | null>(null);

  readonly language = computed(
    (): Language => this.#device.choice() ?? this.#invitation() ?? firstSupported(this.#preferred()) ?? 'es',
  );

  /** Anything but `es` or `en` clears it. */
  showInvitation(language: unknown): void {
    this.#invitation.set(isLanguage(language) ? language : null);
  }

  clearInvitation(): void {
    this.#invitation.set(null);
  }

  #preferred(): readonly string[] {
    if (!this.#browser) return acceptedTags(this.#request?.headers.get('accept-language') ?? '');
    return this.#window?.navigator.languages ?? [];
  }
}
