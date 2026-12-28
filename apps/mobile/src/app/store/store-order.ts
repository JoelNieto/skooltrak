import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { UiStatus } from '#/ui/status';
import {
  buyerPaymentText,
  buyerPaymentTone,
  buyerStatusText,
  deliveryText,
  formatMoney,
  ORDER_STATUS_TONE,
  orderForText,
  PAYMENT_METHOD_LABEL,
  StoreBuyerOrderItem,
} from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { orderDate, TRACKER_STEPS, trackerStep } from './store-views';

/**
 * STO-001-S11, FR-STO-001.19: one order, read only: where it stands, the pickup code (BR .16) or the
 * ticket codes (BR .17), its lines, delivery and payment. It loads by order id alone, so a
 * notification still opens it after the store is switched off (BR .2). Cancelling and paying: S12.
 */
@Component({
  selector: 'mob-store-order',
  imports: [Alert, Button, Icon, Skeleton, StoreBar, UiStatus],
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

        @if (step() !== null) {
          <ol class="mx tracker" aria-label="Seguimiento" data-testid="tracker">
            @for (label of steps; track label; let i = $index) {
              <li [class.reached]="i <= step()!" [attr.aria-current]="i === step() ? 'step' : null">{{ label }}</li>
            }
          </ol>
        }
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
              @if (item.tickets.length) {
                <ul class="tickets" aria-label="Códigos de las entradas">
                  @for (t of item.tickets; track t.id) {
                    <li data-testid="ticket-code">
                      <span class="ticket type-num" [class.void]="t.voidedAt">{{ t.code }}</span>
                      @if (t.voidedAt) {
                        <span class="voided" data-testid="ticket-voided">Anulada</span>
                      }
                    </li>
                  }
                </ul>
              }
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
    .tracker {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.25rem;
      padding: 0;
      list-style: none;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
      text-align: center;
    }
    .tracker li {
      padding-top: 0.5rem;
      border-top: 4px solid var(--ui-line);
    }
    .tracker li.reached {
      border-color: var(--ui-action);
      color: var(--ui-ink-strong);
    }
    .tracker li[aria-current] {
      font-weight: 700;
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
    .tickets {
      margin: 0.25rem 0 0;
      padding: 0;
      list-style: none;
    }
    .ticket {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 1.25rem;
      font-weight: 700;
      letter-spacing: 0.15em;
    }
    .void {
      text-decoration: line-through;
      opacity: 0.6;
    }
    .voided {
      margin-left: 0.5rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--color-error);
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

  readonly #api = inject(StoreApi);

  protected readonly order = rxResource({
    params: () => this.orderId(),
    stream: ({ params }) => this.#api.order(params),
  });
  readonly #order = computed(() => (this.order.error() ? undefined : this.order.value()));
  protected readonly title = computed(() => {
    const o = this.#order();
    return o ? `Pedido ${o.numberLabel}` : 'Pedido';
  });
  protected readonly step = computed(() => {
    const o = this.#order();
    return o ? trackerStep(o) : null;
  });
  /** Unknown, or not the caller's (BR-STO-001.8): retrying can't help. */
  protected readonly missing = computed(() => {
    const error = this.order.error();
    return error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
  });

  protected readonly steps = TRACKER_STEPS;
  protected readonly date = orderDate;
  protected readonly forText = orderForText;
  protected readonly statusText = buyerStatusText;
  protected readonly statusTone = ORDER_STATUS_TONE;
  protected readonly delivery = deliveryText;
  protected readonly methods = PAYMENT_METHOD_LABEL;
  protected readonly paymentText = buyerPaymentText;
  protected readonly paymentTone = buyerPaymentTone;

  constructor() {
    refreshable(this.order);
  }

  protected money(amount: unknown): string {
    return formatMoney(amount, this.#order()?.currencyCode);
  }

  protected lineTotal(item: StoreBuyerOrderItem): number {
    return Number(item.unitPrice) * item.quantity;
  }
}
