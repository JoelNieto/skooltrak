import { SchoolContext } from '#/shared';
import { Alert, Button, Card, CardBody, Toast, UiChoice, UiField, UiInput, UiRadio, UiToggle } from '#/ui';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { CartService } from '../cart.service';
import { StoreApiService } from '../store-api.service';
import { formatMoney, PAYMENT_METHOD_HINT, PAYMENT_METHOD_LABEL, StorePaymentMethodValue } from '../store-format';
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
                    {{ line.product?.name }}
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
            @if (pickupText(); as place) {
              <p class="text-sm text-ink-muted" data-testid="checkout-pickup">Retiro en {{ place }}</p>
            }
          </div>
        </section>
        <section uiCard>
          <div uiCardBody class="gap-4">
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
                  No hay un método de pago disponible para ti en esta tienda.
                </div>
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
              [disabled]="paying() || !method()"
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
  protected readonly options = rxResource({
    params: () => ({ schoolId: this.school.currentSchoolId() }),
    stream: ({ params }) =>
      params.schoolId ? this.api.storeCheckoutOptions(params.schoolId) : of({ methods: [] as StorePaymentMethodValue[] }),
  });
  protected readonly methods = computed(() => (this.options.hasValue() ? (this.options.value().methods ?? []) : []));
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

  /** "Biblioteca (7:30 a 9:00)", only while the store has pickup on. */
  protected readonly pickupText = computed(() => {
    const info = this.storefront.info();
    if (!info?.pickupEnabled) return null;
    const place = info.pickupLocation?.trim() || 'la tienda';
    const hours = info.pickupHours?.trim();
    return hours ? `${place} (${hours})` : place;
  });

  protected methodLabel = (m: StorePaymentMethodValue) => PAYMENT_METHOD_LABEL[m];
  protected methodHint = (m: StorePaymentMethodValue) => PAYMENT_METHOD_HINT[m];

  protected formatPrice(n: number): string {
    return formatMoney(n, this.school.currencyCode());
  }

  protected lineSubtotal(line: { quantity?: number | null; product?: { price?: unknown } | null }): number {
    return Number(line.product?.price ?? 0) * (line.quantity ?? 0);
  }

  protected submit() {
    const schoolId = this.school.currentSchoolId();
    const paymentMethod = this.method();
    if (!schoolId || !paymentMethod || this.paying()) return;
    this.paying.set(true);
    this.api.checkoutStore({ schoolId, paymentMethod, notes: this.note().trim() }).subscribe({
      next: (order) => {
        const orderId = (order as { id?: string })?.id;
        if (!orderId) {
          this.paying.set(false);
          return;
        }
        this.cart.invalidate();
        if (paymentMethod !== 'CARD') return this.done(orderId);
        this.api.processStorePayment({ orderId, simulateSuccess: !this.simulateFail }).subscribe({
          next: (paid) => {
            if ((paid as { paymentStatus?: string })?.paymentStatus === 'FAILED') this.unpaid(orderId);
            else this.done(orderId);
          },
          // The order exists and stays unpaid: the buyer finishes from its page.
          error: () => this.unpaid(orderId),
        });
      },
      error: (e: Error) => {
        this.paying.set(false);
        this.toast.showError(e.message);
      },
    });
  }

  private done(orderId: string) {
    this.paying.set(false);
    void this.router.navigate(['../order-confirmation', orderId], { relativeTo: this.route });
  }

  /** The card payment didn't go through: the order is *Nuevo* and unpaid; its page says so and offers *Pagar*. */
  private unpaid(orderId: string) {
    this.paying.set(false);
    void this.router.navigate(['../orders', orderId], { relativeTo: this.route, queryParams: { pago: 'fallido' } });
  }
}
