import type { I18n, Language, TranslationKey } from './i18n/i18n';

/**
 * A failure that stays on screen. The API's text is in the language the request asked for, so it is shown only
 * while that is the language on screen; after a switch, `key`, our own text, is.
 */
export interface ShownError {
  key: TranslationKey;
  apiText?: string;
  language?: Language;
}

export function shownError({ key, apiText, language }: ShownError, i18n: I18n): string {
  return apiText && language === i18n.language() ? apiText : i18n.t(key);
}

/**
 * The API's own text for a failed request (the first one of a validation list), or `fallback`. Never
 * `error.message`, which is Angular's "Http failure response for …".
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const message = (error as { error?: { message?: unknown } } | null)?.error?.message;
  const text = Array.isArray(message) ? message[0] : message;
  return typeof text === 'string' && text ? text : fallback;
}
