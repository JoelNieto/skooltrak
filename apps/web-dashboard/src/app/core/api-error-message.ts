import type { I18n, Language, TranslationKey } from './i18n/i18n';

/**
 * A failure that stays on screen. The API's text is in the language the request asked for, so it is shown only
 * while that is the language on screen; after a switch, `key`, our own text, is.
 */
export interface ShownError<K extends string = TranslationKey> {
  key: K;
  apiText?: string;
  language?: Language;
}

/** A screen whose texts are an area passes that area's `t`; its keys are the area's. */
export function shownError<K extends string = TranslationKey>(
  { key, apiText, language }: ShownError<K>,
  i18n: I18n,
  t = i18n.t as unknown as (key: K) => string,
): string {
  return apiText && language === i18n.language() ? apiText : t(key);
}

/**
 * The API's own text for a failed request (the first one of a validation list), or `fallback`. Never
 * `error.message`, which is Angular's "Http failure response for …", nor the browser's text for a request
 * that got no answer.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  // A request with no answer carries the browser's own words ("Failed to fetch"), not the API's.
  if ((error as { status?: number } | null)?.status === 0) return fallback;
  const message = (error as { error?: { message?: unknown } } | null)?.error?.message;
  const text = Array.isArray(message) ? message[0] : message;
  return typeof text === 'string' && text ? text : fallback;
}
