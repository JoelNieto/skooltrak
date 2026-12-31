import { SchoolContext } from '#/shared';
import { Alert, Badge, Button, Card, CardBody, Chip, Icon, Toast, UiTable, UiTableError, Formats } from '#/ui';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { apiErrorMessage, ShownError, shownError } from '../../core/api-error-message';
import { AreaT, I18n } from '../../core/i18n/i18n';
import { loadErrorText } from '../../core/load-error-text';
import { storeEs } from '../i18n/store.es';
import { STORE_TEXTS } from '../i18n/store.texts';
import { BuyingFor } from '../buying-for.service';
import { CartService } from '../cart.service';
import { StoreApiService } from '../store-api.service';
import { eventText, isDigitalProduct, isEventEnded, lowStockNote } from '../store-format';
import { StoreProductPhoto } from '../store-product-photo';
import { Storefront } from '../storefront.service';

type Size = { id: string; label: string; stock: number };
type StoreKey = Parameters<AreaT<typeof storeEs>>[0];

@Component({
  selector: 'app-product-detail',
  imports: [Alert, Badge, Button, Card, CardBody, Chip, RouterLink, Icon, StoreProductPhoto, UiTable, UiTableError],
  template: `
    <a uiButton variant="ghost" size="sm" routerLink="../.." class="gap-1 mb-4">
      <ui-icon name="arrow-left" />
      {{ t('product.back') }}
    </a>
    @if (product.isLoading()) {
      <p>{{ t('loading') }}</p>
    } @else if (product.error() && !refused()) {
      <div uiCard class="max-w-2xl">
        <table uiTable>
          <tbody><tr uiTableError [columns]="1" [title]="loadError()" (retry)="product.reload()"></tr></tbody>
        </table>
      </div>
    } @else if (!found()) {
      <div uiAlert tone="danger">{{ t('product.notFound') }}</div>
    } @else {
      @let p = found()!;
      <div class="grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <figure
          class="mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-box border border-line bg-surface-2 lg:max-w-none"
        >
          <app-store-product-photo translated [src]="p.imageUrl" [alt]="p.name" iconClass="text-8xl" />
        </figure>
        <section uiCard [attr.aria-label]="t('product.buy')">
          <div uiCardBody class="gap-4 p-4 sm:p-6">
            <h1 class="text-2xl font-bold text-ink-strong sm:text-3xl">{{ p.name }}</h1>
            <p class="text-2xl font-semibold text-primary">{{ formatPrice(p.price) }}</p>
            @if (p.description) {
              <p class="text-ink whitespace-pre-wrap">{{ p.description }}</p>
            }
            @if (digital()) {
              <p class="flex flex-wrap items-center gap-2 text-sm text-ink" data-testid="product-event">
                <span uiBadge tone="info" size="sm" data-testid="badge-digital">{{ t('catalog.digital') }}</span>
                {{ eventLabel() }}
              </p>
            } @else if (sizes().length) {
              <div class="space-y-2">
                <p class="text-sm font-medium text-ink-strong" id="size-label">{{ t('product.size') }}</p>
                <div role="radiogroup" aria-labelledby="size-label" class="flex flex-wrap gap-2" data-testid="sizes">
                  @for (v of sizes(); track v.id) {
                    <button
                      uiChip
                      radio
                      [pressed]="selectedVariantId() === v.id"
                      [disabled]="v.stock <= 0"
                      [class.line-through]="v.stock <= 0"
                      [attr.data-testid]="'size-' + v.label"
                      (click)="select(v.id)"
                    >
                      {{ v.label }}
                    </button>
                  }
                </div>
              </div>
            }
            @if (lowNote(); as note) {
              <p class="text-sm font-medium text-warning" data-testid="stock-note">{{ note }}</p>
            }
            @if (eventEnded()) {
              <div class="flex flex-wrap gap-2">
                <button uiButton variant="primary" type="button" disabled data-testid="event-ended">
                  {{ t('catalog.eventEnded') }}
                </button>
              </div>
            } @else if (soldOut()) {
              <div class="flex flex-wrap gap-2">
                <button uiButton variant="primary" type="button" disabled>{{ t('catalog.soldOut') }}</button>
              </div>
            } @else if (canBuy()) {
              <div class="flex flex-wrap items-center gap-4">
                <div class="join" role="group" [attr.aria-label]="t('product.quantity')">
                  <button
                    uiButton
                    size="sm"
                    type="button"
                    class="join-item"
                    [attr.aria-label]="t('product.less')"
                    data-testid="qty-minus"
                    [disabled]="quantity() <= 1"
                    (click)="setQuantity(quantity() - 1)"
                  >
                    −
                  </button>
                  <span
                    class="join-item inline-flex h-8 min-w-10 items-center justify-center border-y border-line bg-surface-1 px-3 text-sm font-medium type-num"
                    aria-live="polite"
                    data-testid="qty"
                    >{{ quantity() }}</span
                  >
                  <button
                    uiButton
                    size="sm"
                    type="button"
                    class="join-item"
                    [attr.aria-label]="t('product.more')"
                    data-testid="qty-plus"
                    [disabled]="quantity() >= maxQuantity()"
                    (click)="setQuantity(quantity() + 1)"
                  >
                    +
                  </button>
                </div>
                <button
                  uiButton
                  variant="primary"
                  type="button"
                  data-testid="add-to-cart"
                  [disabled]="paused() || !selectedVariant() || adding()"
                  (click)="add(quantity())"
                >
                  {{ t('product.add') }}
                </button>
              </div>
            }
            @if (errorMessage(); as message) {
              <div uiAlert tone="danger" class="py-2 text-sm" data-testid="add-error">{{ message }}</div>
            }
          </div>
        </section>
      </div>
    }
  `,
})
export default class ProductDetail {
  protected readonly formats = inject(Formats);
  readonly id = input.required<string>();
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);
  private readonly cart = inject(CartService);
  private readonly toast = inject(Toast);
  private readonly storefront = inject(Storefront);
  private readonly buyingFor = inject(BuyingFor);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(STORE_TEXTS);
  protected readonly paused = this.storefront.paused;
  protected readonly canBuy = this.storefront.canBuy;

  protected selectedVariantId = signal<string | null>(null);
  protected readonly quantity = signal(1);
  protected readonly adding = signal(false);
  private readonly addError = signal<ShownError<StoreKey> | null>(null);
  protected readonly errorMessage = computed(() => {
    const error = this.addError();
    return error && shownError(error, this.i18n, this.t);
  });

  protected product = rxResource({
    params: () => ({ id: this.id() }),
    stream: ({ params }) => this.api.publicStoreProduct(params.id).pipe(map((p) => p ?? null)),
  });

  /** A failed resource has no value to read. */
  protected readonly found = computed(() => (this.product.hasValue() ? this.product.value() : null));
  protected readonly refused = computed(() => isRefusal(this.product.error()));
  protected readonly loadError = loadErrorText(
    () => this.product.error(),
    this.i18n.language,
    () => this.t('product.loadFailed'),
  );

  protected readonly sizes = computed<Size[]>(() =>
    (this.found()?.variants ?? []).map((v: { id: string; label: string; stock?: number | null }) => ({
      id: v.id,
      label: v.label,
      stock: v.stock ?? 0,
    })),
  );
  protected readonly selectedVariant = computed(
    () => this.sizes().find((v) => v.id === this.selectedVariantId()) ?? null,
  );
  /** Every size at 0 (the API's `soldOut`): the button reads *Agotado*. */
  protected readonly soldOut = computed(() => this.sizes().length === 0 || this.sizes().every((v) => v.stock <= 0));
  protected readonly maxQuantity = computed(() => this.selectedVariant()?.stock ?? 0);
  /** BR .18: *Quedan {n} en talla {t}.* only when the chosen size has 1 to 5 units. */
  protected readonly lowNote = computed(() => {
    const v = this.selectedVariant();
    return v ? lowStockNote(v.stock, v.label, this.digital(), this.i18n.language()) : null;
  });
  /** STO-001-S10: an event ticket: no size picker, the event's date, and *Evento finalizado* once it has passed. */
  protected readonly digital = computed(() => isDigitalProduct(this.found()));
  protected readonly eventEnded = computed(() => !!this.found() && isEventEnded(this.found()!));
  protected readonly eventLabel = computed(() => eventText(this.found()?.eventAt, this.formats.language()));

  constructor() {
    effect(() => {
      const variants = this.sizes();
      const current = this.selectedVariantId();
      if (!variants.length) {
        this.selectedVariantId.set(null);
        return;
      }
      if (!current || !variants.some((v) => v.id === current)) {
        // The first size with stock is chosen.
        this.selectedVariantId.set((variants.find((v) => v.stock > 0) ?? variants[0]).id);
      }
    });
    effect(() => {
      // A new size starts again from 1 and never keeps a quantity above its stock.
      this.selectedVariantId();
      this.quantity.set(1);
    });
  }

  protected select(id: string) {
    this.selectedVariantId.set(id);
    this.addError.set(null);
  }

  protected setQuantity(n: number) {
    this.quantity.set(Math.min(Math.max(1, n), Math.max(1, this.maxQuantity())));
  }

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.school.currencyCode());
  }

  protected add(qty: number) {
    const vid = this.selectedVariantId();
    if (!vid || this.adding()) return;
    this.addError.set(null);
    this.adding.set(true);
    // The API answers in this language; after a switch our own text is shown instead.
    const language = this.i18n.language();
    // STO-001-S08: for the child chosen in the header (null: "Para mí", for teachers and staff).
    this.api.addToStoreCart({ variantId: vid, quantity: qty, studentId: this.buyingFor.studentId() }).subscribe({
      next: () => {
        this.adding.set(false);
        this.toast.showSuccess(this.t('product.added'));
        this.cart.invalidate();
      },
      error: (e: unknown) => {
        this.adding.set(false);
        // The API's own message (BR .11: "Stock insuficiente para: Polo (10)").
        this.addError.set({ key: 'product.addFailed', apiText: apiErrorMessage(e, ''), language });
      },
    });
  }
}
