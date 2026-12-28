import {
  Alert,
  Button,
  Confirmation,
  EmptyState,
  Icon,
  normalizeSearch,
  PageHeader,
  Skeleton,
  tableQuery,
  Toast,
  UiRowAction,
  UiRowActions,
  UiStatus,
  UiTab,
  UiTabCount,
  UiTabList,
  UiTableSearch,
  UiTabs,
  UiToggle,
  Formats,
} from '#/ui';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import Auth from '../../auth/auth';
import { StoreApiService, StoreCategoryRow, StoreProductRow } from '../store-api.service';
import {
  isSoldOut,
  matchesProductFilter,
  PRODUCT_FILTERS,
  ProductFilter,
  stockLevel,
  templateToast,
  eventText,
} from '../store-format';
import { StoreCategoriesSheet } from './store-categories-sheet';
import { StoreProductPhoto } from '../store-product-photo';
import { StoreOfficeTabs } from './store-office-tabs';

type Group = { id: string | null; name: string; hidden: boolean; products: StoreProductRow[] };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * `/store/manage/:schoolId/productos` (STO-001-S05, FR .12): every product of one store under its category, with the
 * price, the stock of each size (*Agotado* and *Poco inventario* marked, BR .18), a *Visible* switch (BR .11, .20)
 * and a row menu. *Todos · Visibles · Ocultos · Sin inventario* and a search keep their state in the URL
 * (`?ver=&search=`); the *Categorías* sheet orders, renames, hides and deletes categories. *Nuevo producto* and
 * *Editar* open the editor at `productos/nuevo` and `productos/:productId` (STO-001-S14).
 */
