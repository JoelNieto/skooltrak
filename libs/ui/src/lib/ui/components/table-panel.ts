import { afterRenderEffect, Component, computed, input, untracked, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { TableFilters, TableQuery } from '../services/table-query';
import { Button } from './button';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';

/** A page number, or a gap in a long run of pages. */
export type UiPageItem = number | 'gap';

/** Page buttons for `current` of `pages`: all of them up to 7, else the ends and two either side. */
export function pageItems(current: number, pages: number): UiPageItem[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const start = Math.max(2, Math.min(current - 1, pages - 4));
  const end = Math.min(pages - 1, Math.max(current + 1, 5));
  const items: UiPageItem[] = [1];
  if (start > 2) items.push('gap');
  for (let i = start; i <= end; i++) items.push(i);
  if (end < pages - 1) items.push('gap');
  items.push(pages);
  return items;
}

let nextId = 0;

/**
 * The footer of a list table: rows per page, "11–20 de 42" and the pages. Reads and writes the
 * page and page size of a tableQuery():
 *
 *   <ui-paginator [query]="query" [total]="total()" />
 *
 * `total` counts every row that passes the search and filters, on every page. With no more rows than
 * the smallest page size there is nothing to page through, and the paginator hides itself (the panel
 * drops its footer). When rows go away (a delete, a filter) and the page is past the end, it moves to
 * the last page.
 */
@Component({
  selector: 'ui-paginator',
  imports: [Button, FormsModule, Icon],
  host: {
    class: 'ui-paginator',
    '[attr.hidden]': 'needed() ? null : ""',
  },
  template: `
    <label class="ui-paginator-size">
      <span>{{ t('paginator.rowsPerPage') }}</span>
      <select
        class="select select-sm ui-control"
        [ngModel]="query().pageSize()"
        (ngModelChange)="query().pageSize.set(+$event)"
      >
        @for (size of query().pageSizes; track size) {
          <option [ngValue]="size">{{ size }}</option>
        }
      </select>
    </label>
    <p class="ui-paginator-range" [id]="rangeId" aria-live="polite">
      <span class="type-num">{{ first() }}–{{ last() }}</span> {{ t('paginator.of') }}
      <span class="type-num">{{ total() }}</span>
    </p>
    <nav class="ui-paginator-pages" [attr.aria-label]="label() ?? t('paginator.label')">
      <button
        uiButton
        variant="ghost"
        size="sm"
        iconOnly
        type="button"
        [attr.aria-label]="t('paginator.previous')"
        [disabled]="page() <= 1"
        (click)="go(page() - 1)"
      >
        <ui-icon name="chevron-left" class="text-base" />
      </button>
      @for (item of items(); track $index) {
        @if (item === 'gap') {
          <span class="ui-paginator-gap" aria-hidden="true">…</span>
        } @else {
          <button
            uiButton
            size="sm"
            iconOnly
            type="button"
            class="type-num"
            [variant]="item === page() ? 'primary' : 'ghost'"
            [attr.aria-current]="item === page() ? 'page' : null"
            [attr.aria-label]="t('paginator.page', { page: item })"
            (click)="go(item)"
          >
            {{ item }}
          </button>
        }
      }
      <button
        uiButton
        variant="ghost"
        size="sm"
        iconOnly
        type="button"
        [attr.aria-label]="t('paginator.next')"
        [disabled]="page() >= pages()"
        (click)="go(page() + 1)"
      >
        <ui-icon name="chevron-right" class="text-base" />
      </button>
    </nav>
  `,
})
export class UiPaginator {
  readonly query = input.required<TableQuery<TableFilters>>();
  /** Rows on every page (after search and filters). */
  readonly total = input.required<number>();
  readonly label = input<string>();
  protected readonly t = inject(UI_TEXT);

  protected readonly rangeId = `ui-paginator-range-${nextId++}`;
  protected readonly page = computed(() => this.query().page());
  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.query().pageSize())));
  protected readonly items = computed(() => pageItems(this.page(), this.pages()));
  protected readonly first = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * this.query().pageSize() + 1));
  protected readonly last = computed(() => Math.min(this.total(), this.page() * this.query().pageSize()));
  /** Worth showing: more rows than the smallest page, or already past page 1. */
  readonly needed = computed(() => this.total() > Math.min(...this.query().pageSizes) || this.page() > 1);

  constructor() {
    afterRenderEffect(() => {
      const pages = this.pages();
      const page = this.page();
      if (page > pages) untracked(() => this.query().page.set(pages));
    });
  }

  protected go(page: number): void {
    this.query().page.set(Math.min(Math.max(1, page), this.pages()));
  }
}

/**
 * The frame of a list table: a card with the toolbar on top, the table (scrolling sideways when it
 * is wider than the screen) and the paginator underneath. Every list page uses it, so lists look and
 * behave the same everywhere:
 *
 *   <ui-table-panel>
 *     <ui-table-toolbar>…search, filters, count…</ui-table-toolbar>
 *     <table uiTable [(sort)]="query.sort">…</table>
 *     <ui-paginator [query]="query" [total]="total()" />
 *   </ui-table-panel>
 *
 * The toolbar and paginator are optional; their sections go away when they are absent or hidden.
 * The page's main action ("Nueva materia") goes in the page header or the toolbar's end, not here.
 */
@Component({
  selector: 'ui-table-panel',
  host: { class: 'card ui-card ui-card-bleed ui-table-panel' },
  template: `
    <div class="ui-table-panel-toolbar"><ng-content select="ui-table-toolbar" /></div>
    <div class="ui-table-panel-body"><ng-content /></div>
    <div class="ui-table-panel-footer"><ng-content select="ui-paginator" /></div>
  `,
})
export class UiTablePanel {}
