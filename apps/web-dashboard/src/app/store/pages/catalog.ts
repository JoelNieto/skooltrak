import { SchoolContext } from '#/shared';
import { Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map, of } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import { eventText } from '../store-format';
import { StoreProductPhoto } from '../store-product-photo';
import { Alert, Badge, Button, Card, CardBody, CardTitle, EmptyState, UiInput, Formats } from '#/ui';

@Component({
  selector: 'app-store-catalog',
  imports: [Alert, Badge, Card, CardBody, CardTitle, EmptyState, UiInput, Button, RouterLink, FormsModule, StoreProductPhoto],
  template: `
    @if (!schoolId()) {
      <div uiAlert tone="warning">
        Elige una escuela en <a routerLink="/store" class="link link-primary">la lista de tiendas</a> para ver
        productos.
      </div>
    } @else {
      <div class="flex flex-col gap-4 mb-6">
        <input
          uiInput
          type="search"
          class="max-w-md"
          placeholder="Buscar productos..."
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
            Todos
          </button>
          @for (c of categories.value(); track c.id) {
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
      </div>
      <div class="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        @for (p of products.value(); track p.id) {
          <a uiCard [routerLink]="['product', p.id]" class="overflow-hidden">
            <figure class="aspect-[4/3] overflow-hidden bg-surface-2">
              <app-store-product-photo [src]="p.imageUrl" [alt]="p.name" iconClass="text-4xl" />
            </figure>
            <div uiCardBody class="gap-1 p-3 sm:p-4">
              <h2 uiCardTitle class="text-base line-clamp-2">{{ p.name }}</h2>
              <p class="text-lg font-semibold text-primary">{{ formatPrice(p.price) }}</p>
              @if (p.fulfillment === 'DIGITAL') {
                <p class="text-sm text-ink-muted" data-testid="product-event">{{ eventLabel(p.eventAt) }}</p>
                <span uiBadge tone="info" size="sm" data-testid="badge-digital">Entrada digital</span>
              } @else if (p.sizeRange) {
                <p class="text-sm text-ink-muted" data-testid="product-sizes">Tallas {{ p.sizeRange }}</p>
              }
              @if (p.eventEnded) {
                <span uiBadge tone="neutral" size="sm" data-testid="badge-event-ended">Evento finalizado</span>
              } @else if (p.soldOut) {
                <span uiBadge tone="neutral" size="sm" data-testid="badge-soldout">Agotado</span>
              } @else if (p.lowStock) {
                <span uiBadge tone="warning" size="sm" data-testid="badge-low">Pocas unidades</span>
              } @else if (p.isNew) {
                <span uiBadge tone="info" size="sm" data-testid="badge-new">Nuevo</span>
              }
            </div>
          </a>
        } @empty {
          @if (products.isLoading()) {
            <p class="text-ink-muted">Cargando…</p>
          } @else {
            @if (search().trim() || categoryId()) {
              <p class="text-ink-muted">No hay productos que coincidan.</p>
            } @else {
              <lib-empty-state
                class="col-span-full"
                data-testid="catalog-empty"
                icon="store"
                color="neutral"
                title="Aún no hay productos en esta tienda."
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

  protected eventLabel = (at: string | null) => eventText(at, this.formats.language());

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.schoolContext.currencyCode());
  }
}
