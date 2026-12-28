import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { Chip, ChipCount } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { UiStatus } from '#/ui/status';
import {
  buyerPaymentText,
  buyerPaymentTone,
  buyerStatusText,
  deliveryText,
  formatMoney,
  isInProgress,
  ORDER_STATUS_TONE,
  StoreBuyerOrder,
} from '@/shared';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ListSkeleton } from '../core/list-skeleton';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { orderDate } from './store-views';

type Tab = 'open' | 'past';

/** STO-001-S11, FR-STO-001.19: the guardian's orders of one store, *En curso* apart from *Anteriores*. Read only. */
@Component({
  selector: 'mob-store-orders',
  imports: [Alert, Button, Chip, ChipCount, EmptyState, Icon, ListSkeleton, RouterLink, StoreBar, UiStatus],
  template: `
    <div class="page" data-testid="store-orders">
      <mob-store-bar title="Mis pedidos" [fallback]="'/store/' + slug()" />

      @if (school.error() || orders.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No pudimos cargar tus pedidos.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="retry()">Reintentar</button>
        </div>
      } @else if (orders.value()) {
        <div role="group" aria-label="Pedidos" class="chips">
          <button uiChip type="button" data-testid="tab-open" [pressed]="tab() === 'open'" (click)="tab.set('open')">
            En curso <span uiChipCount>{{ open().length }}</span>
          </button>
          <button uiChip type="button" data-testid="tab-past" [pressed]="tab() === 'past'" (click)="tab.set('past')">
            Anteriores <span uiChipCount>{{ past().length }}</span>
          </button>
        </div>
        @if (rows().length) {
          <ul class="inset-list rows">
            @for (o of rows(); track o.id) {
              <li>
                <a class="row" [routerLink]="['/store', slug(), 'orders', o.id]" data-testid="order-row">
                  <span class="line">
                    <span class="strong type-num">{{ o.numberLabel }}</span>
                    <span class="strong type-num">{{ money(o) }}</span>
                  </span>
                  <span class="line">
                    <span class="sub">{{ date(o.createdAt) }}</span>
                    <span uiStatus [tone]="statusTone[o.status]">{{ statusText(o) }}</span>
                  </span>
                  <span class="sub">Para {{ forName(o) }} · {{ delivery(o) }}</span>
                  <span uiStatus [tone]="paymentTone(o)">{{ paymentText(o) }}</span>
                </a>
              </li>
            }
          </ul>
        } @else {
          <div class="mx">
            <lib-empty-state
              icon="receipt"
              color="neutral"
              [title]="tab() === 'open' ? 'No tienes pedidos en curso.' : 'Aún no tienes pedidos anteriores.'"
              description="Tus compras en la tienda aparecerán aquí."
            />
          </div>
        }
      } @else {
        <mob-list-skeleton class="mx" label="Cargando pedidos" />
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 0.5rem 0 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .chips {
      display: flex;
      gap: 0.375rem;
      padding: 0 1rem;
    }
    .rows {
      margin: 0 1rem;
    }
    .row {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      min-height: 4rem;
      padding: 0.75rem 1rem;
      color: inherit;
      text-decoration: none;
    }
    .line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .strong {
      font-weight: 600;
    }
    .sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
  `,
})
export class StoreOrders {
  /** Route parameter (`store/:slug/orders`). */
  readonly slug = input.required<string>();

  readonly #api = inject(StoreApi);

  protected readonly school = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.#api.school(params),
  });
  protected readonly orders = rxResource({
    params: () => (this.school.error() ? undefined : this.school.value()?.id),
    stream: ({ params }) => this.#api.orders(params),
  });

  protected readonly tab = signal<Tab>('open');
  readonly #all = computed(() => (this.orders.error() ? [] : (this.orders.value() ?? [])));
  protected readonly open = computed(() => this.#all().filter((o) => isInProgress(o)));
  protected readonly past = computed(() => this.#all().filter((o) => !isInProgress(o)));
  /** Newest first, as the API sends them. */
  protected readonly rows = computed(() => (this.tab() === 'open' ? this.open() : this.past()));

  protected readonly date = orderDate;
  protected readonly statusText = buyerStatusText;
  protected readonly statusTone = ORDER_STATUS_TONE;
  protected readonly paymentText = buyerPaymentText;
  protected readonly paymentTone = buyerPaymentTone;
  protected readonly delivery = deliveryText;

  constructor() {
    refreshable(this.school, this.orders);
  }

  protected retry(): void {
    this.school.reload();
    this.orders.reload();
  }

  protected money(o: StoreBuyerOrder): string {
    return formatMoney(o.total, o.currencyCode);
  }

  /** The child, "mí" for the caller's own order (teachers and staff), or "—" for one without a child. */
  protected forName(o: StoreBuyerOrder): string {
    return o.studentName ?? (o.forSelf === false ? '—' : 'mí');
  }
}
