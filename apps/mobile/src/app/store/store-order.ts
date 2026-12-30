import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { UiStatus } from '#/ui/status';
import {
  buyerPaymentText,
  buyerPaymentTone,
  buyerStatusText,
  canPayOrder,
  deliveryText,
  formatMoney,
  isChargedToAccount,
  isNewOrder,
  ORDER_STATUS_TONE,
  orderForText,
  PAYMENT_FAILED_TEXT,
  PAYMENT_METHOD_LABEL,
  StoreBuyerOrder,
  StoreBuyerOrderItem,
} from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, Observable } from 'rxjs';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { StatementLink } from './statement-link';
import { storeErrorText } from './store-errors';
import { OrderTickets, OrderTracker, StoreConfirm } from './store-parts';
import { orderDate } from './store-views';

/**
 * STO-001-S11, FR-STO-001.19: one order: where it stands, the pickup code (BR .16) or the
 * ticket codes (BR .17), its lines, delivery and payment. It loads by order id alone, so a
 * notification still opens it after the store is switched off (BR .2).
 * STO-001-S12: cancelling while it is *Nuevo* (BR .10), paying an unpaid card order (BR .19) and the way to the
 * statement of one charged to the family account.
 */
@Component({
  selector: 'mob-store-order',
  imports: [Alert, Button, Icon, OrderTickets, OrderTracker, Skeleton, StatementLink, StoreBar, StoreConfirm, UiStatus],
  template: `
    <div class="page" data-testid="store-order">
      <mob-store-bar [title]="title()" [fallback]="'/store/' + slug() + '/orders'" />

      @if (order.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          @if (missing()) {
            <span>Pedido no encontrado.</span>
          } @else {
            <span>No se pudo cargar el pedido.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="order.reload()">Reintentar</button>
          }
        </div>
      } @else if (order.value(); as o) {
        <div class="mx head">
          <p class="sub">{{ date(o.createdAt) }} · {{ forText(o) }}</p>
          <span uiStatus [tone]="statusTone[o.status]" data-testid="order-status">{{ statusText(o) }}</span>
        </div>

        @if (pago() === 'fallido' && canPay(o)) {
          <div uiAlert tone="warning" class="mx" data-testid="payment-failed"><ui-icon name="circle-alert" />{{ failedText }}</div>
        }
        <mob-order-tracker class="mx empty:hidden" [order]="o" />
        @if (o.status === 'CANCELLED') {
          <div uiAlert tone="danger" class="mx" data-testid="order-cancelled">
            <ui-icon name="circle-alert" />
            <div>
              <p class="strong">Cancelado</p>
              @if (o.cancelReason) {
                <p data-testid="cancel-reason">{{ o.cancelReason }}</p>
              }
            </div>
          </div>
        }
        @if (o.pickupCode) {
          <section class="mx box code" data-testid="pickup-code">
            <p class="sub">Muestra este código en la tienda</p>
            <p class="big type-num">{{ o.pickupCode }}</p>
          </section>
        }

        <h2 class="h inset-head">Artículos</h2>
        <ul class="inset-list mx" data-testid="order-items">
          @for (item of o.items; track item.id) {
            <li class="item">
              <div class="line">
                <span class="strong">{{ item.product?.name }}</span>
                <span class="strong type-num">{{ money(lineTotal(item)) }}</span>
              </div>
              <p class="sub">
                {{ item.variantLabel ? 'Talla ' + item.variantLabel + ' · ' : '' }}{{ item.quantity }} × {{ money(item.unitPrice) }}
              </p>
              <mob-order-tickets [items]="[item]" />
            </li>
          }
        </ul>

        <dl class="inset-list mx facts">
          <div class="inset-item">
            <dt>Total</dt>
            <dd class="strong type-num" data-testid="order-total">{{ money(o.total) }}</dd>
          </div>
          @if (o.notes) {
            <div class="inset-item">
              <dt>Tu nota para la tienda</dt>
              <dd data-testid="order-notes">{{ o.notes }}</dd>
            </div>
          }
          <div class="inset-item">
            <dt>Entrega</dt>
            <dd data-testid="order-delivery">{{ delivery(o) }}</dd>
          </div>
          <div class="inset-item">
            <dt>Método de pago</dt>
            <dd data-testid="order-method">{{ methods[o.paymentMethod] }}</dd>
          </div>
          <div class="inset-item">
            <dt>Pago</dt>
            <dd data-testid="order-payment"><span uiStatus [tone]="paymentTone(o)">{{ paymentText(o) }}</span></dd>
          </div>
        </dl>

        @if (error(); as text) {
          <div uiAlert tone="danger" class="mx" role="alert" data-testid="order-error"><ui-icon name="circle-alert" />{{ text }}</div>
        }
        @if (charged(o) || canPay(o) || canCancel(o)) {
          <div class="mx actions">
            @if (charged(o)) {
              <mob-statement-link />
            }
            @if ((canPay(o) || canCancel(o)) && connectivity.offline()) {
              <p class="sub" data-testid="offline-note">{{ offlineAction }}</p>
            }
            @if (canPay(o)) {
              <button
                uiButton
                variant="primary"
                type="button"
                class="min-h-11 w-full"
                data-testid="pay-order"
                [loading]="busy() === 'pay'"
                [disabled]="!!busy() || connectivity.offline()"
                (click)="pay(o)"
              >
                Pagar {{ money(o.total) }}
              </button>
            }
            @if (canCancel(o)) {
              <button
                uiButton
                variant="ghost"
                type="button"
                class="min-h-11 w-full"
                data-testid="cancel-order"
                [loading]="busy() === 'cancel'"
                [disabled]="!!busy() || connectivity.offline()"
                (click)="asking.set(true)"
              >
                Cancelar pedido
              </button>
            }
          </div>
          <mob-store-confirm
            title="Cancelar pedido"
            action="Cancelar pedido"
            [text]="'¿Cancelar el pedido ' + o.numberLabel + '?'"
            [(open)]="asking"
            (confirmed)="cancel(o)"
          />
        }
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando pedido">
          <div uiSkeleton class="block h-16 w-full"></div>
          <div uiSkeleton class="block h-32 w-full"></div>
        </div>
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
    p {
      margin: 0;
    }
    .head,
    .line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .sub,
    dt {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .strong {
      font-weight: 600;
    }
    .box {
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .code {
      padding: 1rem;
      text-align: center;
    }
    .big {
      font-size: 2.25rem;
      font-weight: 700;
      letter-spacing: 0.2em;
    }
    .h {
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .item {
      padding: 0.75rem 1rem;
    }
    .facts > div {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.75rem 1rem;
    }
    dd {
      margin: 0;
      text-align: right;
      overflow-wrap: anywhere;
    }
    .actions,
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class StoreOrderPage {
  /** Route parameters (`store/:slug/orders/:orderId`). */
  readonly slug = input.required<string>();
  readonly orderId = input.required<string>();
  /** `?pago=fallido`: the cart sends the guardian here when the card payment didn't go through. */
  readonly pago = input<string | undefined>();

  readonly #api = inject(StoreApi);
  readonly #haptics = inject(Haptics);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;
  protected readonly failedText = PAYMENT_FAILED_TEXT;

  protected readonly busy = signal<'pay' | 'cancel' | null>(null);
  protected readonly asking = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly order = rxResource({
    params: () => this.orderId(),
    stream: ({ params }) => this.#api.order(params),
  });
  readonly #order = computed(() => (this.order.error() ? undefined : this.order.value()));
  protected readonly title = computed(() => {
    const o = this.#order();
    return o ? `Pedido ${o.numberLabel}` : 'Pedido';
  });
  /** Unknown, or not the caller's (BR-STO-001.8): retrying can't help. */
  protected readonly missing = computed(() => {
    const error = this.order.error();
    return error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
  });

  protected readonly date = orderDate;
  protected readonly forText = orderForText;
  protected readonly statusText = buyerStatusText;
  protected readonly statusTone = ORDER_STATUS_TONE;
  protected readonly delivery = deliveryText;
  protected readonly methods = PAYMENT_METHOD_LABEL;
  protected readonly paymentText = buyerPaymentText;
  protected readonly paymentTone = buyerPaymentTone;
  protected readonly charged = isChargedToAccount;
  protected readonly canPay = canPayOrder;
  protected readonly canCancel = (o: StoreBuyerOrder) => isNewOrder(o.status);

  constructor() {
    refreshable(this.order);
  }

  protected pay(o: StoreBuyerOrder): Promise<void> {
    return this.#act('pay', this.#api.pay([o.id]), 'No se pudo completar el pago. Intenta de nuevo.');
  }

  protected cancel(o: StoreBuyerOrder): Promise<void> {
    return this.#act('cancel', this.#api.cancelOrder(o.id), 'No se pudo cancelar el pedido. Intenta de nuevo.');
  }

  /** Reloads whatever the answer: a refusal means the school moved the order meanwhile. */
  async #act(kind: 'pay' | 'cancel', request: Observable<unknown>, failed: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(kind);
    this.error.set(null);
    try {
      await firstValueFrom(request);
      this.#haptics.success();
    } catch (error) {
      this.error.set(storeErrorText(error, failed));
      this.#haptics.error();
    } finally {
      this.busy.set(null);
      this.order.reload();
    }
  }

  protected money(amount: unknown): string {
    return formatMoney(amount, this.#order()?.currencyCode);
  }

  protected lineTotal(item: StoreBuyerOrderItem): number {
    return Number(item.unitPrice) * item.quantity;
  }
}
