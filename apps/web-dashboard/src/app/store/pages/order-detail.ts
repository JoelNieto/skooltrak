import { SchoolContext } from '#/shared';
import { DatePipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import {
  formatMoney,
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  StoreOrderStatusValue,
  StorePaymentStatusValue,
} from '../store-format';
import { Alert, Badge, Button, UiTable } from '#/ui';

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
          <span uiBadge data-testid="order-status">Estado: {{ statusText(o.status) }}</span>
          <span uiBadge data-testid="order-payment">Pago: {{ paymentText(o.paymentStatus) }}</span>
        </div>
        @if (o.status === 'READY' && o.pickupCode) {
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

  protected order = rxResource({
    params: () => ({ id: this.id() }),
    stream: ({ params }) => this.api.storeOrder(params.id).pipe(map((o) => o ?? null)),
  });

  protected statusText = (s: StoreOrderStatusValue) => ORDER_STATUS_LABEL[s];
  protected paymentText = (s: StorePaymentStatusValue) => PAYMENT_STATUS_LABEL[s];

  protected formatPrice(price: unknown): string {
    return formatMoney(price, this.school.currencyCode());
  }

  protected itemLineTotal(it: { quantity?: number | null; unitPrice?: unknown }): number {
    return Number(it.unitPrice ?? 0) * (it.quantity ?? 0);
  }
}
