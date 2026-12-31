import { effect, inject, Resource, untracked } from '@angular/core';
import { I18n } from '../core/i18n/i18n';

/**
 * LOC-001-S12: asks for `source` again when the reader switches language, never at the start: for what the API
 * writes per language. A request already in flight was made in the old one and would ignore `reload()`, so it
 * waits for that to settle. Call in an injection context.
 */
export function onLanguageChange(source: Resource<unknown> & { reload(): boolean }): void {
  const language = inject(I18n).language;
  let asked = untracked(language);
  effect(() => {
    const next = language();
    if (next === asked || source.isLoading()) return;
    asked = next;
    untracked(() => source.reload());
  });
}
