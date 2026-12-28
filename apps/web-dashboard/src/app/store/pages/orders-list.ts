import { SchoolContext } from '#/shared';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map, of } from 'rxjs';
import { StoreApiService, StoreOrderDetail } from '../store-api.service';
import { StoreTickets } from '../store-tickets';
import {
  buyerPaymentText,
  buyerStatusText,
  buyerPaymentTone,
  canPayOrder,
  FAMILY_ACCOUNT_STATEMENT_LINK,
  isChargedToAccount,
  deliveryText,
  isInProgress,
  ORDER_STATUS_TONE,
  StoreOrderStatusValue,
} from '../store-format';
import {
  AppDatePipe,
  Alert,
  Button,
  Card,
  CardBody,
  Toast,
  UiNum,
  UiPaginator,
  UiSortHeader,
  UiStatus,
  UiTab,
  UiTabCount,
  UiTabList,
  UiTable,
  UiTableEmpty,
  UiTableError,
  UiTablePanel,
  UiTableSkeleton,
  UiTabs,
  clientRows,
  listState,
  tableQuery,
  Formats,
} from '#/ui';

type OrdersTab = 'open' | 'past';

/**
 * STO-001-S16 FR .19: the buyer's orders of the current school's store, *En curso* apart from *Anteriores*, with
 * the payment wording, the pickup code of a ready order and *Pagar* for a card order that is still unpaid.
 */
