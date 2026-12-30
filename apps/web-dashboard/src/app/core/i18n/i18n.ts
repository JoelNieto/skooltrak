import { UI_LANGUAGE, UI_TEXT, UiTextFn } from '#/ui';
import { DOCUMENT } from '@angular/common';
import {
  computed,
  inject,
  Injectable,
  isDevMode,
  makeEnvironmentProviders,
  Service,
  signal,
  untracked,
} from '@angular/core';
import { provideTransloco, TranslocoLoader, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { es, Translation } from './es';

export type Language = 'es' | 'en';

type Leaves<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Leaves<T[K]>}`;
}[keyof T & string];

export type TranslationKey = Leaves<Translation>;

type Params = Record<string, string | number>;

/**
 * A feature's own texts, downloaded with it instead of with the first page (FRD LOC-001 §8). Declared once in
 * the feature's `i18n/<name>.texts.ts`, which only lazy chunks may import.
 */
export interface TextArea<T extends object = object> {
  /** The keys' prefix; no other area or section of `es.ts` may use it. */
  name: string;
  es: T;
  en: () => Promise<T>;
}

/** An area's `t`: as `I18n.t`, over the area's own keys. */
export type AreaT<T> = (key: Leaves<T>, params?: Params) => string;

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

  /** The areas in use, each with its Spanish registered. */
  readonly #areas = new Map<string, TextArea>();
  /** `<language>/<area>`: what has arrived, and what is on its way. */
  readonly #arrived = new Set<string>();
  readonly #downloads = new Map<string, Promise<void>>();
  /** Bumped when an area's texts arrive, so what is already on screen is written again. */
  readonly #revision = signal(0);

  constructor() {
    this.#transloco.setTranslation(es, 'es');
  }

  readonly t = (key: TranslationKey, params?: Params): string => {
    const lang = this.language();
    this.#revision();
    if (!params) return this.#transloco.translate(key, {}, lang);
    // Transloco re-reads what it inserts, so a name or a search typed as `{{ x }}` would be taken for a
    // placeholder: the values go in after it is done.
    const values = Object.values(params);
    const markers = Object.fromEntries(Object.keys(params).map((name, i) => [name, `\uE000${i}\uE000`]));
    return this.#transloco
      .translate<string>(key, markers, lang)
      .replace(/\uE000(\d+)\uE000/g, (_, i) => String(values[Number(i)]));
  };

  /**
   * The typed `t` of a feature's texts. Its Spanish is there at once; another language shows Spanish until it
   * arrives, which `loadArea` (see `withTexts`) does before the screen opens.
   */
  area<T extends object>(area: TextArea<T>): AreaT<T> {
    void this.loadArea(area);
    return (key, params) => this.t(`${area.name}.${key}` as TranslationKey, params);
  }

  /** Downloads an area in the language on screen. Never fails: without it, the area reads in Spanish. */
  loadArea(area: TextArea): Promise<void> {
    if (!this.#areas.has(area.name)) {
      this.#areas.set(area.name, area);
      this.#transloco.setTranslation({ [area.name]: area.es }, 'es', { emitChange: false });
    }
    return this.#download(area, untracked(this.language));
  }

  isLoaded(lang: Language): boolean {
    return Object.keys(this.#transloco.getTranslation(lang)).length > 0;
  }

  /** Whether a language can be shown with nothing left to download. */
  isReady(lang: Language): boolean {
    if (lang === 'es') return true;
    return this.isLoaded(lang) && [...this.#areas.keys()].every((name) => this.#arrived.has(`${lang}/${name}`));
  }

  /** Downloads a language and the areas in use. False when the language itself could not be fetched. */
  async load(lang: Language): Promise<boolean> {
    if (!this.isLoaded(lang)) {
      await firstValueFrom(this.#transloco.load(lang)).catch(() => undefined);
    }
    await Promise.all([...this.#areas.values()].map((area) => this.#download(area, lang)));
    return this.isLoaded(lang);
  }

  /** Shows a loaded language; `<html lang>` follows. */
  activate(lang: Language): void {
    this.#transloco.setActiveLang(lang);
    this.#document.documentElement.lang = lang;
    // An area that came into use while the language was downloading.
    for (const area of this.#areas.values()) void this.#download(area, lang);
  }

  #download(area: TextArea, lang: Language): Promise<void> {
    const id = `${lang}/${area.name}`;
    // Never before the language itself: `isLoaded` would take the area for all of it.
    if (lang === 'es' || this.#arrived.has(id) || !this.isLoaded(lang)) return Promise.resolve();
    let download = this.#downloads.get(id);
    if (!download) {
      download = area
        .en()
        .then((texts) => {
          this.#transloco.setTranslation({ [area.name]: texts }, lang, { emitChange: false });
          this.#arrived.add(id);
          this.#revision.update((n) => n + 1);
        })
        // Asked again on the next switch or screen.
        .catch(() => undefined)
        .finally(() => this.#downloads.delete(id));
      this.#downloads.set(id, download);
    }
    return download;
  }
}
