import { Component, computed, input, output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { TableFilters, TableQuery } from '../services/table-query';
import { UiInputGroup } from './field';
import { Icon } from './icon';
import { Formats, UI_TEXT } from '../i18n/ui-i18n';

/**
 * The bar above a table: search, filters, and the page's main action.
 *
 *   <ui-table-toolbar>
 *     <ui-table-search [query]="query" placeholder="Buscar por nombre o código" />
 *     <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">…filter fields…</ui-filter-menu>
 *     <ui-table-count [total]="total()" one="materia" other="materias" />
 *     @if (query.activeFilters()) {
 *       <ng-container uiToolbarChips>
 *         <ui-filter-chip label="Estado: Activa" (remove)="query.filters.status.set('')" />
 *         <button uiButton variant="ghost" size="sm" (click)="query.clear()">Limpiar filtros</button>
 *       </ng-container>
 *     }
 *   </ui-table-toolbar>
 *
 * Always in this order: search first and always visible; every other filter in one ui-filter-menu
 * (the button shows how many are on); the result count on the right (ui-table-count and anything
 * marked `uiToolbarEnd`); `uiToolbarChips` a second row with one chip per active filter, so what's
 * applied stays visible after the menu closes. A search landmark, so screen readers can jump to it.
 */
@Component({
  selector: 'ui-table-toolbar',
  host: { class: 'ui-table-toolbar', role: 'search', '[attr.aria-label]': "label() ?? t('table.filters')" },
  template: `
    <div class="ui-table-toolbar-row">
      <div class="ui-table-toolbar-filters"><ng-content /></div>
      <div class="ui-table-toolbar-end"><ng-content select="ui-table-count, [uiToolbarEnd]" /></div>
    </div>
    <div class="ui-table-toolbar-chips"><ng-content select="[uiToolbarChips]" /></div>
  `,
})
export class UiTableToolbar {
  readonly label = input<string>();
  protected readonly t = inject(UI_TEXT);
}

/** An active filter, removable: `<ui-filter-chip label="Estado: Activa" (remove)="…" />`. */
@Component({
  selector: 'ui-filter-chip',
  imports: [Icon],
  host: { class: 'ui-filter-chip' },
  template: `
    <span>{{ label() }}</span>
    <button
      type="button"
      class="ui-filter-chip-remove"
      [attr.aria-label]="t('table.removeFilter', { label: label() })"
      (click)="remove.emit()"
    >
      <ui-icon name="x" />
    </button>
  `,
})
export class UiFilterChip {
  readonly label = input.required<string>();
  readonly remove = output<void>();
  protected readonly t = inject(UI_TEXT);
}

/**
 * The search box of a list: `<ui-table-search [query]="query" placeholder="Buscar por nombre" />`.
 * Writes the query's search; the query debounces it and goes back to page 1. The placeholder says
 * what the search looks in, and is the box's accessible name unless `label` is given.
 */
@Component({
  selector: 'ui-table-search',
  imports: [FormsModule, Icon, UiInputGroup],
  host: { class: 'ui-table-search' },
  template: `
    <label uiInputGroup size="sm">
      <ui-icon name="search" class="text-base text-ink-subtle" />
      <input
        type="search"
        [placeholder]="placeholderText()"
        [attr.aria-label]="label() || placeholderText()"
        [ngModel]="query().search()"
        (ngModelChange)="query().search.set($event)"
      />
    </label>
  `,
})
export class UiTableSearch {
  readonly query = input.required<TableQuery<TableFilters>>();
  readonly placeholder = input<string>();
  readonly label = input<string>();

  readonly #t = inject(UI_TEXT);
  protected readonly placeholderText = computed(() => this.placeholder() ?? this.#t('common.search'));
}

/**
 * How many rows the list has (after search and filters), at the toolbar's end:
 * `<ui-table-count [total]="total()" one="materia" other="materias" />` reads "12 materias".
 * Announced politely, so screen readers hear the new count after a search.
 */
@Component({
  selector: 'ui-table-count',
  host: { class: 'ui-table-count', 'aria-live': 'polite' },
  template: `{{ text() }}`,
})
export class UiTableCount {
  readonly total = input.required<number | null | undefined>();
  readonly one = input.required<string>();
  readonly other = input.required<string>();

  readonly #formats = inject(Formats);
  protected readonly text = computed(() => {
    const total = this.total();
    if (total == null) return '';
    return `${this.#formats.current().number(total)} ${total === 1 ? this.one() : this.other()}`;
  });
}