@Component({
  selector: 'app-orders-list',
  imports: [
    AppDatePipe,
    Alert,
    Button,
    Card,
    CardBody,
    NgTemplateOutlet,
    StoreTickets,
    RouterLink,
    UiNum,
    UiPaginator,
    UiSortHeader,
    UiStatus,
    UiTab,
    UiTabCount,
    UiTabList,
    UiTable,
    UiTableEmpty,
    UiTableError,
    UiTablePanel,
    UiTableSkeleton,
    UiTabs,
  ],
  template: `
    <a uiButton variant="ghost" size="sm" [routerLink]="['..']" class="mb-2" data-testid="back-to-store"
      >← Volver a la tienda</a
    >
    <h2 class="text-xl font-semibold mb-4">Mis pedidos</h2>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else {
      <div uiTabs class="mb-3">
        <div
          uiTabList
          variant="pill"
          [selectedTab]="tab()"
          (selectedTabChange)="selectTab($event)"
          aria-label="Pedidos"
        >
          <button uiTab value="open" data-testid="tab-open">
            En curso <span uiTabCount>{{ counts().open }}</span>
          </button>
          <button uiTab value="past" data-testid="tab-past">
            Anteriores <span uiTabCount>{{ counts().past }}</span>
          </button>
        </div>
      </div>
      <ng-template #rowActions let-o>
        @if (canPay(o)) {
          <button
            uiButton
            variant="primary"
            size="sm"
            type="button"
            data-testid="pay-order"
            [loading]="payingId() === o.id"
            [disabled]="payingId() !== null"
            (click)="pay(o)"
          >
            Pagar
          </button>
        }
        @if (charged(o)) {
          <a
            [routerLink]="statementLink"
            class="link link-primary text-sm whitespace-nowrap"
            data-testid="view-statement"
            >Ver estado de cuenta</a
          >
        }
        <a [routerLink]="[o.id]" class="link link-primary text-sm whitespace-nowrap">Detalle</a>
      </ng-template>
      <ng-template #ticketsAndCode let-o>
        @if (o.status === 'READY' && o.pickupCode && o.deliveryMethod !== 'CLASSROOM') {
          <p class="mt-1 text-xs text-ink-muted">Muestra este código en la tienda</p>
          <p class="type-num font-semibold" data-testid="pickup-code">Código {{ o.pickupCode }}</p>
        }
        <app-store-tickets [items]="o.items" />
      </ng-template>
      @if (compact()) {
        @switch (ordersList.phase()) {
          @case ('skeleton') {
            <div class="flex flex-col gap-3" [attr.aria-busy]="true">
              @for (n of [1, 2, 3]; track n) {
                <div uiCard class="h-32 animate-pulse"></div>
              }
            </div>
          }
          @case ('error') {
            <div uiAlert tone="danger" class="flex items-center gap-3">
              <span>No pudimos cargar tus pedidos.</span>
              <button uiButton size="sm" variant="secondary" type="button" (click)="orders.reload()">Reintentar</button>
            </div>
          }
          @case ('ready') {
            <ul class="flex flex-col gap-3" aria-label="Pedidos">
              @for (o of view.rows(); track o.id) {
                <li uiCard data-testid="order-row">
                  <div uiCardBody class="gap-3 p-4">
                    <div class="flex items-start justify-between gap-3">
                      <div>
                        <p class="type-num text-base font-semibold text-ink-strong">{{ o.numberLabel }}</p>
                        <p class="text-xs text-ink-muted">{{ o.createdAt | appDate: 'dayMonthTime' }}</p>
                      </div>
                      <p class="type-num text-base font-semibold text-ink-strong">{{ formatPrice(o.total) }}</p>
                    </div>
                    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                      <dt class="text-ink-muted">Para</dt>
                      <dd data-testid="order-for">{{ forName(o) }}</dd>
                      <dt class="text-ink-muted">Estado</dt>
                      <dd>
                        <span uiStatus [tone]="statusTone(o.status)">{{ statusText(o) }}</span>
                        <ng-container
                          [ngTemplateOutlet]="ticketsAndCode"
                          [ngTemplateOutletContext]="{ $implicit: o }"
                        />
                      </dd>
                      <dt class="text-ink-muted">Entrega</dt>
                      <dd data-testid="order-delivery">{{ deliveryLabel(o) }}</dd>
                      <dt class="text-ink-muted">Pago</dt>
                      <dd>
                        <span uiStatus [tone]="paymentTone(o)">{{ paymentText(o) }}</span>
                      </dd>
                    </dl>
                    <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-line pt-3">
                      <ng-container [ngTemplateOutlet]="rowActions" [ngTemplateOutletContext]="{ $implicit: o }" />
                    </div>
                  </div>
                </li>
              } @empty {
                <li uiCard>
                  <div uiCardBody class="items-center p-6 text-center">
                    <p class="font-medium text-ink-strong">{{ emptyText() }}</p>
                    <p class="text-sm text-ink-muted">Tus compras en la tienda aparecerán aquí.</p>
                  </div>
                </li>
              }
            </ul>
          }
        }
        <ui-paginator class="mt-3" [query]="query" [total]="view.total()" />
      } @else {
        <ui-table-panel>
          <table uiTable [(sort)]="query.sort" [attr.aria-busy]="orders.isLoading()">
            <thead>
              <tr>
                <th uiSortHeader="number">Pedido</th>
                <th uiSortHeader="createdAt">Fecha</th>
                <th>Para</th>
                <th uiSortHeader="status">Estado</th>
                <th>Entrega</th>
                <th uiSortHeader="paymentStatus">Pago</th>
                <th uiSortHeader="total" uiNum>Total</th>
                <th class="w-px"><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            @switch (ordersList.phase()) {
              @case ('skeleton') {
                <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="8"></tbody>
              }
              @case ('error') {
                <tbody>
                  <tr uiTableError [columns]="8" (retry)="orders.reload()"></tr>
                </tbody>
              }
              @case ('ready') {
                <tbody>
                  @for (o of view.rows(); track o.id) {
                    <tr [attr.data-testid]="'order-row'">
                      <td class="type-num font-semibold whitespace-nowrap">{{ o.numberLabel }}</td>
                      <td class="whitespace-nowrap">
                        {{ o.createdAt | appDate: 'dayMonth' }}
                        <span class="block text-xs text-ink-muted">{{ o.createdAt | appDate: 'time' }}</span>
                      </td>
                      <td data-testid="order-for">{{ forName(o) }}</td>
                      <td>
                        <span uiStatus [tone]="statusTone(o.status)">{{ statusText(o) }}</span>
                        <ng-container
                          [ngTemplateOutlet]="ticketsAndCode"
                          [ngTemplateOutletContext]="{ $implicit: o }"
                        />
                      </td>
                      <td data-testid="order-delivery">{{ deliveryLabel(o) }}</td>
                      <td>
                        <span uiStatus [tone]="paymentTone(o)">{{ paymentText(o) }}</span>
                      </td>
                      <td uiNum class="whitespace-nowrap">{{ formatPrice(o.total) }}</td>
                      <td>
                        <div class="flex flex-col items-end gap-1">
                          <ng-container [ngTemplateOutlet]="rowActions" [ngTemplateOutletContext]="{ $implicit: o }" />
                        </div>
                      </td>
                    </tr>
                  } @empty {
                    <tr
                      uiTableEmpty
                      [columns]="8"
                      icon="shopping-cart"
                      [title]="emptyText()"
                      description="Tus compras en la tienda aparecerán aquí."
                    ></tr>
                  }
                </tbody>
              }
            }
          </table>
          <ui-paginator [query]="query" [total]="view.total()" />
        </ui-table-panel>
      }
    }
  `,
})
export default class OrdersList {
  protected readonly formats = inject(Formats);
  protected readonly school = inject(SchoolContext);
  private readonly api = inject(StoreApiService);
  private readonly toast = inject(Toast);

