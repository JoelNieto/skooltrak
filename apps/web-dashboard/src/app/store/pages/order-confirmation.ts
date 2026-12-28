import { SchoolContext } from '#/shared';
import { Button, Card, CardBody, Icon, Formats } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { StoreApiService, StoreOrderDetail } from '../store-api.service';
import { StoreTickets } from '../store-tickets';
import { deliveryText, FAMILY_ACCOUNT_STATEMENT_LINK, orderForText, PAYMENT_METHOD_LABEL } from '../store-format';

/**
 * STO-001-S16 FR .18 / STO-001-S08: what happens next, from how each order is delivered and how it is paid.
 * A classroom order goes to the child's class; a pickup order is told when it is ready, at the pickup place.
 */
export function nextSteps(
  o: Pick<StoreOrderDetail, 'paymentMethod' | 'paymentStatus' | 'pickup'> &
    Partial<Pick<StoreOrderDetail, 'deliveryMethod'>>,
): string[] {
  const steps: string[] = [];
  if (o.deliveryMethod === 'DIGITAL') {
    // STO-001-S10: the codes show on the order; there is nothing to pick up.
    if (o.paymentStatus === 'PAID' || o.paymentMethod === 'FAMILY_ACCOUNT')
      steps.push('Tus entradas ya están listas: guarda los códigos.');
  } else if (o.deliveryMethod === 'CLASSROOM') {
    steps.push('Lo entregamos en su salón cuando esté listo.');
  } else if (o.pickup?.enabled) {
    const place = o.pickup.location?.trim() || 'la tienda';
    const hours = o.pickup.hours?.trim();
    steps.push(`Te avisaremos cuando esté listo para retirar en ${place}${hours ? ` (${hours})` : ''}.`);
  }
  if (o.paymentMethod === 'FAMILY_ACCOUNT')
    steps.push('Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.');
  else if (o.paymentMethod === 'COUNTER') steps.push('Pagas al retirarlo.');
  else if (o.paymentMethod === 'CARD' && o.paymentStatus === 'PAID') steps.push('Pagado con tarjeta.');
  return steps;
}

@Component({
  selector: 'app-order-confirmation',
  imports: [Button, Card, CardBody, RouterLink, Icon, StoreTickets],
  template: `
    <section uiCard class="mx-auto my-4 max-w-lg">
      <div uiCardBody class="items-stretch gap-4 p-6 text-center sm:p-8">
        <ui-icon name="circle-check" class="self-center text-6xl text-success" />
        <h1 class="text-2xl font-bold">¡Pedido recibido!</h1>
        @if (orders(); as list) {
          @if (list.length) {
            <ul class="space-y-1" data-testid="order-rows">
              @for (o of list; track o.id) {
                <li class="text-ink" data-testid="order-row">
                  <strong data-testid="order-number">{{ o.numberLabel }}</strong>
                  · {{ forLabel(o) }} · {{ deliveryLabel(o) }} · {{ formatPrice(o.total) }}
                  <app-store-tickets [items]="o.items" />
                </li>
              }
            </ul>
            <p class="text-lg font-semibold" data-testid="order-total">Total: {{ formatPrice(total()) }}</p>
            <p class="text-sm text-ink-muted" data-testid="order-method">
              Método de pago: {{ methodLabel(list[0].paymentMethod) }}
            </p>
            <div class="space-y-1" data-testid="next-steps">
              @for (step of steps(); track step) {
                <p>{{ step }}</p>
              }
            </div>
            <div class="flex flex-col items-center gap-2">
              @if (charged()) {
                <a uiButton variant="primary" [routerLink]="statementLink" data-testid="view-statement"
                  >Ver estado de cuenta</a
                >
              }
              <a uiButton [variant]="charged() ? 'ghost' : 'primary'" [routerLink]="['..', 'orders']"
                >Ver mis pedidos</a
              >
              <a uiButton variant="ghost" size="sm" [routerLink]="['..']">Seguir comprando</a>
            </div>
          }
        } @else if (loading.isLoading()) {
          <p>Cargando…</p>
        }
      </div>
    </section>
  `,
})
export default class OrderConfirmation {
  protected readonly formats = inject(Formats);
  /** `?ids=o1,o2`: the orders of the checkout (STO-001-S08: one per child). */
  readonly ids = input<string | undefined>();
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);

  protected loading = rxResource({
    params: () => ({ ids: (this.ids() ?? '').split(',').filter(Boolean) }),
    stream: ({ params }) =>
      params.ids.length ? forkJoin(params.ids.map((id) => this.api.storeOrder(id))) : of([] as StoreOrderDetail[]),
  });

  protected readonly orders = computed(() => (this.loading.hasValue() ? (this.loading.value() ?? []) : null));
  protected readonly total = computed(() => (this.orders() ?? []).reduce((sum, o) => sum + Number(o.total), 0));

  /** The steps of every order, without repeating the same sentence. */
  protected readonly steps = computed(() => [...new Set((this.orders() ?? []).flatMap((o) => nextSteps(o)))]);

  protected readonly statementLink = FAMILY_ACCOUNT_STATEMENT_LINK;
  protected readonly charged = computed(() => (this.orders() ?? []).some((o) => o.paymentMethod === 'FAMILY_ACCOUNT'));

  protected methodLabel = (m: StoreOrderDetail['paymentMethod']) => PAYMENT_METHOD_LABEL[m] ?? m;
  protected forLabel = orderForText;
  protected deliveryLabel = (o: StoreOrderDetail) => deliveryText(o, this.formats.language());

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.school.currencyCode());
  }
}
