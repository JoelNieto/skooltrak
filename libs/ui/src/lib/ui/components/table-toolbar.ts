import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { TableFilters, TableQuery } from '../services/table-query';
import { UiInputGroup } from './field';
import { Icon } from './icon';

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
  host: { class: 'ui-table-toolbar', role: 'search', '[attr.aria-label]': 'label()' },
  template: `
    <div class="ui-table-toolbar-row">
      <div class="ui-table-toolbar-filters"><ng-content /></div>
      <div class="ui-table-toolbar-end"><ng-content select="ui-table-count, [uiToolbarEnd]" /></div>
    </div>
    <div class="ui-table-toolbar-chips"><ng-content select="[uiToolbarChips]" /></div>
  `,
})
export class UiTableToolbar {
  readonly label = input('Filtros');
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
      [attr.aria-label]="'Quitar filtro: ' + label()"
      (click)="remove.emit()"
    >
      <ui-icon name="x" />
    </button>
  `,
})
export class UiFilterChip {
  readonly label = input.required<string>();
  readonly remove = output<void>();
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
        [placeholder]="placeholder()"
        [attr.aria-label]="label() || placeholder()"
        [ngModel]="query().search()"
        (ngModelChange)="query().search.set($event)"
      />
    </label>
  `,
})
export class UiTableSearch {
  readonly query = input.required<TableQuery<TableFilters>>();
  readonly placeholder = input('Buscar');
  readonly label = input<string>();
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

  protected readonly text = computed(() => {
    const total = this.total();
    if (total == null) return '';
    return `${total.toLocaleString('es')} ${total === 1 ? this.one() : this.other()}`;
  });
}
