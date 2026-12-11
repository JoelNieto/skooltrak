import { Button, Confirmation, Icon, Sheet, Toast, UiInput, UiToggle } from '#/ui';
import { Component, inject, input, model, output, signal } from '@angular/core';
import { forkJoin, Observable } from 'rxjs';
import { StoreApiService, StoreCategoryRow } from '../store-api.service';

/**
 * The *Categorías* sheet of the products table (STO-001-S05, FR .12): the categories in order, each with up/down
 * arrows (they swap places with their neighbour), a name to rename in place, a *Visible* switch (BR .11) and
 * *Eliminar*; *Nueva categoría* adds one at the end. Every change goes to the API at once and tells the page to reload.
 */
@Component({
  selector: 'app-store-categories-sheet',
  imports: [Button, Icon, Sheet, UiInput, UiToggle],
  template: `
    <ui-sheet title="Categorías" width="wide" [(open)]="open">
      <div class="flex flex-col gap-3 px-4 pb-4" data-testid="categories-sheet">
        @if (categories().length) {
          <ul class="divide-y divide-line" aria-label="Categorías de la tienda">
            @for (c of categories(); track c.id; let i = $index; let first = $first; let last = $last) {
              <li class="flex flex-wrap items-center gap-2 py-2" data-testid="category-row" [attr.data-name]="c.name">
                <div class="flex shrink-0">
                  <button
                    uiButton
                    variant="ghost"
                    size="sm"
                    iconOnly
                    type="button"
                    data-testid="category-up"
                    [attr.aria-label]="'Subir ' + c.name"
                    [disabled]="first || busy()"
                    (click)="move(i, -1)"
                  >
                    <ui-icon name="chevron-up" />
                  </button>
                  <button
                    uiButton
                    variant="ghost"
                    size="sm"
                    iconOnly
                    type="button"
                    data-testid="category-down"
                    [attr.aria-label]="'Bajar ' + c.name"
                    [disabled]="last || busy()"
                    (click)="move(i, 1)"
                  >
                    <ui-icon name="chevron-down" />
                  </button>
                </div>
                <input
                  uiInput
                  size="sm"
                  class="min-w-0 flex-1"
                  type="text"
                  maxlength="120"
                  data-testid="category-name"
                  [attr.aria-label]="'Nombre de la categoría ' + c.name"
                  [value]="c.name"
                  [disabled]="busy()"
                  (change)="rename(c, $any($event.target))"
                />
                <label class="flex items-center gap-2 text-sm text-ink-muted">
                  <input
                    uiToggle
                    type="checkbox"
                    role="switch"
                    size="sm"
                    data-testid="category-visible"
                    [attr.aria-label]="'Visible: ' + c.name"
                    [checked]="c.active"
                    [disabled]="busy()"
                    (change)="setActive(c, $any($event.target))"
                  />
                  {{ c.active ? 'Visible' : 'Oculta' }}
                </label>
                <button
                  uiButton
                  variant="ghost"
                  size="sm"
                  type="button"
                  data-testid="category-delete"
                  [attr.aria-label]="'Eliminar ' + c.name"
                  [disabled]="busy()"
                  (click)="remove(c)"
                >
                  Eliminar
                </button>
              </li>
            }
          </ul>
        } @else {
          <p class="text-sm text-ink-muted" data-testid="categories-empty">
            Aún no hay categorías. Agrupa los productos con la primera.
          </p>
        }
        <form class="flex gap-2" (submit)="add($event)">
          <input
            uiInput
            class="min-w-0 flex-1"
            type="text"
            maxlength="120"
            placeholder="Nombre de la categoría"
            aria-label="Nombre de la nueva categoría"
            data-testid="category-new-name"
            [value]="newName()"
            (input)="newName.set($any($event.target).value)"
          />
          <button
            uiButton
            variant="secondary"
            type="submit"
            data-testid="category-add"
            [disabled]="busy() || !newName().trim()"
          >
            Nueva categoría
          </button>
        </form>
      </div>
    </ui-sheet>
  `,
})
export class StoreCategoriesSheet {
  readonly #api = inject(StoreApiService);
  readonly #confirmation = inject(Confirmation);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();
  /** In display order (`sortOrder`, then name). */
  readonly categories = input.required<readonly StoreCategoryRow[]>();
  /** Products per category id, to say how many lose their category on delete. */
  readonly productCounts = input<Readonly<Record<string, number>>>({});
  readonly open = model(false);
  /** Something changed: the page reloads its categories and products. */
  readonly changed = output<void>();

  protected readonly busy = signal(false);
  protected readonly newName = signal('');

  /** Swaps with the neighbour. The whole list is renumbered, so equal `sortOrder`s (all 0 at first) still move. */
  protected move(index: number, by: -1 | 1): void {
    const next = [...this.categories()];
    const target = index + by;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    const calls = next
      .map((c, order) => ({ c, order }))
      .filter(({ c, order }) => c.sortOrder !== order)
      .map(({ c, order }) => this.#api.updateStoreCategory({ id: c.id, sortOrder: order }));
    if (calls.length) this.run(forkJoin(calls), 'No pudimos mover la categoría.');
  }

  protected rename(category: StoreCategoryRow, input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name || name === category.name) {
      input.value = category.name;
      return;
    }
    this.run(this.#api.updateStoreCategory({ id: category.id, name }), 'No pudimos renombrar la categoría.');
  }

  protected setActive(category: StoreCategoryRow, input: HTMLInputElement): void {
    const active = input.checked;
    this.run(
      this.#api.updateStoreCategory({ id: category.id, active }),
      'No pudimos cambiar la categoría.',
      () => (input.checked = category.active),
    );
  }

  protected add(event: Event): void {
    event.preventDefault();
    const name = this.newName().trim();
    if (!name) return;
    const sortOrder = this.categories().reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
    this.run(
      this.#api.createStoreCategory({ schoolId: this.schoolId(), name, sortOrder }),
      'No pudimos crear la categoría.',
      undefined,
      () => this.newName.set(''),
    );
  }

  protected remove(category: StoreCategoryRow): void {
    const n = this.productCounts()[category.id] ?? 0;
    this.#confirmation
      .confirm({
        title: `¿Eliminar ${category.name}?`,
        message: n === 1 ? 'Su producto queda sin categoría.' : `Sus ${n} productos quedan sin categoría.`,
        confirmText: 'Eliminar',
      })
      .subscribe((confirmed) => {
        if (confirmed) this.run(this.#api.deleteStoreCategory(category.id), 'No pudimos eliminar la categoría.');
      });
  }

  private run(call: Observable<unknown>, failure: string, revert?: () => void, done?: () => void): void {
    this.busy.set(true);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        done?.();
        this.changed.emit();
      },
      error: (e: { error?: { message?: string } }) => {
        this.busy.set(false);
        revert?.();
        this.#toast.showError(e?.error?.message ?? failure);
        this.changed.emit();
      },
    });
  }
}
