import { computed, Signal, untracked } from '@angular/core';
import { apiErrorMessage } from './api-error-message';
import type { Language } from './i18n/i18n';

/**
 * The line of a failed load held by a resource: `apiErrorMessage` while the language is the one the request
 * asked for, our own `fallback` after a switch (as `shownError`).
 */
export function loadErrorText(
  error: () => unknown,
  language: Signal<Language>,
  fallback: () => string,
): Signal<string> {
  const askedIn = computed(() => {
    error();
    return untracked(language);
  });
  return computed(() => (askedIn() === language() ? apiErrorMessage(error(), fallback()) : fallback()));
}
