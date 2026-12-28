import { SchoolContext } from '#/shared';
import { Alert, Button, Card, CardBody, Toast, UiChoice, UiField, UiInput, UiRadio, UiToggle, Formats } from '#/ui';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { FOR_ME } from '../buying-for.service';
import { CartLine, CartService } from '../cart.service';
import { StoreApiService, StoreCheckoutOptionsView } from '../store-api.service';
import {
  forText,
  PAYMENT_METHOD_HINT,
  PAYMENT_METHOD_LABEL,
  StoreDeliveryMethodValue,
  StorePaymentMethodValue,
} from '../store-format';
import { Storefront } from '../storefront.service';

/** The family's note for the store (STO-001-S16): at most this many characters. */
export const NOTE_MAX = 300;

/**
 * STO-001-S16 FR .18: the order summary, the pickup place, an optional note, the payment method and one button.
 * Card is the store's mock payment (BR .19); pay at pickup only confirms the order.
 */
@Component({
  selector: 'app-checkout',
  imports: [Alert, Card, CardBody, UiChoice, UiField, UiInput, UiRadio, UiToggle, Button, FormsModule],
  template: `
    <h2 class="text-xl font-semibold mb-4">Confirmar pedido</h2>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else if (!cart.lines().length) {
      <p class="mb-4">No hay artículos en el carrito.</p>
    } @else {
      <div class="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section uiCard>
          <div uiCardBody class="gap-3">
            <h3 class="font-semibold">Resumen</h3>
            <ul class="space-y-1 text-sm" data-testid="checkout-lines">
              @for (line of cart.lines(); track line.id) {
                <li class="flex justify-between gap-2">
                  <span>
                    {{ line.variant?.product?.name }}
                    @if (line.variant?.label) {
                      <span class="text-ink-muted"> (Talla {{ line.variant?.label }})</span>
                    }
                    × {{ line.quantity }}
                  </span>
                  <span class="type-num">{{ formatPrice(lineSubtotal(line)) }}</span>
                </li>
              }
            </ul>
            <p class="flex justify-between border-t border-line pt-2 text-lg font-semibold">
              <span>Total</span>
              <span class="type-num" data-testid="checkout-total">{{ formatPrice(cart.subtotal()) }}</span>
            </p>
          </div>
        </section>
        <section uiCard>
          <div uiCardBody class="gap-4">
            @for (g of deliveries(); track g.key) {
              <fieldset class="space-y-2" [attr.aria-label]="'Entrega ' + g.title" data-testid="checkout-delivery">
                <legend class="text-sm font-semibold mb-2" data-testid="checkout-delivery-title">{{ g.title }}</legend>
                @for (m of g.methods; track m) {
                  <label
                    class="flex cursor-pointer items-start gap-3 rounded-box border border-line p-3 has-checked:border-action has-checked:bg-action-subtle"
                    [attr.data-testid]="'delivery-' + g.key + '-' + m"
                  >
                    <input
                      uiRadio
                      type="radio"
                      [name]="'delivery-' + g.key"
                      [value]="m"
                      [checked]="g.method === m"
                      (change)="pickDelivery(g.key, m)"
                    />
                    <span class="font-medium">{{ g.labels[m] }}</span>
                  </label>
                } @empty {
                  <div uiAlert tone="warning" data-testid="checkout-blocked">{{ g.blocked }}</div>
                }
              </fieldset>
            }
            @for (g of digitalGroups(); track g.key) {
              <div class="rounded-box border border-line bg-surface-0 p-3 text-sm" data-testid="checkout-digital">
                <p class="font-semibold">{{ g.title }} · Entradas digitales</p>
                <p class="text-ink-muted">Entrega digital: verás los códigos al confirmar.</p>
              </div>
            }
            <ui-field label="Nota para la tienda" [optional]="true" [hint]="note().length + ' / ' + noteMax">
              <textarea
                uiInput
                rows="3"
                [attr.maxlength]="noteMax"
                data-testid="checkout-note"
                [value]="note()"
                (input)="note.set($any($event.target).value)"
              ></textarea>
            </ui-field>
            <fieldset class="space-y-2" aria-label="Método de pago">
              <legend class="text-sm font-semibold mb-2">Cómo pagas</legend>
              @if (options.isLoading()) {
                <p class="text-sm text-ink-muted">Cargando…</p>
              } @else if (!methods().length) {
                <div uiAlert tone="warning" data-testid="checkout-no-methods">
                  {{
                    hasDigital()
                      ? 'Las entradas digitales se pagan con tarjeta o cuenta familiar.'
                      : 'No hay un método de pago disponible para ti en esta tienda.'
                  }}
                </div>
              }
              @if (familyUnavailable()) {
                <p class="text-sm text-ink-muted" data-testid="checkout-family-unavailable">{{ familyUnavailable() }}</p>
              }
              @for (m of methods(); track m) {
                <label
                  class="flex cursor-pointer items-start gap-3 rounded-box border border-line p-3 has-checked:border-action has-checked:bg-action-subtle"
                  [attr.data-testid]="'method-' + m"
                >
                  <input
                    uiRadio
                    type="radio"
                    name="payment-method"
                    [value]="m"
                    [checked]="method() === m"
                    (change)="chosen.set(m)"
                  />
                  <span>
                    <span class="block font-medium">{{ methodLabel(m) }}</span>
                    <span class="block text-sm text-ink-muted">{{ methodHint(m) }}</span>
                  </span>
                </label>
              }
            </fieldset>
            <button
              uiButton
              variant="primary"
              type="button"
              data-testid="checkout-submit"
              [loading]="paying()"
              [disabled]="paying() || !method() || blocked() || !options.hasValue()"
              (click)="submit()"
            >
              {{ submitLabel() }}
            </button>
            @if (method() === 'CARD') {
              <ui-choice label="Simular pago fallido">
                <input uiToggle size="sm" type="checkbox" data-testid="simulate-fail" [(ngModel)]="simulateFail" />
              </ui-choice>
            }
          </div>
        </section>
      </div>
    }
  `,
})
export default class Checkout {
  protected readonly formats = inject(Formats);
  protected readonly school = inject(SchoolContext);
  protected readonly cart = inject(CartService);
  private readonly api = inject(StoreApiService);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly storefront = inject(Storefront);

