import { effect, inject, untracked } from '@angular/core';
import { I18n } from '../core/i18n/i18n';

/**
 * LOC-001-S12: runs when the reader switches language, never at the start: for what the API writes per
 * language. `reload` should be a resource's `reload()`, which keeps what is on screen while it asks. Call in
 * an injection context.
 */
export function onLanguageChange(reload: () => void): void {
  const language = inject(I18n).language;
  let shown = untracked(language);
  effect(() => {
    const next = language();
    if (next === shown) return;
    shown = next;
    untracked(reload);
  });
}
