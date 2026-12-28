import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { eventText, formatMoney, isDigitalProduct, isEventEnded, lowStockNote, ORG_PARAM } from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { openExternal, webAppLink } from '../core/external-link';
import { MySchools } from '../core/my-schools';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { StorePhoto } from './store-photo';

/**
 * STO-001-S11, FR-STO-001.23 / .15: one product, full screen (no tabs): photo, price, description and
 * sizes, or an event ticket's date. Buying happens on the web until S12 (*Comprar en la web*).
 */
@Component({
  selector: 'mob-store-product',
  imports: [Alert, Badge, Button, Chip, EmptyState, Icon, Skeleton, StoreBar, StorePhoto],
  template: `
    <div class="page" data-testid="store-product">
      <mob-store-bar title="Producto" [fallback]="'/store/' + slug()" />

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
          <div class="bottom">
            @if (connectivity.offline()) {
              <p class="offline" data-testid="offline-note">{{ offlineAction }}</p>
            }
            <button
              uiButton
              variant="primary"
              size="lg"
              type="button"
              class="w-full"
              data-testid="buy-web"
              [disabled]="connectivity.offline()"
              (click)="buyOnWeb()"
            >
              <ui-icon name="external-link" />
              Comprar en la web
            </button>
          </div>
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
      padding: 0.5rem 0 7rem;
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
    .bottom {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 9;
      padding: 0.75rem 1rem calc(env(safe-area-inset-bottom) + 0.75rem);
      border-top: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .offline {
      margin-bottom: 0.5rem;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
      text-align: center;
    }
  `,
})
export class StoreProductPage {
  /** Route parameters (`store/:slug/products/:productId`). */
  readonly slug = input.required<string>();
  readonly productId = input.required<string>();

  readonly #api = inject(StoreApi);
  readonly #schools = inject(MySchools);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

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
    refreshable(this.school, this.product);
  }

  protected retry(): void {
    this.school.reload();
    this.product.reload();
  }

  protected buyOnWeb(): void {
    const organizationId = this.#schools.active()?.organizationId;
    const query = organizationId ? `?${new URLSearchParams({ [ORG_PARAM]: organizationId })}` : '';
    void openExternal(webAppLink(`/store/${encodeURIComponent(this.slug())}/product/${encodeURIComponent(this.productId())}${query}`));
  }
}

function refused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
}
