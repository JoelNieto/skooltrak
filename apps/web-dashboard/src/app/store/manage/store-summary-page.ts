import { Alert, Button, Card, EmptyState, Icon, PageHeader, Skeleton, StatCard, Toast, UiStatus, Formats } from '#/ui';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { StoreApiService, StoreSummary, StoreSummaryOrder } from '../store-api.service';
import {
  FORWARD_LABEL,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  StoreOrderStatusValue,
} from '../store-format';
import { StoreOfficeTabs } from './store-office-tabs';
import { StoreOrderPanel } from './store-order-panel';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * `/store/manage/:schoolId/resumen` (STO-001-S13, FR .9): where a manager lands. Four tiles (what to prepare, what
 * is ready, this month's sales, today's deliveries), the oldest open orders with their next step, the sizes
 * running out (BR .18) and this month's best sellers. It reloads after each step and when the window regains focus.
 */
@Component({
  selector: 'app-store-summary-page',
  imports: [
    Alert,
    Button,
    Card,
    EmptyState,
    Icon,
    PageHeader,
    RouterLink,
    Skeleton,
    StatCard,
    StoreOfficeTabs,
    StoreOrderPanel,
    UiStatus,
  ],
  host: { '(window:focus)': 'refresh()' },
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        title="Resumen"
        [subtitle]="settings.hasValue() ? settings.value().schoolName : ''"
        [breadcrumbs]="[
          { label: 'Inicio', link: '/' },
          { label: 'Tiendas', link: '/store/manage' },
          { label: 'Resumen' },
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
        <app-store-office-tabs [schoolId]="schoolId()" current="resumen" />
        @if (summary.error()) {
          <div uiAlert tone="danger" data-testid="summary-error">
            <ui-icon name="circle-alert" />
            <span>No pudimos cargar el resumen.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="refresh()">Reintentar</button>
          </div>
        } @else if (summary.hasValue() && summary.value(); as s) {
          @if (s.status === 'DRAFT') {
            <div uiAlert tone="info" class="mb-4" data-testid="store-draft">
              <ui-icon name="info" />
              <span>Borrador · las familias aún no la ven</span>
            </div>
          }
          <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4" data-testid="summary-tiles">
            <a [routerLink]="ordersLink()" class="block rounded-lg" data-testid="tile-toPrepare">
              <lib-stat-card
                label="Por preparar"
                [value]="'' + s.tiles.toPrepare"
                [helper]="sinceYesterday(s)"
                icon="clipboard-list"
                color="warning"
              />
            </a>
            <a [routerLink]="ordersLink()" class="block rounded-lg" data-testid="tile-ready">
              <lib-stat-card
                label="Listos para retirar"
                [value]="'' + s.tiles.ready"
                [helper]="classroomHelper(s)"
                icon="circle-check"
                color="success"
              />
            </a>
            <div data-testid="tile-sales">
              <lib-stat-card
                label="Ventas del mes"
                [value]="money(s, s.tiles.salesTotal)"
                [helper]="salesHelper(s)"
                icon="chart-column"
                color="primary"
              />
            </div>
            @if (owedTile(s); as owed) {
              <a routerLink="/financial-module/accounts" class="block rounded-lg" data-testid="tile-owed">
                <lib-stat-card
                  label="Por cobrar en cuentas familiares"
                  [value]="money(s, owed.total)"
                  [helper]="plural(owed.orders, 'pedido', 'pedidos')"
                  icon="landmark"
                  color="warning"
                />
              </a>
            }
            <a [routerLink]="ordersLink()" class="block rounded-lg" data-testid="tile-deliveredToday">
              <lib-stat-card label="Entregados hoy" [value]="'' + s.tiles.deliveredToday" icon="user-check" color="info" />
            </a>
          </div>

          <div class="mt-6 grid gap-4 xl:grid-cols-3">
            <section uiCard bleed class="min-w-0 xl:col-span-2" aria-labelledby="oldest-title" data-testid="oldest-open">
              <header class="flex items-center justify-between gap-2 px-4 pt-4">
                <h2 id="oldest-title" class="text-base font-semibold text-ink-strong">Pedidos más antiguos</h2>
                <a class="link text-sm font-medium" [routerLink]="ordersLink()" data-testid="see-all-orders">Ver todos</a>
              </header>
              @if (s.oldestOpen.length) {
                <ul class="mt-2 divide-y divide-line">
                  @for (o of s.oldestOpen; track o.id) {
                    <li
                      class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                      data-testid="oldest-row"
                      [attr.data-number]="o.numberLabel"
                    >
                      <button
                        type="button"
                        class="type-num link font-semibold"
                        data-testid="open-order"
                        [attr.aria-label]="'Abrir el pedido ' + o.numberLabel"
                        (click)="selectedId.set(o.id)"
                      >
                        {{ o.numberLabel }}
                      </button>
                      <span class="min-w-0 flex-1 truncate text-sm text-ink-strong">{{ o.buyer.name }}</span>
                      <span class="text-sm text-ink-muted">{{ age(o) }}</span>
                      <span uiStatus [tone]="statusTone(o)" data-testid="row-status">{{ statusText(o) }}</span>
                      <span class="type-num text-sm text-ink-strong">{{ money(s, o.total) }}</span>
                      @if (o.actions.forward; as next) {
                        <button
                          uiButton
                          size="sm"
                          variant="secondary"
                          type="button"
                          data-testid="row-forward"
                          [loading]="movingId() === o.id"
                          [disabled]="!!movingId()"
                          (click)="advance(o, next)"
                        >
                          {{ forwardLabel(next) }}
                        </button>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="px-4 py-6 text-sm text-ink-muted" data-testid="oldest-empty">No hay pedidos pendientes.</p>
              }
            </section>

            <div class="flex min-w-0 flex-col gap-4">
              <section uiCard bleed aria-labelledby="low-title" data-testid="low-stock">
                <header class="px-4 pt-4">
                  <h2 id="low-title" class="text-base font-semibold text-ink-strong">Poco inventario</h2>
                </header>
                @if (s.lowStock.length) {
                  <ul class="mt-2 divide-y divide-line">
                    @for (r of s.lowStock; track r.productId + r.variantLabel) {
                      <li class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2" data-testid="low-row">
                        <span class="min-w-0 flex-1 truncate text-sm text-ink-strong">
                          {{ r.productName }} · {{ r.variantLabel }}
                        </span>
                        <span class="type-num text-sm text-ink-muted" data-testid="low-units">{{ units(r.stock) }}</span>
                        <span uiStatus [tone]="r.stock === 0 ? 'danger' : 'warning'" data-testid="low-pill">
                          {{ r.stock === 0 ? 'Agotado' : 'Poco inventario' }}
                        </span>
                      </li>
                    }
                  </ul>
                  @if (s.lowStockMore) {
                    <div class="px-4 py-3">
                      <a class="link text-sm font-medium" [routerLink]="productsLink()" data-testid="see-products">Ver productos</a>
                    </div>
                  }
                } @else {
                  <p class="px-4 py-6 text-sm text-ink-muted" data-testid="low-empty">Todo el inventario está bien.</p>
                }
              </section>

              <section uiCard bleed aria-labelledby="best-title" data-testid="best-sellers">
                <header class="px-4 pt-4">
                  <h2 id="best-title" class="text-base font-semibold text-ink-strong">Más vendidos</h2>
                </header>
                @if (s.bestSellers.length) {
                  <ol class="mt-2 divide-y divide-line">
                    @for (b of s.bestSellers; track b.productId) {
                      <li class="flex items-center gap-3 px-4 py-2" data-testid="best-row">
                        <span class="min-w-0 flex-1 truncate text-sm text-ink-strong">{{ b.productName }}</span>
                        <span class="type-num text-sm text-ink-muted" data-testid="best-units">
                          {{ unitsSold(b.units) }}
                        </span>
                        <span class="type-num text-sm text-ink-strong">{{ money(s, b.amount) }}</span>
                      </li>
                    }
                  </ol>
                } @else {
                  <p class="px-4 py-6 text-sm text-ink-muted" data-testid="best-empty">Aún no hay ventas este mes.</p>
                }
              </section>
            </div>
          </div>
        } @else {
          <div aria-busy="true" data-testid="summary-loading">
            <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              @for (i of placeholders; track i) {
                <span uiSkeleton class="block h-24 w-full"></span>
              }
            </div>
            <div class="mt-6 grid gap-4 xl:grid-cols-3">
              <span uiSkeleton class="block h-64 w-full xl:col-span-2"></span>
              <span uiSkeleton class="block h-64 w-full"></span>
            </div>
          </div>
        }
        <app-store-order-panel [orderId]="selectedId()" [schoolId]="schoolId()" (closed)="selectedId.set(null)" (changed)="refresh()" />
      }
    </div>
  `,
})
export default class StoreSummaryPage {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();

  protected readonly placeholders = [1, 2, 3, 4];
  protected readonly selectedId = signal<string | null>(null);
  protected readonly movingId = signal<string | null>(null);

  protected readonly summary = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSummary(params.id),
  });

  /** For the school's name; a 403 means this isn't the caller's school. */
  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });

  private readonly statusOf = (e: unknown) => (e as { status?: number } | undefined)?.status;
  protected readonly denied = computed(
    () => this.statusOf(this.summary.error()) === 403 || this.statusOf(this.settings.error()) === 403,
  );
  protected readonly ordersLink = computed(() => ['/store/manage', this.schoolId(), 'pedidos']);
  protected readonly productsLink = computed(() => ['/store/manage', this.schoolId(), 'productos']);

  constructor() {
    // A store that is off has no Resumen: the entry shows the "abre la tienda" empty state (S01).
    effect(() => {
      const off =
        this.statusOf(this.summary.error()) === 409 ||
        (this.settings.hasValue() && this.settings.value().status === 'OFF');
      if (off) void this.#router.navigate(['/store/manage', this.schoolId()], { replaceUrl: true });
    });
  }

  protected refresh(): void {
    this.summary.reload();
  }

  /** S19: admins only (null for managers); hidden while the family account is off and nothing is owed. */
  protected owedTile = (s: StoreSummary) => {
    const owed = s.tiles.owed;
    return owed && (s.familyAccountEnabled || owed.orders > 0) ? owed : null;
  };
  protected plural = plural;
  protected money = (s: StoreSummary, amount: number) => this.formats.current().money(amount, s.currencyCode);
  protected sinceYesterday = (s: StoreSummary) =>
    `${plural(s.tiles.newSinceYesterday, 'nuevo', 'nuevos')} desde ayer`;
  protected classroomHelper = (s: StoreSummary) =>
    s.tiles.readyClassroom > 0 ? `${s.tiles.readyClassroom} van a salones` : '';
  protected salesHelper = (s: StoreSummary) =>
    `${plural(s.tiles.salesOrders, 'pedido', 'pedidos')} · ${plural(s.tiles.salesPaid, 'pagado', 'pagados')}`;
  protected age = (o: StoreSummaryOrder) => this.formats.current().ago(o.createdAt);
  protected statusText = (o: StoreSummaryOrder) => ORDER_STATUS_LABEL[o.status];
  protected statusTone = (o: StoreSummaryOrder) => ORDER_STATUS_TONE[o.status];
  protected forwardLabel = (status: StoreOrderStatusValue) => FORWARD_LABEL[status] ?? '';
  protected units = (stock: number) => (stock === 0 ? 'Agotado' : `Quedan ${stock}`);
  protected unitsSold = (n: number) => plural(n, 'unidad', 'unidades');

  /** The row's one forward step, through S04's endpoint; the summary reloads either way. */
  protected advance(o: StoreSummaryOrder, status: StoreOrderStatusValue): void {
    if (this.movingId()) return;
    this.movingId.set(o.id);
    this.#api.updateStoreOrderStatus({ orderId: o.id, status }).subscribe({
      next: () => {
        this.movingId.set(null);
        this.refresh();
      },
      error: (e: { error?: { message?: string } }) => {
        this.movingId.set(null);
        this.#toast.showError(e?.error?.message ?? 'No pudimos cambiar el pedido.');
        // Someone else may have moved it first: show what it is now.
        this.refresh();
      },
    });
  }
}
