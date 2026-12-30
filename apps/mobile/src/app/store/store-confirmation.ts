import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { deliveryText, formatMoney, nextSteps, orderForText, PAYMENT_METHOD_LABEL } from '@/shared';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { ListSkeleton } from '../core/list-skeleton';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { OrderTickets, OrderTracker, StoreActions } from './store-parts';
import { StatementLink } from './statement-link';

/**
 * STO-001-S12, FR-STO-001.18 / .23: *¡Pedido recibido!*, full screen: a card per order (one per child, BR .16) with
 * its tracker or its ticket codes, the total, how it is paid and what happens next. Back goes to the store.
 */
@Component({
  selector: 'mob-store-confirmation',
  imports: [Alert, Button, Icon, ListSkeleton, OrderTickets, OrderTracker, RouterLink, StatementLink, StoreActions, StoreBar],
  template: `
    <div class="page" data-testid="store-confirmation">
      <mob-store-bar title="Pedido" [backTo]="'/store/' + slug()" />
      <div class="done">
        <ui-icon name="circle-check" class="text-6xl text-success" />
        <h2>¡Pedido recibido!</h2>
      </div>

      @if (orders.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudo cargar el detalle. Tu pedido está en Mis pedidos.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="orders.reload()">Reintentar</button>
        </div>
      } @else if (list(); as orders) {
        @for (o of orders; track o.id) {
          <section class="mx card" [attr.aria-label]="'Pedido ' + o.numberLabel" data-testid="confirmed-order">
            <p class="between strong">
              <span>{{ o.numberLabel }} · {{ forText(o) }}</span>
              <span class="type-num">{{ money(o.total) }}</span>
            </p>
            <p class="sub">{{ delivery(o) }}</p>
            <mob-order-tracker class="empty:hidden" [order]="o" />
            <mob-order-tickets class="empty:hidden" [items]="o.items" />
          </section>
        }
        <div class="mx facts">
          <p class="between strong">
            <span>Total</span>
            <span class="type-num" data-testid="confirmation-total">{{ money(total()) }}</span>
          </p>
          <p class="sub" data-testid="confirmation-method">Método de pago: {{ method() }}</p>
          <div data-testid="next-steps">
            @for (step of steps(); track step) {
              <p>{{ step }}</p>
            }
          </div>
        </div>
      } @else {
        <mob-list-skeleton class="mx" label="Cargando pedido" />
      }

      <mob-store-actions>
        @if (charged()) {
          <mob-statement-link />
        }
        <a uiButton [variant]="charged() ? 'secondary' : 'primary'" class="min-h-11 w-full" replaceUrl [routerLink]="['/store', slug(), 'orders']"
          >Ver mis pedidos</a
        >
        <a uiButton variant="ghost" class="min-h-11 w-full" replaceUrl [routerLink]="['/store', slug()]">Seguir comprando</a>
      </mob-store-actions>
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      min-height: calc(100dvh - env(safe-area-inset-top));
      padding-top: 0.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    p,
    h2 {
      margin: 0;
    }
    .done {
      display: grid;
      justify-items: center;
      gap: 0.5rem;
      font-family: var(--font-display);
      font-size: 1.5rem;
      text-align: center;
    }
    .card {
      display: grid;
      gap: 0.625rem;
      padding: 1rem;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .facts {
      display: grid;
      gap: 0.375rem;
    }
    .between {
      display: flex;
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
export class StoreConfirmation {
  /** Route parameter and query (`store/:slug/confirmation?ids=o1,o2`). */
  readonly slug = input.required<string>();
  readonly ids = input<string | undefined>();

  readonly #api = inject(StoreApi);

  protected readonly orders = rxResource({
    params: () => this.ids() ?? '',
    stream: ({ params }) => {
      const ids = params.split(',').filter(Boolean);
      return ids.length ? forkJoin(ids.map((id) => this.#api.order(id))) : of([]);
    },
  });
  protected readonly list = computed(() => (this.orders.hasValue() ? this.orders.value() : null));
  protected readonly total = computed(() => (this.list() ?? []).reduce((sum, o) => sum + Number(o.total), 0));
  protected readonly method = computed(() => {
    const first = this.list()?.[0];
    return first ? PAYMENT_METHOD_LABEL[first.paymentMethod] : '';
  });
  protected readonly charged = computed(() => (this.list() ?? []).some((o) => o.paymentMethod === 'FAMILY_ACCOUNT'));
  /** Of every order, without repeating a sentence. */
  protected readonly steps = computed(() => [...new Set((this.list() ?? []).flatMap((o) => nextSteps(o)))]);

  protected readonly forText = orderForText;
  protected readonly delivery = deliveryText;

  constructor() {
    refreshable(this.orders);
  }

  protected money(amount: unknown): string {
    return formatMoney(amount, this.list()?.[0]?.currencyCode);
  }
}
