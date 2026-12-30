import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { eventText, formatMoney, isDigitalProduct, isEventEnded, lowStockNote } from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Connectivity } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { refreshable } from '../core/screen-refresh';
import { BuyingFor } from './buying-for';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { StoreCart } from './store-cart';
import { storeErrorText } from './store-errors';
import { BuyingForChips, CartLink, Quantity, StoreActions } from './store-parts';
import { StorePhoto } from './store-photo';

/**
 * STO-001-S11, FR-STO-001.23 / .15: one product, full screen (no tabs): photo, price, description and
 * sizes, or an event ticket's date. STO-001-S12: who it is for (FR .16), how many, and *Agregar al carrito*.
 */
@Component({
  selector: 'mob-store-product',
  imports: [
    Alert,
    Badge,
    Button,
    BuyingForChips,
    CartLink,
    Chip,
    EmptyState,
    Icon,
    Quantity,
    RouterLink,
    Skeleton,
    StoreActions,
    StoreBar,
    StorePhoto,
  ],
  template: `
    <div class="page" data-testid="store-product">
      <mob-store-bar title="Producto" [fallback]="'/store/' + slug()">
        @if (school.hasValue() && school.value().canBuy) {
          <mob-cart-link [slug]="slug()" />
        }
      </mob-store-bar>

      @if (failed()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudo cargar el producto.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="retry()">Reintentar</button>
        </div>
      } @else if (unavailable()) {
        <div class="mx">
          <lib-empty-state data-testid="product-unavailable" icon="store" color="neutral" title="Este producto no está disponible." />
        </div>
      } @else if (view(); as p) {
        <div class="photo"><mob-store-photo [src]="p.imageUrl" [alt]="p.name" /></div>
        <div class="mx body">
          <h2 class="name">{{ p.name }}</h2>
          <p class="price type-num">{{ price() }}</p>
          @if (p.description) {
            <p class="text">{{ p.description }}</p>
          }
          @if (digital()) {
            <p class="event" data-testid="product-event">
              <span uiBadge tone="info" size="sm">Entrada digital</span>
              @if (ended()) {
                <span uiBadge tone="neutral" size="sm" data-testid="badge-event-ended">Evento finalizado</span>
              } @else {
                <span>{{ eventLabel() }}</span>
              }
            </p>
          } @else if (p.variants.length) {
            <p class="label" id="size-label">Talla</p>
            <div role="radiogroup" aria-labelledby="size-label" class="sizes" data-testid="sizes">
              @for (v of p.variants; track v.id) {
                <button
                  uiChip
                  radio
                  type="button"
                  class="size"
                  [pressed]="variantId() === v.id"
                  [disabled]="v.stock <= 0"
                  [class.line-through]="v.stock <= 0"
                  [attr.data-testid]="'size-' + v.label"
                  (click)="variantId.set(v.id)"
                >
                  {{ v.label }}
                </button>
              }
            </div>
          }
          @if (note(); as line) {
            <p class="low" data-testid="stock-note">{{ line }}</p>
          }
          @if (p.soldOut && !ended()) {
            <p><span uiBadge tone="neutral" data-testid="badge-soldout">Agotado</span></p>
          }
        </div>

        @if (canBuy()) {
          <mob-buying-for class="mx empty:hidden" />
          @if (buying.nobody()) {
            <p class="mx sub" data-testid="no-children">No tienes hijos con matrícula activa en este colegio.</p>
          } @else {
            <mob-store-actions>
              @if (cart.options.error() && !connectivity.offline()) {
                <div uiAlert tone="danger">
                  <ui-icon name="circle-alert" />
                  <span>No se pudo cargar para quién puedes comprar.</span>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="cart.reload()">Reintentar</button>
                </div>
              }
              @if (result(); as r) {
                @if (r.error) {
                  <div uiAlert tone="danger" role="alert" data-testid="add-error"><ui-icon name="circle-alert" />{{ r.error }}</div>
                } @else {
                  <p class="added" role="status" data-testid="added">
                    <span>Añadido al carrito</span>
                    <a uiButton variant="ghost" size="sm" [routerLink]="['/store', slug(), 'cart']" data-testid="view-cart">Ver carrito</a>
                  </p>
                }
              }
              <div class="buy">
                <mob-quantity [value]="quantity()" [max]="stock()" [disabled]="cart.writing()" (changed)="quantity.set($event)" />
                <button
                  uiButton
                  variant="primary"
                  size="lg"
                  type="button"
                  class="flex-1"
                  data-testid="add-to-cart"
                  [loading]="cart.writing()"
                  [disabled]="connectivity.offline() || cart.writing() || !buying.studentId()"
                  (click)="add()"
                >
                  Agregar al carrito
                </button>
              </div>
            </mob-store-actions>
          }
        }
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando producto">
          <div uiSkeleton class="block h-64 w-full"></div>
          <div uiSkeleton class="block h-24 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      /* The whole screen, so the bar rests at the bottom under a short page. */
      min-height: calc(100dvh - env(safe-area-inset-top));
      padding-top: 0.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    p {
      margin: 0;
    }
    .photo {
      aspect-ratio: 1;
      max-height: 50dvh;
      width: 100%;
      overflow: hidden;
    }
    .body,
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
    .name {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.375rem;
      overflow-wrap: anywhere;
    }
    .price {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--ui-action);
    }
    .text {
      white-space: pre-wrap;
    }
    .event,
    .sizes {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .label {
      font-size: 0.875rem;
      font-weight: 600;
    }
    .size {
      min-width: 2.75rem;
      justify-content: center;
    }
    .low {
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--color-warning);
    }
    .sub {
      font-size: 0.875rem;
      color: var(--ui-ink-muted);
    }
    .buy,
    .added {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .added {
      justify-content: space-between;
      font-weight: 600;
    }
  `,
})
export class StoreProductPage {
  /** Route parameters (`store/:slug/products/:productId`). */
  readonly slug = input.required<string>();
  readonly productId = input.required<string>();

