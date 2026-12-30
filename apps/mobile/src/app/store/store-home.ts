import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { eventText, formatMoney, reopenDay, StoreCatalogProduct, storePickupText } from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { switchMap, timer } from 'rxjs';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { ListSkeleton } from '../core/list-skeleton';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { StoreCart } from './store-cart';
import { BuyingForChips, CartLink } from './store-parts';
import { StorePhoto } from './store-photo';
import { nextEvent, productBadge } from './store-views';

/** Wait for a pause in typing before asking the API. */
export const STORE_SEARCH_DEBOUNCE_MS = 200;

/**
 * STO-001-S11, FR-STO-001.23: a school's store: what it is and how orders arrive, the next event,
 * categories, search and the products. While paused (FR .20) the catalog stays and offers
 * *Avisarme cuando abra*. STO-001-S12: who the guardian buys for (FR .16) and the cart with its count.
 */
@Component({
  selector: 'mob-store-home',
  imports: [Alert, Badge, Button, BuyingForChips, CartLink, Chip, EmptyState, Icon, ListSkeleton, RouterLink, StoreBar, StorePhoto, UiInput],
  template: `
    <div class="page" data-testid="store-home">
      <mob-store-bar [title]="title()">
        @if (schoolId()) {
          <a uiButton variant="secondary" size="sm" [routerLink]="['/store', slug(), 'orders']" data-testid="my-orders-link">
            <ui-icon name="receipt" />
            Mis pedidos
          </a>
          @if (canBuy()) {
            <mob-cart-link [slug]="slug()" />
          }
        }
      </mob-store-bar>

      @if (school.error()) {
        @if (unavailable()) {
          <div class="mx">
            <lib-empty-state
              data-testid="store-unavailable"
              icon="store"
              color="neutral"
              title="Esta tienda no está disponible."
              description="Si crees que es un error, consulta con el colegio."
            />
          </div>
        } @else {
          <div uiAlert tone="danger" class="mx">
            <ui-icon name="circle-alert" />
            <span>No se pudo cargar la tienda.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="school.reload()">Reintentar</button>
          </div>
        }
      } @else if (school.value(); as s) {
        <div class="mx about">
          <p data-testid="store-description">{{ s.store.description || 'Tienda escolar' }}</p>
          @if (pickup() || s.store.classroomDeliveryEnabled || s.store.cardEnabled) {
            <p class="how" data-testid="store-how">
              @if (pickup(); as line) {
                <span data-testid="store-pickup">{{ line }}</span>
              }
              @if (s.store.classroomDeliveryEnabled) {
                <span data-testid="store-classroom">En su salón</span>
              }
              @if (s.store.cardEnabled) {
                <span data-testid="store-card">Pago con tarjeta</span>
              }
            </p>
          }
        </div>

        @if (s.store.status === 'PAUSED') {
          <div uiAlert tone="warning" class="mx paused" data-testid="store-paused">
            <ui-icon name="hourglass" />
            <div>
              <p class="strong">{{ s.store.reopensAt ? 'En pausa hasta el ' + day(s.store.reopensAt) : 'En pausa' }}</p>
              @if (s.store.pauseMessage) {
                <p>{{ s.store.pauseMessage }}</p>
              }
              @if (s.store.reopenSubscribed) {
                <p class="strong" data-testid="reopen-subscribed">Te avisaremos cuando abra</p>
                <button
                  uiButton
                  variant="ghost"
                  size="sm"
                  type="button"
                  data-testid="reopen-cancel"
                  [disabled]="subscribing() || connectivity.offline()"
                  (click)="setNotice(s.id, false)"
                >
                  Cancelar aviso
                </button>
              } @else {
                <button
                  uiButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  data-testid="reopen-subscribe"
                  [disabled]="subscribing() || connectivity.offline()"
                  (click)="setNotice(s.id, true)"
                >
                  <ui-icon name="bell" />
                  Avisarme cuando abra
                </button>
              }
              @if (connectivity.offline()) {
                <p class="sub" data-testid="offline-note">{{ offlineAction }}</p>
              }
              @if (noticeError()) {
                <p role="alert">{{ noticeError() }}</p>
              }
            </div>
          </div>
        }

        @if (canBuy()) {
          <mob-buying-for class="mx empty:hidden" />
        }

        @if (banner(); as event) {
          <a class="mx banner" [routerLink]="['/store', slug(), 'products', event.id]" data-testid="event-banner">
            <ui-icon name="calendar-days" />
            <span class="banner-text">
              <span class="strong">{{ event.name }}</span>
              <span class="sub">{{ eventLabel(event.eventAt) }}</span>
            </span>
            <ui-icon name="chevron-right" />
          </a>
        }

        <div class="mx">
          <input
            uiInput
            type="search"
            class="w-full"
            placeholder="Buscar productos..."
            aria-label="Buscar productos"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </div>
        @if (categoryOptions().length) {
          <div role="group" aria-label="Categorías" class="chips">
            <button uiChip type="button" [pressed]="!categoryId()" (click)="categoryId.set(null)">Todos</button>
            @for (c of categoryOptions(); track c.id) {
              <button uiChip type="button" [pressed]="categoryId() === c.id" (click)="categoryId.set(c.id)">{{ c.name }}</button>
            }
          </div>
        }

        @if (shown().error()) {
          <div uiAlert tone="danger" class="mx">
            <ui-icon name="circle-alert" />
            <span>No se pudieron cargar los productos.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="shown().reload()">Reintentar</button>
          </div>
        } @else if (list(); as view) {
          @if (view.products.length) {
            <ul class="mx grid-2" aria-label="Productos">
              @for (p of view.products; track p.id) {
                <li>
                  <a class="card" [routerLink]="['/store', slug(), 'products', p.id]" data-testid="product-card">
                    <span class="photo"><mob-store-photo [src]="p.imageUrl" [alt]="p.name" /></span>
                    <span class="card-body">
                      <span class="name">{{ p.name }}</span>
                      <span class="price type-num">{{ price(p.price) }}</span>
                      @if (p.fulfillment === 'DIGITAL') {
                        <span class="sub">{{ eventLabel(p.eventAt) }}</span>
                      } @else if (p.sizeRange) {
                        <span class="sub">Tallas {{ p.sizeRange }}</span>
                      }
                      @if (badge(p); as b) {
                        <span uiBadge size="sm" [tone]="b.tone" [attr.data-testid]="'badge-' + b.id">{{ b.label }}</span>
                      }
                    </span>
                  </a>
                </li>
              }
            </ul>
          } @else if (view.filtered) {
            <p class="mx sub">No hay productos que coincidan.</p>
          } @else {
            <div class="mx">
              <lib-empty-state data-testid="catalog-empty" icon="store" color="neutral" title="Aún no hay productos en esta tienda." />
            </div>
          }
        } @else {
          <mob-list-skeleton class="mx" label="Cargando productos" />
        }
      } @else {
        <mob-list-skeleton class="mx" label="Cargando tienda" />
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 0.5rem 0 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    p,
    ul {
      margin: 0;
    }
    .about,
    .sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .how {
      display: flex;
      flex-wrap: wrap;
      gap: 0 1rem;
    }
    .strong {
      font-weight: 600;
    }
    .paused {
      justify-items: start;
    }
    .banner {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.5rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
      color: inherit;
      text-decoration: none;
    }
    .banner-text {
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    .chips {
      display: flex;
      gap: 0.375rem;
      overflow-x: auto;
      padding: 0.25rem 1rem;
    }
    .chips .ui-chip {
      flex: none;
      white-space: nowrap;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
      padding: 0;
      list-style: none;
    }
    .card {
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
      color: inherit;
      text-decoration: none;
    }
    .photo {
      display: block;
      aspect-ratio: 4 / 3;
    }
    .card-body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.25rem;
      padding: 0.625rem 0.75rem 0.75rem;
    }
    .name {
      font-size: 0.9375rem;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .price {
      font-weight: 700;
      color: var(--ui-action);
    }
  `,
})
export class StoreHome {
  /** Route parameter (`store/:slug`). */
  readonly slug = input.required<string>();

