import { EmptyState, PageHeader, UiInput } from '#/ui';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { StoreApiService, StoreOrderStage } from '../store-api.service';
import { StoreOfficeTabs } from './store-office-tabs';
import { StoreOrderPanel } from './store-order-panel';
import { StoreOrdersColumn } from './store-orders-column';

/** How long the search waits for the next keystroke before asking the API. */
const SEARCH_DEBOUNCE_MS = 300;

type Column = { stage: StoreOrderStage; title: string; empty: string };

const COLUMNS: Column[] = [
  { stage: 'NEW', title: 'Nuevos', empty: 'Sin pedidos nuevos' },
  { stage: 'PREPARING', title: 'Preparando', empty: 'Nada en preparación' },
  { stage: 'READY', title: 'Listos para retirar', empty: 'Nada listo todavía' },
  { stage: 'DELIVERED_TODAY', title: 'Entregados hoy', empty: 'Sin entregas hoy' },
];

/**
 * `/store/manage/:schoolId/pedidos` (STO-001-S04, FR .10): the orders board of one store. Four columns, a search
 * by number or buyer, and a side panel per order. It reloads after each action and when the page regains focus.
 */
@Component({
  selector: 'app-store-orders-board',
  imports: [EmptyState, FormsModule, PageHeader, StoreOfficeTabs, StoreOrderPanel, StoreOrdersColumn, UiInput],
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
        <app-store-office-tabs
          [schoolId]="schoolId()"
          [slug]="settings.hasValue() ? settings.value().slug : null"
          current="pedidos"
        />
        <div class="mb-4 max-w-sm">
          <input
            uiInput
            type="search"
            data-testid="orders-search"
            placeholder="Buscar por número o comprador"
            aria-label="Buscar pedidos"
            [ngModel]="search()"
            (ngModelChange)="onSearch($event)"
          />
        </div>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          @for (c of columns; track c.stage) {
            <app-store-orders-column
              [schoolId]="schoolId()"
              [stage]="c.stage"
              [title]="c.title"
              [emptyText]="c.empty"
              [q]="q()"
              [refresh]="tick()"
              (selected)="selectedId.set($event)"
            />
          }
        </div>
        <app-store-order-panel [orderId]="selectedId()" (closed)="selectedId.set(null)" (changed)="refresh()" />
      }
    </div>
  `,
})
export default class StoreOrdersBoard {
  readonly #api = inject(StoreApiService);

  readonly schoolId = input.required<string>();

  protected readonly columns = COLUMNS;
  protected readonly search = signal('');
  /** The search text the columns use, after the debounce. */
  protected readonly q = signal('');
  protected readonly tick = signal(0);
  protected readonly selectedId = signal<string | null>(null);

  /** For the school's name and the store link of *Productos*; 403 means this isn't the caller's school. */
  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });
  protected readonly denied = computed(
    () => (this.settings.error() as { status?: number } | undefined)?.status === 403,
  );

  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect((onCleanup) => {
      onCleanup(() => clearTimeout(this.#timer));
    });
  }

  protected onSearch(text: string): void {
    this.search.set(text);
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.q.set(text.trim()), SEARCH_DEBOUNCE_MS);
  }

  protected refresh(): void {
    this.tick.update((n) => n + 1);
  }
}