  readonly #api = inject(StoreApi);
  readonly #haptics = inject(Haptics);
  protected readonly connectivity = inject(Connectivity);
  protected readonly cart = inject(StoreCart);
  protected readonly buying = inject(BuyingFor);

  /** The store gives the currency and whether it is paused. */
  protected readonly school = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.#api.school(params),
  });
  protected readonly product = rxResource({
    params: () => this.productId(),
    stream: ({ params }) => this.#api.product(params),
  });

  readonly #errors = computed(() => [this.school.error(), this.product.error()].filter((e) => !!e));
  /** Off or another organization's store (404, 403), or a product a buyer can't see (null). */
  protected readonly unavailable = computed(() => {
    if (this.#errors().some((e) => refused(e))) return true;
    if (this.#errors().length) return false;
    const product = this.product.value();
    const school = this.school.value();
    return product === null || (!!product && !!school && product.schoolId !== school.id);
  });
  protected readonly failed = computed(() => this.#errors().length > 0 && !this.unavailable());

  /** The product once both reads are in. */
  protected readonly view = computed(() =>
    this.#errors().length || !this.school.value() ? null : (this.product.value() ?? null),
  );

  /** The first size with stock is chosen. */
  protected readonly variantId = linkedSignal<string | null>(() => {
    const variants = this.view()?.variants ?? [];
    return (variants.find((v) => v.stock > 0) ?? variants[0])?.id ?? null;
  });
  protected readonly stock = computed(() => this.view()?.variants.find((v) => v.id === this.variantId())?.stock ?? 0);
  /** Back to 1 with another size. */
  protected readonly quantity = linkedSignal<string | null, number>({ source: this.variantId, computation: () => 1 });
  /** How the last *Agregar* went; another size or child clears it. */
  protected readonly result = linkedSignal<string, { error: string | null } | null>({
    source: () => `${this.variantId()}|${this.buying.studentId()}`,
    computation: () => null,
  });
  protected readonly digital = computed(() => isDigitalProduct(this.view()));
  protected readonly ended = computed(() => {
    const p = this.view();
    return !!p && isEventEnded(p);
  });
  protected readonly eventLabel = computed(() => eventText(this.view()?.eventAt));
  protected readonly price = computed(() => formatMoney(this.view()?.price, this.school.value()?.currencyCode));
  protected readonly note = computed(() => {
    const v = this.view()?.variants.find((x) => x.id === this.variantId());
    return v && !this.ended() ? lowStockNote(v.stock, v.label, this.digital()) : null;
  });
  protected readonly canBuy = computed(() => {
    const p = this.view();
    const school = this.school.value();
    return !!p && !!school && !p.soldOut && !this.ended() && school.store.status !== 'PAUSED' && school.canBuy;
  });

  constructor() {
    refreshable(this.school, this.product, this.cart.cart, this.cart.options);
    effect(() => {
      const school = this.school.hasValue() ? this.school.value() : null;
      if (school?.canBuy) untracked(() => this.cart.open(school.id));
    });
  }

  protected retry(): void {
    this.school.reload();
    this.product.reload();
  }

  /** FR .16: for the chosen child. The page stays; the API's refusal (stock, event passed) shows in its words. */
  protected async add(): Promise<void> {
    const variantId = this.variantId();
    const studentId = this.buying.studentId();
    if (!variantId || !studentId || this.cart.writing()) return;
    this.result.set(null);
    try {
      await this.cart.add(variantId, this.quantity(), studentId);
      this.quantity.set(1);
      this.result.set({ error: null });
      this.#haptics.success();
    } catch (error) {
      this.result.set({ error: storeErrorText(error, 'No se pudo agregar al carrito. Intenta de nuevo.') });
      this.#haptics.error();
    }
  }
}

function refused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
}
