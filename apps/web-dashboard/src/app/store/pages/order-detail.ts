import { SchoolContext } from '#/shared';
import { DatePipe } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { filter, map, switchMap } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import {
  buyerPaymentText,
  buyerStatusText,
  canPayOrder,
  FAMILY_ACCOUNT_STATEMENT_LINK,
  isChargedToAccount,
  deliveryText,
  formatMoney,
  orderForText,
  isNewOrder,
  PAYMENT_FAILED_TEXT,
  PAYMENT_METHOD_LABEL,
  StoreOrderStatusValue,
} from '../store-format';
import { Alert, Badge, Button, Confirmation, Toast, UiTable } from '#/ui';

@Component({
  selector: 'app-order-detail',
  imports: [Alert, UiTable, Badge, Button, RouterLink, DatePipe],
  template: `
    <a uiButton variant="ghost" size="sm" [routerLink]="['..']" class="mb-4">← Mis pedidos</a>
    @if (order.isLoading()) {
      <p>Cargando…</p>
    } @else if (!order.value()) {
      <div uiAlert tone="danger">Pedido no encontrado.</div>
    } @else {
      @let o = order.value()!;
      <div class="space-y-4">
        <h2 class="text-xl font-semibold" data-testid="order-number">Pedido {{ o.numberLabel }}</h2>
        <p class="text-sm text-ink-muted">{{ o.createdAt | date: 'medium' }}</p>
        <div class="flex flex-wrap gap-2">
          <span uiBadge data-testid="order-status">Estado: {{ statusText(o) }}</span>
          <span uiBadge data-testid="order-for">{{ forLabel(o) }}</span>
          <span uiBadge data-testid="order-delivery">Entrega: {{ deliveryLabel(o) }}</span>
          <span uiBadge data-testid="order-method">Método: {{ methodText(o.paymentMethod) }}</span>
          <span uiBadge data-testid="order-payment">Pago: {{ paymentText(o) }}</span>
        </div>
        @if (failedNotice() && canPay(o)) {
          <div uiAlert tone="warning" data-testid="payment-failed">{{ failedText }}</div>
        }
        @if (canPay(o) || charged(o) || canCancel(o)) {
          <div class="flex flex-wrap gap-2">
            @if (charged(o)) {
              <a uiButton variant="primary" [routerLink]="statementLink" data-testid="view-statement">Ver estado de cuenta</a>
            }
            @if (canPay(o)) {
              <button
                uiButton
                variant="primary"
                type="button"
                data-testid="pay-order"
                [loading]="busy() === 'pay'"
                [disabled]="busy() !== null"
                (click)="pay(o.id)"
              >
                Pagar
              </button>
            }
            @if (canCancel(o)) {
              <button
                uiButton
                variant="ghost"
                type="button"
                data-testid="cancel-order"
                [loading]="busy() === 'cancel'"
                [disabled]="busy() !== null"
                (click)="cancel(o.id, o.numberLabel)"
              >
                Cancelar pedido
              </button>
            }
          </div>
        }
        @if (o.notes) {
          <p class="text-sm" data-testid="order-notes"><span class="text-ink-muted">Tu nota para la tienda:</span> {{ o.notes }}</p>
        }
        @if (o.status === 'READY' && o.pickupCode && o.deliveryMethod !== 'CLASSROOM') {
          <div uiAlert tone="success" data-testid="pickup-code">
            <div>
              <p class="text-sm">Muestra este código en la tienda</p>
              <p class="type-num text-2xl font-bold tracking-widest">{{ o.pickupCode }}</p>
            </div>
          </div>
        }
        @if (o.status === 'CANCELLED' && o.cancelReason) {
          <div uiAlert tone="danger" data-testid="cancel-reason">Motivo de la cancelación: {{ o.cancelReason }}</div>
        }
        <table uiTable class="border border-line rounded-box">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Talla</th>
              <th>Cant.</th>
              <th>P. unit.</th>
              <th>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            @for (it of o.items; track it.id) {
              <tr>
                <td>{{ it.product?.name }}</td>
                <td>{{ it.variantLabel || '—' }}</td>
                <td>{{ it.quantity }}</td>
                <td>{{ formatPrice(it.unitPrice) }}</td>
                <td>{{ formatPrice(itemLineTotal(it)) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="text-lg font-bold">Total: {{ formatPrice(o.total) }}</p>
      </div>
    }
  `,
})
export default class OrderDetail {
  readonly id = input.required<string>();
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);
  private readonly toast = inject(Toast);
  private readonly confirmation = inject(Confirmation);

  /** The checkout sends a buyer here with `?pago=fallido` when the card payment didn't go through. */
  protected readonly failedNotice = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('pago') === 'fallido');
  protected readonly failedText = PAYMENT_FAILED_TEXT;
  protected readonly busy = signal<'pay' | 'cancel' | null>(null);

  protected order = rxResource({
    params: () => ({ id: this.id() }),
    stream: ({ params }) => this.api.storeOrder(params.id).pipe(map((o) => o ?? null)),
  });

  protected statusText = buyerStatusText;
  protected forLabel = orderForText;
  protected deliveryLabel = deliveryText;
  protected paymentText = buyerPaymentText;
  protected canPay = canPayOrder;
  protected charged = isChargedToAccount;
  protected readonly statementLink = FAMILY_ACCOUNT_STATEMENT_LINK;
  protected canCancel = (o: { status: StoreOrderStatusValue }) => isNewOrder(o.status);
  protected methodText = (m: keyof typeof PAYMENT_METHOD_LABEL) => PAYMENT_METHOD_LABEL[m] ?? m;

  /** The same mock payment as the checkout (BR .19 is enforced by the API). */
  protected pay(id: string) {
    this.busy.set('pay');
    this.api.processStorePayment({ orderIds: [id], simulateSuccess: true }).subscribe({
      next: () => {
        this.busy.set(null);
        this.failedNotice.set(false);
        this.toast.showSuccess('¡Pago exitoso!');
        this.order.reload();
      },
      error: (e: Error) => {
        this.busy.set(null);
        this.toast.showError(e.message);
      },
    });
  }

  /** BR .10: asks first, then cancels while the order is *Nuevo*; the API puts the stock back. */
  protected cancel(id: string, numberLabel: string) {
    this.confirmation
      .confirm({
        title: 'Cancelar pedido',
        message: `¿Cancelar el pedido ${numberLabel}?`,
        confirmText: 'Cancelar pedido',
        cancelText: 'Volver',
      })
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => {
          this.busy.set('cancel');
          return this.api.cancelMyStoreOrder(id);
        }),
      )
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.toast.showSuccess('Pedido cancelado.');
          this.order.reload();
        },
        error: (e: Error) => {
          this.busy.set(null);
          this.toast.showError(e.message);
          this.order.reload();
        },
      });
  }

  protected formatPrice(price: unknown): string {
    return formatMoney(price, this.school.currencyCode());
  }

  protected itemLineTotal(it: { quantity?: number | null; unitPrice?: unknown }): number {
    return Number(it.unitPrice ?? 0) * (it.quantity ?? 0);
  }
}
