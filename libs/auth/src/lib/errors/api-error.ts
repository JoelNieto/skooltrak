import { DEFAULT_LANGUAGE, Language } from '../language/language';
import { ERROR_CATALOG, ErrorKey } from './catalog';
import type { ErrorNamespace } from './catalog/types';

/**
 * A value of a text. A function is asked for its words in the language the answer is written in: a weekday or a
 * time, say, which each language writes its own way.
 */
export type ErrorParam = string | number | ((language: Language) => string);

export type ErrorParams = Readonly<Record<string, ErrorParam>>;

/** A symbol key, so the key and values never reach a response body. */
export const API_ERROR = Symbol.for('skooltrak.apiError');

export interface ApiErrorBody {
  message: string;
  [API_ERROR]: { key: ErrorKey; params?: ErrorParams };
}

/** The text of a key, with its `{{ x }}` values. A text missing in a language shows in Spanish (BR-LOC-001.10). */
export function errorText(key: ErrorKey, params?: ErrorParams, language: Language = DEFAULT_LANGUAGE): string {
  const [namespace, name] = key.split('.');
  const texts = (ERROR_CATALOG as Record<string, ErrorNamespace>)[namespace][name];
  return (texts[language] || texts[DEFAULT_LANGUAGE]).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, param: string) =>
  {
    const value = params?.[param] ?? '';
    return String(typeof value === 'function' ? value(language) : value);
  });
}

/** A symbol key, as `API_ERROR`. */
export const API_FIELDS = Symbol.for('skooltrak.apiFields');

/**
 * Other body fields that carry text (a reason per cell, say), spread next to `apiError`: they are set in
 * Spanish, and `ApiExceptionFilter` writes them again in the reader's language.
 */
export function translatedFields<T extends object>(fields: (language: Language) => T): T & { [API_FIELDS]: (language: Language) => T } {
  return { ...fields(DEFAULT_LANGUAGE), [API_FIELDS]: fields };
}

/**
 * The body of any Nest exception, translated on its way out by `ApiExceptionFilter`:
 * `new ForbiddenException(apiError('access.schoolDenied'))`. `exception.message` is the Spanish text.
 * Spread it to add fields: `new ConflictException({ ...apiError('auth.invalidRole'), code: 'X' })`.
 */
export function apiError(key: ErrorKey, params?: ErrorParams): ApiErrorBody {
  return { message: errorText(key, params), [API_ERROR]: { key, params } };
}
