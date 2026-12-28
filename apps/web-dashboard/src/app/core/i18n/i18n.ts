import { UI_LANGUAGE, UI_TEXT, UiTextFn } from '#/ui';
import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, isDevMode, makeEnvironmentProviders, Service } from '@angular/core';
import { provideTransloco, TranslocoLoader, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { es, Translation } from './es';

export type Language = 'es' | 'en';

type Leaves<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Leaves<T[K]>}`;
}[keyof T & string];

export type TranslationKey = Leaves<Translation>;

/** Spanish ships with the app; other languages are downloaded when first used. */
@Injectable()
class TranslationLoader implements TranslocoLoader {
  getTranslation(lang: string): Promise<Translation> {
    return lang === 'en' ? import('./en').then((m) => m.en) : Promise.resolve(es);
  }
}

export function provideI18n() {
  return makeEnvironmentProviders([
    provideTransloco({
      config: {
        availableLangs: ['es', 'en'],
        defaultLang: 'es',
        fallbackLang: 'es',
        reRenderOnLangChange: true,
        missingHandler: { useFallbackTranslation: true, logMissingKey: false },
        prodMode: !isDevMode(),
      },
      loader: TranslationLoader,
    }),
    // The shared components (`libs/ui`) write their texts and formats in the same language.
    { provide: UI_LANGUAGE, useFactory: () => inject(I18n).language },
    {
      provide: UI_TEXT,
      useFactory: (): UiTextFn => {
        const i18n = inject(I18n);
        return (key, params) => i18n.t(`ui.${key}`, params);
      },
    },
  ]);
}

/**
 * The interface texts. `t` reads the active language as a signal, so a template or `computed` that calls it
 * follows a language switch without a reload.
 */
@Service()
export class I18n {
  readonly #transloco = inject(TranslocoService);
  readonly #document = inject(DOCUMENT);

  readonly language = computed(() => this.#transloco.activeLang() as Language);

  constructor() {
    this.#transloco.setTranslation(es, 'es');
  }

  readonly t = (key: TranslationKey, params?: Record<string, string | number>): string => {
    const lang = this.language();
    if (!params) return this.#transloco.translate(key, {}, lang);
    // Transloco re-reads what it inserts, so a name or a search typed as `{{ x }}` would be taken for a
    // placeholder: the values go in after it is done.
    const values = Object.values(params);
    const markers = Object.fromEntries(Object.keys(params).map((name, i) => [name, `\uE000${i}\uE000`]));
    return this.#transloco
      .translate<string>(key, markers, lang)
      .replace(/\uE000(\d+)\uE000/g, (_, i) => String(values[Number(i)]));
  };

  isLoaded(lang: Language): boolean {
    return Object.keys(this.#transloco.getTranslation(lang)).length > 0;
  }

  /** Downloads a language. False when it could not be fetched. */
  async load(lang: Language): Promise<boolean> {
    if (!this.isLoaded(lang)) {
      await firstValueFrom(this.#transloco.load(lang)).catch(() => undefined);
    }
    return this.isLoaded(lang);
  }

  /** Shows a loaded language; `<html lang>` follows. */
  activate(lang: Language): void {
    this.#transloco.setActiveLang(lang);
    this.#document.documentElement.lang = lang;
  }
}
