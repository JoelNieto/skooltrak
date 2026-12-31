import { SchoolContext } from '#/shared';
import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map, of } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { I18n } from '../../core/i18n/i18n';
import { loadErrorText } from '../../core/load-error-text';
import { STORE_TEXTS } from '../i18n/store.texts';
import { StoreApiService } from '../store-api.service';
import { eventText } from '../store-format';
import { StoreProductPhoto } from '../store-product-photo';
import { Alert, Badge, Button, Card, CardBody, CardTitle, EmptyState, UiInput, UiTable, UiTableError, Formats, UI_TEXT } from '#/ui';

@Component({
  selector: 'app-store-catalog',
  imports: [Alert, Badge, Card, CardBody, CardTitle, EmptyState, UiInput, Button, RouterLink, FormsModule, StoreProductPhoto, UiTable, UiTableError],
  template: `
    @if (!schoolId()) {
      <div uiAlert tone="warning">
        <!-- One sentence, split only to set the link apart. -->
        <span>{{ choose()[0] }}<a routerLink="/store" class="link link-primary">{{ t('catalog.schoolList') }}</a>{{ choose()[1] }}</span>
      </div>
    } @else {
      <div class="flex flex-col gap-4 mb-6">
        <input
          uiInput
          type="search"
          class="max-w-md"
          [placeholder]="t('catalog.search')"
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
        />
        <div class="flex flex-wrap gap-2">
          <button
            uiButton
            size="sm"
            type="button"
            [variant]="!categoryId() ? 'primary' : 'secondary'"
            [attr.aria-pressed]="!categoryId()"
            (click)="categoryId.set(null)"
          >
            {{ t('catalog.all') }}
          </button>
          @for (c of categoryList(); track c.id) {
            <button
              type="button"
              uiButton
              size="sm"
              [variant]="categoryId() === c.id! ? 'primary' : 'secondary'"
              [attr.aria-pressed]="categoryId() === c.id!"
              (click)="categoryId.set(c.id!)"
            >
              {{ c.name }}
            </button>
          }
        </div>
        @if (categories.error()) {
          <div class="flex flex-wrap items-center gap-2 text-sm text-danger" role="alert" data-testid="categories-error">
            <span>{{ categoriesError() }}</span>
            <button uiButton size="sm" variant="ghost" type="button" (click)="categories.reload()">{{ retry() }}</button>
          </div>
        }
      </div>
      <div class="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        @for (p of productList(); track p.id) {
          <a uiCard [routerLink]="['product', p.id]" class="overflow-hidden">
            <figure class="aspect-[4/3] overflow-hidden bg-surface-2">
              <app-store-product-photo translated [src]="p.imageUrl" [alt]="p.name" iconClass="text-4xl" />
            </figure>
            <div uiCardBody class="gap-1 p-3 sm:p-4">
              <h2 uiCardTitle class="text-base line-clamp-2">{{ p.name }}</h2>
              <p class="text-lg font-semibold text-primary">{{ formatPrice(p.price) }}</p>
              @if (p.fulfillment === 'DIGITAL') {
                <p class="text-sm text-ink-muted" data-testid="product-event">{{ eventLabel(p.eventAt) }}</p>
                <span uiBadge tone="info" size="sm" data-testid="badge-digital">{{ t('catalog.digital') }}</span>
              } @else if (p.sizeRange) {
                <p class="text-sm text-ink-muted" data-testid="product-sizes">{{ t('catalog.sizes', { range: p.sizeRange }) }}</p>
              }
              @if (p.eventEnded) {
                <span uiBadge tone="neutral" size="sm" data-testid="badge-event-ended">{{ t('catalog.eventEnded') }}</span>
              } @else if (p.soldOut) {
                <span uiBadge tone="neutral" size="sm" data-testid="badge-soldout">{{ t('catalog.soldOut') }}</span>
              } @else if (p.lowStock) {
                <span uiBadge tone="warning" size="sm" data-testid="badge-low">{{ t('catalog.lowStock') }}</span>
              } @else if (p.isNew) {
                <span uiBadge tone="info" size="sm" data-testid="badge-new">{{ t('catalog.new') }}</span>
              }
            </div>
          </a>
        } @empty {
          @if (products.isLoading()) {
            <p class="text-ink-muted">{{ t('loading') }}</p>
          } @else if (products.error()) {
            @if (refused()) {
              <p class="col-span-full text-ink-muted" role="alert">{{ productsError() }}</p>
            } @else {
              <div class="col-span-full">
                <table uiTable>
                  <tbody><tr uiTableError [columns]="1" [title]="productsError()" (retry)="products.reload()"></tr></tbody>
                </table>
              </div>
            }
          } @else {
            @if (search().trim() || categoryId()) {
              <p class="text-ink-muted">{{ t('catalog.noMatches') }}</p>
            } @else {
              <lib-empty-state
                class="col-span-full"
                data-testid="catalog-empty"
                icon="store"
                color="neutral"
                [title]="t('catalog.none')"
              />
            }
          }
        }
      </div>
    }
  `,
})
export default class Catalog {
  protected readonly formats = inject(Formats);
  private readonly api = inject(StoreApiService);
  private readonly schoolContext = inject(SchoolContext);
  private readonly i18n = inject(I18n);
  private readonly uiText = inject(UI_TEXT);
  protected readonly t = this.i18n.area(STORE_TEXTS);
  protected readonly retry = computed(() => this.uiText('common.retry'));
  /** The sentence around the link to the list of stores. */
  protected readonly choose = computed(() => this.t('catalog.chooseSchool', { link: '\n' }).split('\n'));

  protected readonly search = signal('');
  protected readonly categoryId = signal<string | null>(null);
  protected schoolId = () => this.schoolContext.currentSchoolId();

  protected categories = rxResource({
    params: () => ({ schoolId: this.schoolContext.currentSchoolId() }),
    stream: ({ params }) => {
      if (!params.schoolId) return of([]);
      return this.api.publicStoreCategories(params.schoolId).pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
    },
  });

  protected products = rxResource({
    params: () => ({
      schoolId: this.schoolContext.currentSchoolId(),
      search: this.search(),
      categoryId: this.categoryId(),
    }),
    stream: ({ params }) => {
      if (!params.schoolId) {
        return of([]);
      }
      const search = params.search?.trim() || null;
      return this.api
        .publicStoreProducts(params.schoolId, search, params.categoryId)
        .pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
    },
  });

  /** A failed resource has no value to read. */
  protected readonly categoryList = computed(() => (this.categories.hasValue() ? this.categories.value() : []));
  protected readonly productList = computed(() => (this.products.hasValue() ? this.products.value() : []));
  protected readonly refused = computed(() => isRefusal(this.products.error()));
  protected readonly productsError = loadErrorText(
    () => this.products.error(),
    this.i18n.language,
    () => this.t('catalog.loadFailed'),
  );
  protected readonly categoriesError = loadErrorText(
    () => this.categories.error(),
    this.i18n.language,
    () => this.t('catalog.categoriesFailed'),
  );

  protected eventLabel = (at: string | null) => eventText(at, this.formats.language());

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.schoolContext.currencyCode());
  }
}