  constructor() {
    // STO-001-S07 FR .20: no checkout while the store is paused; the cart explains why.
    effect(() => {
      if (this.storefront.paused()) void this.router.navigate(['../cart'], { relativeTo: this.route, replaceUrl: true });
    });
  }

  protected readonly noteMax = NOTE_MAX;
  protected readonly note = signal('');
  protected simulateFail = false;
  protected readonly paying = signal(false);
  protected readonly chosen = signal<StorePaymentMethodValue | null>(null);

  /** BR .14: what the store offers this caller; the API decides. */
  protected readonly options = rxResource<StoreCheckoutOptionsView, { schoolId: string | null }>({
    params: () => ({ schoolId: this.school.currentSchoolId() }),
    stream: ({ params }) =>
      params.schoolId
        ? this.api.storeCheckoutOptions(params.schoolId)
        : of({
            methods: [],
            hasDigital: false,
            children: [],
            familyAccountUnavailable: null,
            canBuyForMe: false,
            selfDeliveryMethods: [],
            pickupLocation: null,
            pickupHours: null,
          } as StoreCheckoutOptionsView),
  });
  protected readonly methods = computed(() => (this.options.hasValue() ? (this.options.value().methods ?? []) : []));
  /** STO-001-S10: the cart has a ticket, so pay at pickup isn't offered. */
  protected readonly hasDigital = computed(() => this.cart.lines().some((l) => l.variant?.product?.fulfillment === 'DIGITAL'));

  /** The delivery picked for each child ("me" for "Para mí"); the default is classroom when offered, else pickup. */
  protected readonly picked = signal<Record<string, StoreDeliveryMethodValue>>({});

  /**
   * STO-001-S08 FR .17 / BR .13: one delivery choice per child in the cart (and "Para mí"), among the methods the
   * store offers that child. No method at all blocks the checkout until those lines are removed.
   */
  protected readonly deliveries = computed(() => {
    const options = this.options.hasValue() ? this.options.value() : null;
    const picked = this.picked();
    const place = [options?.pickupLocation?.trim(), options?.pickupHours?.trim() ? `(${options.pickupHours.trim()})` : '']
      .filter(Boolean)
      .join(' ');
    const groups = new Map<string, { name: string | null; lines: CartLine[] }>();
    // STO-001-S10 BR .16: the digital lines are their own order and take no delivery choice.
    for (const line of this.cart.lines().filter((l) => l.variant?.product?.fulfillment !== 'DIGITAL')) {
      const key = line.studentId ?? FOR_ME;
      const group = groups.get(key) ?? { name: line.student?.firstName ?? null, lines: [] };
      group.lines.push(line);
      groups.set(key, group);
    }
    return [...groups.entries()]
      .sort(([a, ga], [b, gb]) => (a === FOR_ME ? 1 : b === FOR_ME ? -1 : (ga.name ?? '').localeCompare(gb.name ?? '')))
      .map(([key, group]) => {
        const child = options?.children.find((c) => c.id === key);
        const offered = key === FOR_ME ? (options?.selfDeliveryMethods ?? []) : (child?.deliveryMethods ?? []);
        const methods = offered.filter((m): m is 'CLASSROOM' | 'PICKUP' => m === 'CLASSROOM' || m === 'PICKUP');
        const method = picked[key] && methods.includes(picked[key] as 'CLASSROOM' | 'PICKUP') ? picked[key] : (methods[0] ?? null);
        return {
          key,
          studentId: key === FOR_ME ? null : key,
          title: forText(group.name),
          methods,
          method,
          labels: {
            CLASSROOM: `En su salón · ${child?.classGroupName ?? ''}`,
            PICKUP: `Retiro en la tienda${place ? ` · ${place}` : ''}`,
            DIGITAL: '',
          } as Record<StoreDeliveryMethodValue, string>,
          blocked: `Retiro en la tienda no está disponible para ${key === FOR_ME ? 'ti' : (group.name ?? 'este estudiante')}`,
        };
      });
  });
  /** STO-001-S10: who the digital order is for, one per child (and "Para mí"). */
  protected readonly digitalGroups = computed(() => {
    const groups = new Map<string, string | null>();
    for (const line of this.cart.lines()) {
      if (line.variant?.product?.fulfillment !== 'DIGITAL') continue;
      groups.set(line.studentId ?? FOR_ME, line.student?.firstName ?? null);
    }
    return [...groups.entries()]
      .sort(([a, na], [b, nb]) => (a === FOR_ME ? 1 : b === FOR_ME ? -1 : (na ?? '').localeCompare(nb ?? '')))
      .map(([key, name]) => ({ key, title: forText(name) }));
  });
  /** Some child has no way to receive the order: quit those lines to go on. */
  protected readonly blocked = computed(() => this.deliveries().some((g) => !g.methods.length));

