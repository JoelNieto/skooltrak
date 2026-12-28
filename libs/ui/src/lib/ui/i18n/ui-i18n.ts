import { computed, inject, Injectable, InjectionToken, Signal, signal } from '@angular/core';
import { FormatLanguage, formatsFor } from '@/shared';
import { UI_TEXTS_ES } from './texts.es';

export type UiTexts = typeof UI_TEXTS_ES;

type Leaves<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Leaves<T[K]>}`;
}[keyof T & string];

export type UiTextKey = Leaves<UiTexts>;

export type UiTextFn = (key: UiTextKey, params?: Record<string, string | number>) => string;

/** The Spanish text of a key, with its values put in (once, so a value that looks like `{{ x }}` stays). */
export const spanishUiText: UiTextFn = (key, params) => {
  const text = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], UI_TEXTS_ES) as string;
  return params ? text.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => String(params[name] ?? all)) : text;
};

/**
 * The language the shared components format in. An app that lets people choose provides its own signal;
 * without one it is Spanish.
 */
export const UI_LANGUAGE = new InjectionToken<Signal<FormatLanguage>>('UI_LANGUAGE', {
  providedIn: 'root',
  factory: () => signal<FormatLanguage>('es'),
});

/**
 * Where the shared components get their own texts. A provided function reads the active language as a signal,
 * so what calls it from a template or a `computed` follows a language switch.
 */
export const UI_TEXT = new InjectionToken<UiTextFn>('UI_TEXT', { providedIn: 'root', factory: () => spanishUiText });

/** `formatsFor` the active language: `formats.current().date(x)` in a template or `computed` follows a switch. */
@Injectable({ providedIn: 'root' })
export class Formats {
  readonly language = inject(UI_LANGUAGE);
  readonly current = computed(() => formatsFor(this.language()));
}
