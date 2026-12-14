import {
  Button,
  EmptyState,
  Icon,
  PageHeader,
  tableQuery,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiInput,
  UiSelect,
  UiTableToolbar,
} from '#/ui';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { StoreApiService, StoreOrderStage } from '../store-api.service';
import { StoreOfficeTabs } from './store-office-tabs';
import { StoreOrderPanel } from './store-order-panel';
import { StoreOrdersColumn } from './store-orders-column';

/** How long the search waits for the next keystroke before asking the API. */
const SEARCH_DEBOUNCE_MS = 300;

/** The *Entrega* filter (FR .10), by the value the API and the URL (`?entrega=`) take. */
const DELIVERY_FILTERS = [
  { value: 'CLASSROOM', label: 'En el salón' },
  { value: 'PICKUP', label: 'Retiro' },
  { value: 'DIGITAL', label: 'Digital' },
] as const;

type Column = { stage: StoreOrderStage; title: string; empty: string };

const COLUMNS: Column[] = [
  { stage: 'NEW', title: 'Nuevos', empty: 'Sin pedidos nuevos' },
  { stage: 'PREPARING', title: 'Preparando', empty: 'Nada en preparación' },
  { stage: 'READY', title: 'Listos para retirar', empty: 'Nada listo todavía' },
  { stage: 'DELIVERED_TODAY', title: 'Entregados hoy', empty: 'Sin entregas hoy' },
];

/** STO-001-S20 FR .10: with *Digital*, the last column lists every ticket order whose event is still to come. */
const DIGITAL_LAST_COLUMN: Column = {
  stage: 'DELIVERED_TODAY',
  title: 'Entradas vigentes',
  empty: 'Sin entradas vigentes',
};

/**
 * `/store/manage/:schoolId/pedidos` (STO-001-S04, FR .10): the orders board of one store. Four columns, a search
 * by number, buyer or child, filters by delivery and group (STO-001-S17), and a side panel per order. Search and
 * filters live in the URL (`?entrega=&grupo=&q=`). It reloads after each action and when the page regains focus.
 */