@Component({
  selector: 'app-store-products-page',
  imports: [
    Alert,
    Button,
    EmptyState,
    Icon,
    PageHeader,
    RouterLink,
    Skeleton,
    StoreCategoriesSheet,
    StoreOfficeTabs,
    StoreProductPhoto,
    UiRowActions,
    UiStatus,
    UiTab,
    UiTabCount,
    UiTabList,
    UiTableSearch,
    UiTabs,
    UiToggle,
  ],
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        title="Productos"
        [subtitle]="settings.hasValue() ? settings.value().schoolName : ''"
        [breadcrumbs]="[
          { label: 'Inicio', link: '/' },
          { label: 'Tiendas', link: '/store/manage' },
          { label: 'Productos' },
        ]"
      />
      @if (denied()) {
        <!-- STO-001-S03 BR .8 / FRD §7: a manager of another school. -->
        <lib-empty-state
          data-testid="store-denied"
          icon="store"
          color="neutral"
          title="No tienes acceso a esta tienda."
          description="Vuelve a Tiendas y elige uno de tus colegios."
        />
      } @else {
        <app-store-office-tabs [schoolId]="schoolId()" current="productos" />
        @if (products.error()) {
          <div uiAlert tone="danger" data-testid="products-error">
            <ui-icon name="circle-alert" />
            <span>No pudimos cargar los productos.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="reload()">Reintentar</button>
          </div>
        } @else if (products.hasValue()) {
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <ui-table-search [query]="query" placeholder="Buscar producto" />
            <div class="ms-auto flex flex-wrap items-center gap-2">
              <button
                uiButton
                variant="secondary"
                type="button"
                data-testid="open-categories"
                (click)="categoriesOpen.set(true)"
              >
                <ui-icon name="tag" />
                Categorías
              </button>
              <a
                uiButton
                variant="primary"
                data-testid="new-product"
                [routerLink]="['/store/manage', schoolId(), 'productos', 'nuevo']"
              >
                <ui-icon name="plus" />
                Nuevo producto
              </a>
            </div>
          </div>
          <div uiTabs class="mb-4">
            <div
              uiTabList
              variant="pill"
              aria-label="Filtrar productos"
              [selectedTab]="ver()"
              (selectedTabChange)="setVer($event)"
            >
              @for (f of filters; track f.value) {
                <button uiTab class="shrink-0 whitespace-nowrap" [value]="f.value" [attr.data-testid]="'filter-' + f.value">
                  {{ f.label }} <span uiTabCount>{{ counts()[f.value] }}</span>
                </button>
              }
            </div>
          </div>

          @for (g of groups(); track g.id ?? 'none') {
            <section class="mb-6" [attr.aria-label]="g.name" data-testid="product-group" [attr.data-category]="g.name">
              <header class="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 class="text-base font-semibold text-ink-strong" data-testid="group-name">{{ g.name }}</h2>
                <span class="type-num text-sm text-ink-muted" data-testid="group-count">
                  {{ productsText(g.products.length) }}
                </span>
                @if (g.hidden) {
                  <span uiStatus tone="neutral" data-testid="group-hidden">Oculta</span>
                }
              </header>
              <ul class="divide-y divide-line rounded-lg border border-line bg-surface-1">
                @for (p of g.products; track p.id) {
                  <li
                    class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                    data-testid="product-row"
                    [attr.data-name]="p.name"
                  >
                    <span
                      class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-2 text-xl text-ink-muted"
                    >
                      <app-store-product-photo [src]="p.imageUrl" iconClass="text-xl" />
                    </span>
                    <div class="flex min-w-0 flex-1 basis-48 flex-col gap-1">
                      <span class="truncate font-medium text-ink-strong" data-testid="product-name">{{ p.name }}</span>
                      <span class="type-num text-sm" data-testid="product-price">
                        @if (hasPrice(p)) {
                          <span class="text-ink-strong">{{ money(p) }}</span>
                        } @else {
                          <span uiStatus tone="warning">Sin precio</span>
                        }
                      </span>
                      @if (p.fulfillment === 'DIGITAL') {
                        <span class="flex flex-wrap items-center gap-2 text-xs text-ink-muted" data-testid="product-digital-tag">
                          <span uiStatus tone="info">Entrada digital</span>
                          {{ eventOf(p) }}
                        </span>
                      }
                      @if (p.active && !p.visible) {
                        <span class="text-xs text-ink-muted" data-testid="product-hidden-by-category">
                          No se ve: la categoría está oculta
                        </span>
                      }
                    </div>
                    <ul
                      class="flex min-w-0 flex-[2] basis-56 flex-wrap items-center gap-1.5"
                      aria-label="Inventario por talla"
                    >
                      @for (v of p.variants; track v.id) {
                        <li
                          class="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs text-ink-strong"
                          data-testid="stock-chip"
                        >
                          @switch (level(v.stock)) {
                            @case ('out') {
                              <span uiStatus tone="danger">{{ v.label }} · Agotado</span>
                            }
                            @case ('low') {
                              <span uiStatus tone="warning">{{ v.label }} · {{ v.stock }} · Poco inventario</span>
                            }
                            @default {
                              <span class="type-num">{{ v.label }} · {{ v.stock }}</span>
                            }
                          }
                        </li>
                      }
                    </ul>
                    <label class="flex items-center gap-2 text-sm text-ink-muted">
                      <input
                        uiToggle
                        type="checkbox"
                        role="switch"
                        data-testid="product-visible"
                        [attr.aria-label]="'Visible: ' + p.name"
                        [checked]="p.active"
                        [disabled]="busyId() === p.id"
                        (change)="onSwitch(p, $any($event.target))"
                      />
                      {{ p.active ? 'Visible' : 'Oculto' }}
                    </label>
                    <ui-row-actions
                      [actions]="rowActions(p)"
                      [label]="'Acciones para ' + p.name"
                      (action)="onRowAction($event, p)"
                    />
                  </li>
                }
              </ul>
            </section>
          } @empty {
            @if (products.value().length === 0) {
              <lib-empty-state
                data-testid="products-empty"
                icon="store"
                color="neutral"
                title="Aún no hay productos"
                description="Agrega el primero para que las familias puedan comprarlo."
              />
              @if (isAdmin()) {
                <div class="mt-3 flex justify-center">
                  <button
                    uiButton
                    variant="secondary"
                    size="sm"
                    type="button"
                    data-testid="use-template"
                    [disabled]="applyingTemplate()"
                    [loading]="applyingTemplate()"
                    (click)="useTemplate()"
                  >
                    Usar la plantilla
                  </button>
                </div>
              }
            } @else {
              <lib-empty-state
                data-testid="products-no-results"
                icon="search"
                color="neutral"
                title="Ningún producto coincide"
                description="Prueba con otro filtro o con otra búsqueda."
              />
            }
          }
        } @else {
          <div aria-busy="true" data-testid="products-loading" class="flex flex-col gap-3">
            @for (i of placeholders; track i) {
              <span uiSkeleton class="block h-16 w-full"></span>
            }
          </div>
        }
        <app-store-categories-sheet
          [schoolId]="schoolId()"
          [categories]="categoryList()"
          [productCounts]="productCounts()"
          [(open)]="categoriesOpen"
          (changed)="reload()"
        />
      }
    </div>
  `,
})
export default class StoreProductsPage {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);
  readonly #auth = inject(Auth);
  readonly #confirmation = inject(Confirmation);
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();

  protected readonly placeholders = [1, 2, 3];
  protected readonly filters: { value: ProductFilter; label: string }[] = [
    { value: 'todos', label: 'Todos' },
    { value: 'visibles', label: 'Visibles' },
    { value: 'ocultos', label: 'Ocultos' },
    { value: 'sin-inventario', label: 'Sin inventario' },
  ];
  protected readonly categoriesOpen = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly applyingTemplate = signal(false);
  /** Only the administration uses the starter template (FR .14). */
  protected readonly isAdmin = computed(() => this.#auth.hasPermission('MANAGE_STORE'));

  /** Search and filter live in the URL: `?ver=&search=`. The list has no sort or pages (one request, grouped). */
  protected readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    filters: { ver: 'todos' as string },
    url: true,
  });

  protected readonly products = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeProductsAdmin(params.id),
  });
  protected readonly categories = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeCategoriesAdmin(params.id),
  });
  /** The school's name, link and currency; a 403 means this isn't the caller's school. */
  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });

  private readonly statusOf = (e: unknown) => (e as { status?: number } | undefined)?.status;
  protected readonly denied = computed(
    () =>
      this.statusOf(this.products.error()) === 403 ||
      this.statusOf(this.categories.error()) === 403 ||
      this.statusOf(this.settings.error()) === 403,
  );
  protected readonly categoryList = computed(() => (this.categories.hasValue() ? this.categories.value() : []));
  private readonly all = computed(() => (this.products.hasValue() ? this.products.value() : []));

  protected readonly ver = computed<ProductFilter>(() => {
    const value = this.query.filters.ver() as ProductFilter;
    return PRODUCT_FILTERS.includes(value) ? value : 'todos';
  });

  protected readonly counts = computed<Record<ProductFilter, number>>(() => {
    const rows = this.all();
    return {
      todos: rows.length,
      visibles: rows.filter((p) => p.visible).length,
      ocultos: rows.filter((p) => !p.visible).length,
      'sin-inventario': rows.filter((p) => isSoldOut(p.variants)).length,
    };
  });

  protected readonly productCounts = computed(() => {
    const counts: Record<string, number> = {};
    for (const p of this.all()) if (p.categoryId) counts[p.categoryId] = (counts[p.categoryId] ?? 0) + 1;
    return counts;
  });

  /** The products that pass the filter and the search, under their category in order; *Sin categoría* last. */
  protected readonly groups = computed<Group[]>(() => {
    const filter = this.ver();
    const term = normalizeSearch(this.query.term());
    const shown = this.all().filter(
      (p) => matchesProductFilter(p, filter) && (!term || normalizeSearch(p.name).includes(term)),
    );
    const ordered: StoreCategoryRow[] = [...this.categoryList()];
    const groups: Group[] = ordered.map((c) => ({
      id: c.id,
      name: c.name,
      hidden: !c.active,
      products: shown.filter((p) => p.categoryId === c.id),
    }));
    groups.push({ id: null, name: 'Sin categoría', hidden: false, products: shown.filter((p) => !p.categoryId) });
    return groups.filter((g) => g.products.length > 0);
  });

  constructor() {
    // A store that is off has no products page: the entry shows the "abre la tienda" empty state (S01).
    effect(() => {
      if (this.settings.hasValue() && this.settings.value().status === 'OFF') {
        void this.#router.navigate(['/store/manage', this.schoolId()], { replaceUrl: true });
      }
    });
    // `/store/:slug/admin/categories` lands here with `?categorias=1`: open the sheet, and keep the URL clean.
    if (this.#route.snapshot.queryParamMap.get('categorias')) {
      this.categoriesOpen.set(true);
      void this.#router.navigate([], {
        relativeTo: this.#route,
        queryParams: { categorias: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  protected setVer(tab: string | undefined): void {
    if (tab) this.query.filters.ver.set(tab);
  }

  protected useTemplate(): void {
    this.applyingTemplate.set(true);
    this.#api.applyStoreTemplate(this.schoolId()).subscribe({
      next: (result) => {
        this.applyingTemplate.set(false);
        this.#toast.showSuccess(templateToast(result));
        this.reload();
      },
      error: (e) => {
        this.applyingTemplate.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos agregar la plantilla.');
      },
    });
  }

  protected reload(): void {
    this.products.reload();
    this.categories.reload();
  }

  protected level = stockLevel;
  protected eventOf = (p: StoreProductRow) => eventText(p.eventAt, this.formats.language());
  protected productsText = (n: number) => plural(n, 'producto', 'productos');
  protected hasPrice = (p: StoreProductRow) => Number(p.price) > 0;
  protected money = (p: StoreProductRow) =>
    this.formats.current().money(p.price, this.settings.hasValue() ? this.settings.value().currencyCode : null);

  /** Editar, Ocultar or Mostrar and, for a product with no orders, Eliminar (one with orders is hidden instead). */
  protected rowActions(p: StoreProductRow): UiRowAction[] {
    return [
      {
        id: 'edit',
        label: 'Editar',
        icon: 'pencil',
        link: ['/store/manage', this.schoolId(), 'productos', p.id],
      },
      { id: 'toggle', label: p.active ? 'Ocultar' : 'Mostrar', icon: p.active ? 'eye-off' : 'eye' },
      { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger', hidden: p.hasOrders },
    ];
  }

  protected onRowAction(action: string, p: StoreProductRow): void {
    if (action === 'toggle') this.setActive(p, !p.active);
    if (action === 'delete') this.remove(p);
  }

  /** The switch: it shows the new state at once and snaps back, with the API's reason, if the change is refused. */
  protected onSwitch(p: StoreProductRow, input: HTMLInputElement): void {
    this.setActive(p, input.checked, () => (input.checked = p.active));
  }

  private setActive(p: StoreProductRow, active: boolean, revert?: () => void): void {
    if (this.busyId()) return;
    this.busyId.set(p.id);
    this.#api.updateStoreProduct({ id: p.id, active }).subscribe({
      next: () => {
        this.busyId.set(null);
        this.products.reload();
      },
      error: (e: { error?: { message?: string } }) => {
        this.busyId.set(null);
        revert?.();
        this.#toast.showError(e?.error?.message ?? 'No pudimos cambiar el producto.');
      },
    });
  }

  private remove(p: StoreProductRow): void {
    this.#confirmation
      .confirm({ title: `¿Eliminar ${p.name}?`, message: 'No se puede deshacer.', confirmText: 'Eliminar' })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.#api.deleteStoreProduct(p.id).subscribe({
          next: () => {
            this.#toast.showSuccess('Producto eliminado.');
            this.products.reload();
          },
          error: (e: { error?: { message?: string } }) => {
            this.#toast.showError(e?.error?.message ?? 'No pudimos eliminar el producto.');
            // Orders may have arrived since the list loaded: it then offers Ocultar in place of Eliminar.
            this.products.reload();
          },
        });
      });
  }
}
