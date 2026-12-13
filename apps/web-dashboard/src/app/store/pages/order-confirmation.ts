import { SchoolContext } from '#/shared';
import { Button, Icon } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { StoreApiService, StoreOrderDetail } from '../store-api.service';
import { formatMoney, PAYMENT_METHOD_LABEL } from '../store-format';

/** STO-001-S16 FR .18: what happens next, from the order's pickup place and how it is paid. */
export function nextSteps(o: Pick<StoreOrderDetail, 'paymentMethod' | 'paymentStatus' | 'pickup'>): string[] {
  const steps: string[] = [];
  if (o.pickup?.enabled) {
    const place = o.pickup.location?.trim() || 'la tienda';
    const hours = o.pickup.hours?.trim();
    steps.push(`Te avisaremos cuando esté listo para retirar en ${place}${hours ? ` (${hours})` : ''}.`);
  }
  if (o.paymentMethod === 'COUNTER') steps.push('Pagas al retirarlo.');
  else if (o.paymentMethod === 'CARD' && o.paymentStatus === 'PAID') steps.push('Pagado con tarjeta.');
  return steps;
}

@Component({
  selector: 'app-order-confirmation',
  imports: [Button, RouterLink, Icon],
  template: `
    <div class="max-w-lg mx-auto text-center space-y-4 py-8">
      <ui-icon name="circle-check" class="text-6xl text-success" />
      <h1 class="text-2xl font-bold">¡Pedido recibido!</h1>
      @if (order.value(); as o) {
        <p class="text-ink">
          Número de pedido: <strong data-testid="order-number">{{ o.numberLabel }}</strong>
        </p>
        <p class="text-lg font-semibold">Total: {{ formatPrice(o.total) }}</p>
        <p class="text-sm text-ink-muted" data-testid="order-method">Método de pago: {{ methodLabel(o.paymentMethod) }}</p>
        <div class="space-y-1" data-testid="next-steps">
          @for (step of steps(); track step) {
            <p>{{ step }}</p>
          }
        </div>
        <div class="flex flex-col items-center gap-2">
          <a uiButton variant="primary" [routerLink]="['../..', 'orders']">Ver mis pedidos</a>
          <a uiButton variant="ghost" size="sm" [routerLink]="['../..']">Seguir comprando</a>
        </div>
      } @else if (order.isLoading()) {
        <p>Cargando…</p>
      }
    </div>
  `,
})
export default class OrderConfirmation {
  readonly id = input.required<string>();
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);

  protected order = rxResource({
    params: () => ({ id: this.id() }),
    stream: ({ params }) => this.api.storeOrder(params.id).pipe(map((o) => o ?? null)),
  });

  protected readonly steps = computed(() => {
    const o = this.order.hasValue() ? this.order.value() : null;
    return o ? nextSteps(o) : [];
  });

  protected methodLabel = (m: StoreOrderDetail['paymentMethod']) => PAYMENT_METHOD_LABEL[m] ?? m;

  protected formatPrice(price: unknown): string {
    return formatMoney(price, this.school.currencyCode());
  }
}