  protected pickDelivery(key: string, method: StoreDeliveryMethodValue) {
    this.picked.update((p) => ({ ...p, [key]: method }));
  }
  /** The method picked, or the first one offered. */
  protected readonly method = computed(() => {
    const offered = this.methods();
    const picked = this.chosen();
    return picked && offered.includes(picked) ? picked : (offered[0] ?? null);
  });

  protected readonly submitLabel = computed(() => {
    if (this.paying()) return 'Procesando…';
    const total = this.formatPrice(this.cart.subtotal());
    return this.method() === 'CARD' ? `Pagar ${total}` : `Confirmar pedido · ${total}`;
  });

  /** S09 BR .14: why the family account isn't offered, when the store has it and a child of the cart has no account. */
  protected readonly familyUnavailable = computed(() =>
    this.options.hasValue() ? (this.options.value().familyAccountUnavailable ?? null) : null,
  );

  protected methodLabel = (m: StorePaymentMethodValue) =>
    m === 'FAMILY_ACCOUNT' ? 'Cargar a mi cuenta familiar' : PAYMENT_METHOD_LABEL[m];
  protected methodHint = (m: StorePaymentMethodValue) => PAYMENT_METHOD_HINT[m];

  protected formatPrice(n: number): string {
    return this.formats.current().money(n, this.school.currencyCode());
  }

  protected lineSubtotal(line: CartLine): number {
    return Number(line.variant?.product?.price ?? 0) * (line.quantity ?? 0);
  }

  protected submit() {
    const schoolId = this.school.currentSchoolId();
    const paymentMethod = this.method();
    if (!schoolId || !paymentMethod || this.paying() || this.blocked()) return;
    this.paying.set(true);
    const deliveries = this.deliveries().map((g) => ({ studentId: g.studentId, method: g.method }));
    this.api.checkoutStore({ schoolId, paymentMethod, notes: this.note().trim(), deliveries }).subscribe({
      next: (res) => {
        const orderIds = ((res as { orders?: { id: string }[] })?.orders ?? []).map((o) => o.id);
        if (!orderIds.length) {
          this.paying.set(false);
          return;
        }
        this.cart.invalidate();
        if (paymentMethod !== 'CARD') return this.done(orderIds);
        // One payment for all the orders: all are paid or none.
        this.api.processStorePayment({ orderIds, simulateSuccess: !this.simulateFail }).subscribe({
          next: (paid) => {
            const failed = ((paid as { orders?: { paymentStatus?: string }[] })?.orders ?? []).some((o) => o.paymentStatus === 'FAILED');
            if (failed) this.unpaid(orderIds);
            else this.done(orderIds);
          },
          // The orders exist and stay unpaid: the buyer finishes from Mis pedidos.
          error: () => this.unpaid(orderIds),
        });
      },
      error: (e: { error?: { message?: string }; message: string }) => {
        this.paying.set(false);
        this.toast.showError(e?.error?.message ?? e.message);
      },
    });
  }

  private done(orderIds: string[]) {
    this.paying.set(false);
    void this.router.navigate(['../order-confirmation'], { relativeTo: this.route, queryParams: { ids: orderIds.join(',') } });
  }

  /** The card payment didn't go through: the orders are *Nuevo* and unpaid; their page says so and offers *Pagar*. */
  private unpaid(orderIds: string[]) {
    this.paying.set(false);
    if (orderIds.length === 1) {
      void this.router.navigate(['../orders', orderIds[0]], { relativeTo: this.route, queryParams: { pago: 'fallido' } });
    } else {
      void this.router.navigate(['../orders'], { relativeTo: this.route });
    }
  }
}