  protected orders = rxResource({
    params: () => ({ schoolId: this.school.currentSchoolId() }),
    stream: ({ params }) => {
      if (!params.schoolId) {
        return of([] as StoreOrderDetail[]);
      }
      return this.api.myStoreOrders(params.schoolId).pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
    },
  });

  /** orders with smooth loading. */
  protected readonly ordersList = listState(this.orders);

  /** Phones and small tablets read each order as a card; the table is for wider screens. */
  protected readonly compact = (() => {
    const mq = typeof window !== 'undefined' ? window.matchMedia?.('(max-width: 899px)') : undefined;
    const matches = signal(mq?.matches ?? false);
    if (mq) {
      const onChange = (e: MediaQueryListEvent) => matches.set(e.matches);
      mq.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
    }
    return matches.asReadonly();
  })();

  protected readonly tab = signal<OrdersTab>('open');
  protected readonly payingId = signal<string | null>(null);

  /** Newest first. The orders come in full; sort and pages apply here, and the tab picks the rows. */
  protected readonly query = tableQuery({ sort: { active: 'createdAt', direction: 'desc' } });
  protected readonly view = clientRows(this.ordersList.rows, this.query, {
    sort: {
      number: (o) => Number(o.number),
      createdAt: (o) => o.createdAt,
      total: (o) => Number(o.total),
      status: (o) => o.status,
      paymentStatus: (o) => o.paymentStatus,
    },
    filter: (o) => isInProgress(o) === (this.tab() === 'open'),
  });

  protected readonly counts = computed(() => {
    const rows = this.ordersList.rows() ?? [];
    const open = rows.filter((o) => isInProgress(o)).length;
    return { open, past: rows.length - open };
  });

  protected readonly emptyText = computed(() =>
    this.tab() === 'open' ? 'No tienes pedidos en curso.' : 'Aún no tienes pedidos anteriores.',
  );

  protected selectTab(value: string | undefined) {
    this.tab.set(value === 'past' ? 'past' : 'open');
    this.query.page.set(1);
  }

  protected statusText = buyerStatusText;
  /** "Ana", "Mí" for the caller's own orders (teachers and staff), "—" for a guardian's order without a child. */
  protected forName = (o: StoreOrderDetail) => o.studentName ?? (o.forSelf === false ? '—' : 'Mí');
  protected deliveryLabel = (o: Parameters<typeof deliveryText>[0]) => deliveryText(o, this.formats.language());
  protected statusTone = (s: StoreOrderStatusValue) => ORDER_STATUS_TONE[s];
  protected paymentText = buyerPaymentText;
  protected paymentTone = buyerPaymentTone;
  protected canPay = canPayOrder;
  protected charged = isChargedToAccount;
  protected readonly statementLink = FAMILY_ACCOUNT_STATEMENT_LINK;

  /** The same mock payment as the checkout (BR .19 is enforced by the API). */
  protected pay(order: StoreOrderDetail) {
    this.payingId.set(order.id);
    this.api.processStorePayment({ orderIds: [order.id], simulateSuccess: true }).subscribe({
      next: () => {
        this.payingId.set(null);
        this.toast.showSuccess('¡Pago exitoso!');
        this.orders.reload();
      },
      error: (e: Error) => {
        this.payingId.set(null);
        this.toast.showError(e.message);
      },
    });
  }

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.school.currencyCode());
  }
}
