import { SchoolContext } from '#/shared';
import { Alert, Button, Card, CardBody, Toast, UiChoice, UiField, UiInput, UiRadio, UiTable, UiTableError, UiToggle, Formats } from '#/ui';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { map, of } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { lastLoaded } from '../../communication/last-loaded';
import { onLanguageChange } from '../../communication/on-language-change';
import { apiErrorMessage } from '../../core/api-error-message';
import { I18n, Language } from '../../core/i18n/i18n';
import { loadErrorText } from '../../core/load-error-text';
import { STORE_TEXTS } from '../i18n/store.texts';
import { CartLine, CartService } from '../cart.service';
import { StoreApiService, StoreCheckoutOptionsView } from '../store-api.service';
import {
  deliveryGroups,
  digitalGroups,
  noMethodsText,
  STORE_NOTE_MAX,
  paymentMethodHint,
  paymentMethodLabel,
  StoreDeliveryMethodValue,
  StorePaymentMethodValue,
} from '../store-format';
import { Storefront } from '../storefront.service';

/**
 * STO-001-S16 FR .18: the order summary, the pickup place, an optional note, the payment method and one button.
 * Card is the store's mock payment (BR .19); pay at pickup only confirms the order.
 */
@Component({
  selector: 'app-checkout',
  imports: [Alert, Card, CardBody, UiChoice, UiField, UiInput, UiRadio, UiTable, UiTableError, UiToggle, Button, FormsModule],
  template: `
    <h2 class="text-xl font-semibold mb-4">{{ t('checkout.title') }}</h2>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">{{ t('cart.chooseSchool') }}</div>
    } @else if (!loaded() && refused()) {
      <p class="text-ink-muted mb-4" role="alert">{{ cartErrorText() }}</p>
    } @else if (!loaded() && !cartError()) {
      <p class="text-ink-muted">{{ t('loading') }}</p>
    } @else {
      @if (cartError()) {
        <div uiCard class="mb-4">
          <table uiTable>
            <tbody><tr uiTableError [columns]="1" [title]="cartErrorText()" (retry)="reloadCart()"></tr></tbody>
          </table>
        </div>
      }
      @if (loaded() && !lines().length) {
      <p class="mb-4">{{ t('checkout.emptyCart') }}</p>
      } @else if (lines().length) {
      <div class="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section uiCard>
          <div uiCardBody class="gap-3">
            <h3 class="font-semibold">{{ t('checkout.summary') }}</h3>
            <ul class="space-y-1 text-sm" data-testid="checkout-lines">
              @for (line of lines(); track line.id) {
                <li class="flex justify-between gap-2">
                  <span>
                    {{ line.variant?.product?.name }}
                    @if (line.variant?.label) {
                      <span class="text-ink-muted"> {{ t('checkout.size', { size: line.variant!.label! }) }}</span>
                    }
                    × {{ line.quantity }}
                  </span>
                  <span class="type-num">{{ formatPrice(lineSubtotal(line)) }}</span>
                </li>
              }
            </ul>
            <p class="flex justify-between border-t border-line pt-2 text-lg font-semibold">
              <span>{{ t('cart.total') }}</span>
              <span class="type-num" data-testid="checkout-total">{{ formatPrice(subtotal()) }}</span>
            </p>
          </div>
        </section>
        <section uiCard>
          <div uiCardBody class="gap-4">
            @for (g of deliveries(); track g.key) {
              <fieldset class="space-y-2" [attr.aria-label]="t('checkout.delivery', { who: g.title })" data-testid="checkout-delivery">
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
                <p class="font-semibold">{{ t('checkout.digital', { who: g.title }) }}</p>
                <p class="text-ink-muted">{{ t('checkout.digitalNote') }}</p>
              </div>
            }
            <ui-field [label]="t('checkout.note')" [optional]="true" [hint]="note().length + ' / ' + noteMax">
              <textarea
                uiInput
                rows="3"
                [attr.maxlength]="noteMax"
                data-testid="checkout-note"
                [value]="note()"
                (input)="note.set($any($event.target).value)"
              ></textarea>
            </ui-field>
            <fieldset class="space-y-2" [attr.aria-label]="t('checkout.method')">
              <legend class="text-sm font-semibold mb-2">{{ t('checkout.howPay') }}</legend>
              @if (!offer() && !options.error()) {
                <p class="text-sm text-ink-muted">{{ t('loading') }}</p>
              } @else if (!offer() && optionsRefused()) {
                <div uiAlert tone="danger">{{ optionsErrorText() }}</div>
              } @else if (!offer()) {
                <table uiTable>
                  <tbody><tr uiTableError [columns]="1" [title]="optionsErrorText()" (retry)="options.reload()"></tr></tbody>
                </table>
              } @else if (!methods().length) {
                <div uiAlert tone="warning" data-testid="checkout-no-methods">
                  {{ noMethods() }}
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
              [disabled]="paying() || !method() || blocked() || !offer()"
              (click)="submit()"
            >
              {{ submitLabel() }}
            </button>
            @if (method() === 'CARD') {
              <ui-choice [label]="t('checkout.simulateFail')">
                <input uiToggle size="sm" type="checkbox" data-testid="simulate-fail" [(ngModel)]="simulateFail" />
              </ui-choice>
            }
          </div>
        </section>
      </div>
      }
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
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(STORE_TEXTS);

  constructor() {
    // STO-001-S07 FR .20: no checkout while the store is paused; the cart explains why.
    effect(() => {
      if (this.storefront.paused()) void this.router.navigate(['../cart'], { relativeTo: this.route, replaceUrl: true });
    });
    // LOC-001-S14: the API writes why the family account isn't offered in the reader's language. Only a read.
    onLanguageChange(this.options);
  }

  /** The cart, kept on screen while it is asked for again and if that fails. */
  protected readonly loaded = lastLoaded(() => this.school.currentSchoolId() ?? '', this.cart.cart);
  protected readonly lines = computed(() => this.loaded() ?? []);
  protected readonly cartError = computed(() => this.cart.cart.error());
  protected readonly refused = computed(() => isRefusal(this.cartError()));
  protected readonly cartErrorText = loadErrorText(
    () => this.cartError(),
    this.i18n.language,
    () => this.t('cart.loadFailed'),
  );
  protected readonly subtotal = computed(() => this.lines().reduce((sum, line) => sum + this.lineSubtotal(line), 0));

  protected reloadCart() {
    this.cart.cart.reload();
  }

  protected readonly noteMax = STORE_NOTE_MAX;
  protected readonly note = signal('');
  protected simulateFail = false;
  protected readonly paying = signal(false);
  protected readonly chosen = signal<StorePaymentMethodValue | null>(null);

  /** BR .14: what the store offers this caller; the API decides. */
  protected readonly options = rxResource<StoreCheckoutOptionsView & { language?: Language }, { schoolId: string | null }>({
    params: () => ({ schoolId: this.school.currentSchoolId() }),
    stream: ({ params }) => {
      const language = untracked(this.i18n.language);
      return params.schoolId
        ? this.api.storeCheckoutOptions(params.schoolId).pipe(map((options) => ({ ...options, language })))
        : of({
            methods: [],
            hasDigital: false,
            children: [],
            familyAccountUnavailable: null,
            canBuyForMe: false,
            selfDeliveryMethods: [],
            pickupLocation: null,
            pickupHours: null,
          } as StoreCheckoutOptionsView);
    },
  });
  /** What the store offers, kept while it is asked again, so no choice moves. */
  protected readonly offer = lastLoaded(() => this.school.currentSchoolId() ?? '', this.options);
  protected readonly optionsRefused = computed(() => isRefusal(this.options.error()));
  protected readonly optionsErrorText = loadErrorText(
    () => this.options.error(),
    this.i18n.language,
    () => this.t('checkout.optionsFailed'),
  );
  protected readonly methods = computed(() => this.offer()?.methods ?? []);
  /** STO-001-S10: the cart has a ticket, so pay at pickup isn't offered. */
  protected readonly hasDigital = computed(() => this.lines().some((l) => l.variant?.product?.fulfillment === 'DIGITAL'));

  /** The delivery picked for each child ("me" for "Para mí"); the default is classroom when offered, else pickup. */
  protected readonly picked = signal<Record<string, StoreDeliveryMethodValue>>({});

  /**
   * STO-001-S08 FR .17 / BR .13: one delivery choice per child in the cart (and "Para mí"), among the methods the
   * store offers that child. No method at all blocks the checkout until those lines are removed.
   */
  protected readonly deliveries = computed(() => {
    const offer = this.offer();
    return offer ? deliveryGroups(this.lines(), offer, this.picked(), this.i18n.language()) : [];
  });
  /** STO-001-S10: who the digital order is for, one per child (and "Para mí"). */
  protected readonly digitalGroups = computed(() => digitalGroups(this.lines(), this.i18n.language()));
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
    if (this.paying()) return this.t('checkout.processing');
    const total = this.formatPrice(this.subtotal());
    return this.t(this.method() === 'CARD' ? 'checkout.pay' : 'checkout.confirm', { total });
  });

  /** S09 BR .14: why the family account isn't offered, when the store has it and a child of the cart has no account. */
  protected readonly familyUnavailable = computed(() => {
    const offer = this.offer();
    if (!offer?.familyAccountUnavailable) return null;
    // The API's reason is in the language it was asked in; until it answers in the new one, our own.
    return offer.language === this.i18n.language() ? offer.familyAccountUnavailable : this.t('checkout.familyAccountUnavailable');
  });

  protected noMethods = () => noMethodsText(this.hasDigital(), this.i18n.language());
  protected methodLabel = (m: StorePaymentMethodValue) =>
    m === 'FAMILY_ACCOUNT' ? this.t('checkout.familyAccount') : paymentMethodLabel(m, this.i18n.language());
  protected methodHint = (m: StorePaymentMethodValue) => paymentMethodHint(m, this.i18n.language());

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
      error: (e: unknown) => {
        this.paying.set(false);
        this.toast.showError(apiErrorMessage(e, this.t('checkout.failed')));
      },
    });
  }

  private done(orderIds: string[]) {
    void this.router.navigate(['../order-confirmation'], { relativeTo: this.route, queryParams: { ids: orderIds.join(',') } });
  }

  /** The card payment didn't go through: the orders are *Nuevo* and unpaid; their page says so and offers *Pagar*. */
  private unpaid(orderIds: string[]) {
    if (orderIds.length === 1) {
      void this.router.navigate(['../orders', orderIds[0]], { relativeTo: this.route, queryParams: { pago: 'fallido' } });
    } else {
      void this.router.navigate(['../orders'], { relativeTo: this.route });
    }
  }
}
