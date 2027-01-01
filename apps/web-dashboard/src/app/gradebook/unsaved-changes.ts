import { Confirmation } from '#/ui';
import { computed, inject, Injectable, signal } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { from, of, switchMap } from 'rxjs';
import { I18n } from '../core/i18n/i18n';

/**
 * Pages with unsaved gradebook cells register here, so leaving them asks first (FR-ASM-001.6).
 * Reloading or closing the tab is covered by the grid's `beforeunload` handler.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  readonly #counts = signal<Record<string, number>>({});
  readonly count = computed(() => Object.values(this.#counts()).reduce((a, b) => a + b, 0));

  set(owner: string, count: number): void {
    this.#counts.update((counts) => ({ ...counts, [owner]: count }));
  }

  clear(owner: string): void {
    this.#counts.update((counts) => {
      const rest = { ...counts };
      delete rest[owner];
      return rest;
    });
  }
}

export const unsavedChangesGuard: CanDeactivateFn<unknown> = () => {
  const unsaved = inject(UnsavedChanges);
  const n = unsaved.count();
  if (!n) return of(true);
  const i18n = inject(I18n);
  const confirmation = inject(Confirmation);
  // The guard is in the first page and the texts aren't: they come with the gradebook, already on screen.
  return from(import('./i18n/gradebook.texts')).pipe(
    switchMap(({ GRADEBOOK_TEXTS }) => {
      const t = i18n.area(GRADEBOOK_TEXTS);
      return confirmation.confirm({
        title: t('unsaved.title'),
        message: n === 1 ? t('unsaved.one') : t('unsaved.many', { count: n }),
        confirmText: t('unsaved.leave'),
        cancelText: t('unsaved.stay'),
        severity: 'warning',
      });
    }),
  );
};