@Component({
  selector: 'app-store-orders-board',
  imports: [
    Button,
    EmptyState,
    FormsModule,
    Icon,
    PageHeader,
    RouterLink,
    StoreOfficeTabs,
    StoreOrderPanel,
    StoreOrdersColumn,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiInput,
    UiSelect,
    UiTableToolbar,
  ],
  host: { '(window:focus)': 'refresh()' },
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        title="Pedidos"
        [subtitle]="settings.hasValue() ? settings.value().schoolName : ''"
        [breadcrumbs]="[
          { label: 'Inicio', link: '/' },
          { label: 'Tiendas', link: '/store/manage' },
          { label: 'Pedidos' },
        ]"
      />
      @if (denied()) {
        <!-- STO-001-S03 BR .8 / FRD §7: a manager of another school. -->
        <lib-empty-state
          data-testid="store-denied"
          icon="store"
          color="neutral"
          title="No tienes acceso a esta tienda."
          description="Vuelve a Tiendas y elige uno de tus colegios."
        />
      } @else {
        <app-store-office-tabs [schoolId]="schoolId()" current="pedidos" />
        <ui-table-toolbar class="mb-4" label="Filtrar pedidos">
          <div class="w-full max-w-sm">
            <input
              uiInput
              type="search"
              data-testid="orders-search"
              placeholder="Buscar por número, comprador o estudiante"
              aria-label="Buscar pedidos"
              [ngModel]="search()"
              (ngModelChange)="onSearch($event)"
            />
          </div>
          <ui-filter-menu [activeCount]="activeFilters()" (clear)="clearFilters()">
            <ui-field label="Entrega">
              <select uiSelect data-testid="filter-delivery" [(ngModel)]="query.filters.entrega">
                <option value="">Todas</option>
                @for (d of deliveries; track d.value) {
                  <option [value]="d.value">{{ d.label }}</option>
                }
              </select>
            </ui-field>
            <ui-field label="Grupo">
              <select uiSelect data-testid="filter-group" [(ngModel)]="query.filters.grupo">
                <option value="">Todos</option>
                @for (g of groupOptions(); track g) {
                  <option [value]="g">{{ g }}</option>
                }
              </select>
            </ui-field>
          </ui-filter-menu>
          <a
            uiButton
            variant="secondary"
            size="sm"
            data-testid="print-classroom-list"
            [routerLink]="['/store/manage', schoolId(), 'pedidos', 'imprimir']"
            [queryParams]="printParams()"
          >
            <ui-icon name="printer" /> Imprimir entregas en salones
          </a>
          @if (activeFilters()) {
            <ng-container uiToolbarChips>
              @if (query.filters.entrega()) {
                <ui-filter-chip
                  [label]="'Entrega: ' + deliveryName(query.filters.entrega())"
                  (remove)="query.filters.entrega.set('')"
                />
              }
              @if (query.filters.grupo()) {
                <ui-filter-chip [label]="'Grupo: ' + query.filters.grupo()" (remove)="query.filters.grupo.set('')" />
              }
              <button uiButton variant="ghost" size="sm" type="button" (click)="clearFilters()">Limpiar filtros</button>
            </ng-container>
          }
        </ui-table-toolbar>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          @for (c of columns(); track c.stage) {
            <app-store-orders-column
              [schoolId]="schoolId()"
              [stage]="c.stage"
              [title]="c.title"
              [emptyText]="c.empty"
              [q]="q()"
              [delivery]="query.filters.entrega()"
              [group]="query.filters.grupo()"
              [refresh]="tick()"
              (selected)="selectedId.set($event)"
            />
          }
        </div>
        <app-store-order-panel [orderId]="selectedId()" [schoolId]="schoolId()" (closed)="selectedId.set(null)" (changed)="refresh()" />
      }
    </div>
  `,
})
export default class StoreOrdersBoard {
  readonly #api = inject(StoreApiService);

  readonly schoolId = input.required<string>();

  protected readonly deliveries = DELIVERY_FILTERS;
  protected readonly columns = computed(() =>
    this.query.filters.entrega() === 'DIGITAL' ? [...COLUMNS.slice(0, -1), DIGITAL_LAST_COLUMN] : COLUMNS,
  );
  /** The filters and the search, in the URL: `?entrega=CLASSROOM&grupo=7°A&q=ana`. */
  protected readonly query = tableQuery({
    sort: { active: 'createdAt', direction: 'desc' },
    filters: { entrega: '', grupo: '', q: '' },
    url: true,
  });
  /** The box's text as typed; it follows the URL when that changes (Back, a shared link). */
  protected readonly search = signal(this.query.filters.q());
  /** The search text the columns use, after the debounce. */
  protected readonly q = computed(() => this.query.filters.q());
  protected readonly activeFilters = computed(
    () => (this.query.filters.entrega() ? 1 : 0) + (this.query.filters.grupo() ? 1 : 0),
  );
  /** The print page takes the group and the search; the delivery filter doesn't apply (the list is always classroom). */
  protected readonly printParams = computed(() => ({
    ...(this.query.filters.grupo() ? { grupo: this.query.filters.grupo() } : {}),
    ...(this.q() ? { q: this.q() } : {}),
  }));
  protected readonly tick = signal(0);
  protected readonly selectedId = signal<string | null>(null);

  /** For the school's name; 403 means this isn't the caller's school. */
  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });
  /** The groups seen in this store's orders; refreshed with the board. */
  protected readonly groups = rxResource({
    // Only once the school's own settings answered: a 403 there means this isn't the caller's store.
    params: () => (this.settings.hasValue() ? { id: this.schoolId(), t: this.tick() } : undefined),
    stream: ({ params }) => this.#api.storeOrderGroups(params.id),
  });
  /** The groups, plus a chosen one the list doesn't have (a shared link), so the select can show it. */
  protected readonly groupOptions = computed(() => {
    const seen = this.groups.hasValue() ? this.groups.value() : [];
    const chosen = this.query.filters.grupo();
    return chosen && !seen.includes(chosen) ? [...seen, chosen] : seen;
  });
  protected readonly denied = computed(
    () => (this.settings.error() as { status?: number } | undefined)?.status === 403,
  );

  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Back, or a link, changes `q`: the box follows. What the person is typing (same once trimmed) is left alone.
    effect(() => {
      const q = this.query.filters.q();
      if (q !== untracked(this.search).trim()) this.search.set(q);
    });
    effect((onCleanup) => {
      onCleanup(() => clearTimeout(this.#timer));
    });
  }

  protected onSearch(text: string): void {
    this.search.set(text);
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.query.filters.q.set(text.trim()), SEARCH_DEBOUNCE_MS);
  }

  protected deliveryName(value: string): string {
    return DELIVERY_FILTERS.find((d) => d.value === value)?.label ?? value;
  }

  /** The filters back to *Todas*; the search stays. */
  protected clearFilters(): void {
    this.query.filters.entrega.set('');
    this.query.filters.grupo.set('');
  }

  protected refresh(): void {
    this.tick.update((n) => n + 1);
  }
}