  readonly #api = inject(StoreApi);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  protected readonly search = signal('');
  protected readonly categoryId = signal<string | null>(null);
  protected readonly subscribing = signal(false);
  protected readonly noticeError = signal<string | null>(null);

  protected readonly school = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.#api.school(params),
  });
  readonly #school = computed(() => (this.school.error() ? undefined : this.school.value()));
  protected readonly schoolId = computed(() => this.#school()?.id);
  protected readonly canBuy = computed(() => !!this.#school()?.canBuy);
  protected readonly unavailable = computed(() => {
    const error = this.school.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });
  protected readonly title = computed(() => {
    const s = this.#school();
    return s ? (s.store.name ?? s.name) : 'Tienda';
  });
  protected readonly pickup = computed(() => storePickupText(this.#school()?.store));

  protected readonly categories = rxResource({
    params: () => this.schoolId(),
    stream: ({ params }) => this.#api.categories(params),
  });
  /** Without them the catalog still shows: no chips. */
  protected readonly categoryOptions = computed(() => (this.categories.error() ? [] : (this.categories.value() ?? [])));

  /** The whole catalog, which the banner reads whatever is searched. */
  protected readonly all = rxResource({
    params: () => this.schoolId(),
    stream: ({ params }) => this.#api.products(params),
  });
  protected readonly filtering = computed(() => !!this.search().trim() || !!this.categoryId());
  protected readonly filtered = rxResource({
    params: () => {
      const schoolId = this.schoolId();
      return schoolId && this.filtering()
        ? { schoolId, search: this.search().trim(), categoryId: this.categoryId() }
        : undefined;
    },
    // A new query unsubscribes from the pending timer or request, so a stale answer never lands.
    stream: ({ params }) =>
      timer(params.search ? STORE_SEARCH_DEBOUNCE_MS : 0).pipe(
        switchMap(() => this.#api.products(params.schoolId, params.search, params.categoryId)),
      ),
  });
  protected readonly shown = computed(() => (this.filtering() ? this.filtered : this.all));
  /**
   * The products on screen: the last ones loaded stay while the next are on their way, so only the
   * first load shows the skeleton. `filtered` says which empty message they would need.
   */
  protected readonly list = linkedSignal<
    { products: StoreCatalogProduct[]; filtered: boolean } | undefined,
    { products: StoreCatalogProduct[]; filtered: boolean } | undefined
  >({
    source: () => {
      const resource = this.shown();
      const products = resource.error() ? undefined : resource.value();
      return products && { products, filtered: this.filtering() };
    },
    computation: (current, previous) => current ?? previous?.value,
  });
  protected readonly banner = computed(() => (this.all.error() ? null : nextEvent(this.all.value() ?? [])));

  protected readonly badge = productBadge;
  protected readonly eventLabel = (at: string | null) => eventText(at);
  protected readonly day = reopenDay;

  constructor() {
    const cart = inject(StoreCart);
    refreshable(this.school, this.categories, this.all, this.filtered, cart.cart, cart.options);
    effect(() => {
      const schoolId = this.schoolId();
      if (schoolId && this.canBuy()) untracked(() => cart.open(schoolId));
    });
  }

  protected price(amount: unknown): string {
    return formatMoney(amount, this.#school()?.currencyCode);
  }

  /** FR .20: *Avisarme cuando abra* and *Cancelar aviso*, as on the web. */
  protected setNotice(schoolId: string, subscribe: boolean): void {
    this.subscribing.set(true);
    this.noticeError.set(null);
    this.#api.setReopenNotice(schoolId, subscribe).subscribe({
      next: ({ subscribed }) => {
        this.subscribing.set(false);
        this.school.update((s) => (s ? { ...s, store: { ...s.store, reopenSubscribed: subscribed } } : s));
      },
      error: (e: HttpErrorResponse) => {
        this.subscribing.set(false);
        this.noticeError.set(e.error?.message ?? 'No pudimos guardar tu aviso.');
      },
    });
  }
}
