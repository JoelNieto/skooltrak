import {
  Alert,
  Button,
  Card,
  CardBody,
  CardTitle,
  Confirmation,
  EmptyState,
  Icon,
  PageHeader,
  Skeleton,
  Spinner,
  Toast,
  UiField,
  UiInput,
  UiSelect,
  UiStatus,
  UiToggle,
} from '#/ui';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { StoreApiService, StoreProductRow } from '../store-api.service';
import { stockLevel } from '../store-format';
import { StoreProductPhoto } from '../store-product-photo';
import { StoreOfficeTabs } from './store-office-tabs';
import {
  appendPreset,
  changeText,
  duplicateRows,
  SIZE_PRESETS,
  SizePreset,
  SizeRow,
  sizesPayload,
  stockChange,
} from './store-product-sizes';

const NAME_REQUIRED = 'Escribe el nombre del producto.';
const EVENT_REQUIRED = 'Indica la fecha del evento.';
const DIGITAL_SIZE = 'Única';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_INVALID = 'Sube una foto JPG, PNG o WebP.';
const PHOTO_TOO_BIG = 'La foto pesa más de 2 MB.';

/**
 * `/store/manage/:schoolId/productos/nuevo` and `…/productos/:productId` (STO-001-S14, FR .13): one page to create or
 * edit a product: name, description, category, price, visibility, its photo (STO-001-S15: upload, change, remove) and its sizes. Sizes come from presets
 * that append or one by one; each has − and + controls, the stock word of BR .18 and, if open orders need it, the
 * count and no remove button. Stock is saved as a change from what the page loaded, so a sale made meanwhile
 * isn't erased. A side panel shows the totals from `GET admin/products/:id/stats`.
 */
/** A `datetime-local` value ("2026-12-20T19:00", the browser's time zone) for an instant; '' for none. */
function toLocalInput(at: string | null | undefined): string {
  if (!at) return '';
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

@Component({
  selector: 'app-store-product-editor-page',
  imports: [
    Alert,
    Button,
    Card,
    CardBody,
    CardTitle,
    EmptyState,
    FormsModule,
    Icon,
    PageHeader,
    Skeleton,
    Spinner,
    StoreOfficeTabs,
    StoreProductPhoto,
    UiField,
    UiInput,
    UiSelect,
    UiStatus,
    UiToggle,
  ],
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        [title]="productId() ? 'Editar producto' : 'Nuevo producto'"
        [subtitle]="settings.hasValue() ? settings.value().schoolName : ''"
        [breadcrumbs]="[
          { label: 'Inicio', link: '/' },
          { label: 'Tiendas', link: '/store/manage' },
          { label: 'Productos', link: '/store/manage/' + schoolId() + '/productos' },
          { label: productId() ? 'Editar' : 'Nuevo' },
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
        @if (loadFailed()) {
          <div uiAlert tone="danger" data-testid="editor-error">
            <ui-icon name="circle-alert" />
            <span>No pudimos cargar el producto.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="reload()">Reintentar</button>
          </div>
        } @else if (notFound()) {
          <lib-empty-state
            data-testid="product-not-found"
            icon="shopping-bag"
            color="neutral"
            title="Producto no encontrado."
            description="Puede que se haya eliminado. Vuelve a Productos."
          />
        } @else if (ready()) {
          <form
            class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
            novalidate
            data-testid="product-editor"
            (submit)="$event.preventDefault(); save()"
          >
            <div class="flex flex-col gap-6">
              <section uiCard>
                <div uiCardBody class="gap-4">
                  <h2 uiCardTitle>Producto</h2>
                  <ui-field label="Nombre" [error]="nameError()">
                    <input
                      uiInput
                      maxlength="300"
                      data-testid="product-name-input"
                      [ngModel]="name()"
                      [ngModelOptions]="{ standalone: true }"
                      (ngModelChange)="name.set($event)"
                    />
                  </ui-field>
                  <ui-field label="Descripción" optional>
                    <textarea
                      uiInput
                      rows="3"
                      maxlength="8000"
                      data-testid="product-description-input"
                      [ngModel]="description()"
                      [ngModelOptions]="{ standalone: true }"
                      (ngModelChange)="description.set($event)"
                    ></textarea>
                  </ui-field>
                  <div class="grid gap-4 sm:grid-cols-2">
                    <ui-field label="Categoría">
                      <select
                        uiSelect
                        data-testid="product-category-input"
                        [ngModel]="categoryId()"
                        [ngModelOptions]="{ standalone: true }"
                        (ngModelChange)="categoryId.set($event)"
                      >
                        <option value="">Sin categoría</option>
                        @for (c of categoryList(); track c.id) {
                          <option [value]="c.id">{{ c.name }}{{ c.active ? '' : ' (oculta)' }}</option>
                        }
                      </select>
                    </ui-field>
                    <ui-field [label]="priceLabel()" [error]="priceError()">
                      <input
                        uiInput
                        type="number"
                        step="0.01"
                        min="0"
                        data-testid="product-price-input"
                        [ngModel]="price()"
                        [ngModelOptions]="{ standalone: true }"
                        (ngModelChange)="price.set($event)"
                      />
                    </ui-field>
                  </div>
                  <label class="flex items-center gap-3 text-sm text-ink-strong">
                    <input
                      uiToggle
                      type="checkbox"
                      role="switch"
                      data-testid="product-digital"
                      [checked]="digital()"
                      [disabled]="existing()?.hasOrders ?? false"
                      (change)="setDigital($any($event.target).checked)"
                    />
                    Producto digital (entrada)
                  </label>
                  @if (existing()?.hasOrders) {
                    <p class="-mt-2 text-xs text-ink-muted" data-testid="digital-locked">
                      No se puede cambiar el tipo: el producto ya tiene pedidos.
                    </p>
                  }
                  @if (digital()) {
                    <ui-field label="Fecha del evento" [error]="eventError()">
                      <input
                        uiInput
                        type="datetime-local"
                        class="sm:max-w-72"
                        data-testid="product-event-input"
                        [ngModel]="eventLocal()"
                        [ngModelOptions]="{ standalone: true }"
                        (ngModelChange)="eventLocal.set($event)"
                      />
                    </ui-field>
                  }
                  <label class="flex items-center gap-3 text-sm text-ink-strong">
                    <input
                      uiToggle
                      type="checkbox"
                      role="switch"
                      data-testid="product-visible"
                      [checked]="active()"
                      (change)="active.set($any($event.target).checked)"
                    />
                    {{ active() ? 'Visible' : 'Oculto' }}
                  </label>
                </div>
              </section>

              <section uiCard>
                <div uiCardBody class="gap-4">
                  <h2 uiCardTitle>Foto</h2>
                  @if (productId()) {
                    <div class="flex flex-wrap items-start gap-4">
                      <div
                        class="relative aspect-4/3 w-48 overflow-hidden rounded-md border border-line"
                        data-testid="photo-preview"
                      >
                        <app-store-product-photo [src]="photoUrl()" alt="Foto del producto" iconClass="text-5xl" />
                        @if (photoBusy()) {
                          <div
                            class="absolute inset-0 flex items-center justify-center bg-surface-0/70"
                            data-testid="photo-spinner"
                            aria-busy="true"
                          >
                            <span uiSpinner label="Subiendo foto"></span>
                          </div>
                        }
                      </div>
                      <div class="flex flex-col gap-2">
                        <p class="text-xs text-ink-muted">JPG, PNG o WebP, hasta 2 MB.</p>
                        <div class="flex flex-wrap gap-2">
                          <label
                            uiButton
                            variant="secondary"
                            size="sm"
                            class="cursor-pointer"
                            [class.opacity-50]="photoBusy()"
                          >
                            <ui-icon name="upload" />
                            {{ hasPhoto() ? 'Cambiar foto' : 'Subir foto' }}
                            <input
                              type="file"
                              class="sr-only"
                              accept="image/jpeg,image/png,image/webp"
                              data-testid="photo-input"
                              aria-label="Elegir foto del producto"
                              [disabled]="photoBusy()"
                              (change)="uploadPhoto($event)"
                            />
                          </label>
                          @if (hasPhoto()) {
                            <button
                              uiButton
                              variant="ghost"
                              size="sm"
                              type="button"
                              data-testid="photo-remove"
                              [disabled]="photoBusy()"
                              (click)="removePhoto()"
                            >
                              Quitar foto
                            </button>
                          }
                        </div>
                      </div>
                    </div>
                  } @else {
                    <p class="text-sm text-ink-muted" data-testid="photo-save-first">
                      Guarda el producto para subir una foto.
                    </p>
                  }
                </div>
              </section>

              <section uiCard>
                <div uiCardBody class="gap-4">
                  <h2 uiCardTitle>{{ digital() ? 'Entradas' : 'Tallas e inventario' }}</h2>
                  @if (!digital()) {
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-medium text-ink-strong" id="presets-label">Agregar tallas</span>
                      <div class="flex flex-wrap gap-2" role="group" aria-labelledby="presets-label">
                        @for (p of presets; track p.id) {
                          <button
                            uiButton
                            variant="secondary"
                            size="sm"
                            type="button"
                            [attr.data-testid]="'preset-' + p.id"
                            (click)="addPreset(p)"
                          >
                            {{ p.label }}
                          </button>
                        }
                      </div>
                      <button
                        uiButton
                        variant="ghost"
                        size="sm"
                        type="button"
                        class="ms-auto"
                        data-testid="add-size"
                        (click)="addSize()"
                      >
                        <ui-icon name="plus" />
                        Agregar talla
                      </button>
                    </div>
                  }
                  @if (sizesError(); as error) {
                    <p class="text-sm text-danger" role="alert" data-testid="sizes-error">{{ error }}</p>
                  }
                  <ul class="divide-y divide-line rounded-lg border border-line" aria-label="Tallas">
                    @for (r of rows(); track r.key; let i = $index; let first = $first; let last = $last) {
                      <li
                        class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3"
                        data-testid="size-row"
                        [attr.data-label]="r.label.trim()"
                      >
                        @if (digital()) {
                          <span class="w-32 text-sm font-medium text-ink-strong" data-testid="size-label-digital">
                            Entradas disponibles
                          </span>
                        } @else {
                          <div class="flex w-32 flex-col gap-1">
                            <input
                              uiInput
                              size="sm"
                              maxlength="120"
                              placeholder="Talla"
                              data-testid="size-label"
                              [attr.aria-label]="'Nombre de la talla ' + (i + 1)"
                              [attr.aria-invalid]="rowError(r) ? 'true' : null"
                              [value]="r.label"
                              (input)="setLabel(r, $any($event.target).value)"
                            />
                            @if (rowError(r); as error) {
                              <span class="text-xs text-danger" role="alert" data-testid="size-error">{{ error }}</span>
                            }
                          </div>
                        }
                        <div class="flex items-center gap-1.5">
                          <button
                            uiButton
                            variant="secondary"
                            size="sm"
                            iconOnly
                            type="button"
                            data-testid="size-minus"
                            [attr.aria-label]="'Restar uno a la talla ' + name_(r)"
                            [disabled]="r.stock <= 0"
                            (click)="bump(r, -1)"
                          >
                            <ui-icon name="minus" />
                          </button>
                          <input
                            uiInput
                            size="sm"
                            type="number"
                            min="0"
                            step="1"
                            class="w-20 text-center"
                            data-testid="size-stock"
                            [attr.aria-label]="digital() ? 'Entradas disponibles' : 'Stock de la talla ' + name_(r)"
                            [value]="r.stock"
                            (input)="typeStock(r, $any($event.target).value)"
                            (blur)="$any($event.target).value = r.stock"
                          />
                          <button
                            uiButton
                            variant="secondary"
                            size="sm"
                            iconOnly
                            type="button"
                            data-testid="size-plus"
                            [attr.aria-label]="'Sumar uno a la talla ' + name_(r)"
                            (click)="bump(r, 1)"
                          >
                            <ui-icon name="plus" />
                          </button>
                        </div>
                        <div class="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          @switch (level(r.stock)) {
                            @case ('out') {
                              <span uiStatus tone="danger" data-testid="size-word">Agotado</span>
                            }
                            @case ('low') {
                              <span uiStatus tone="warning" data-testid="size-word">Poco inventario</span>
                            }
                          }
                          @if (change(r); as c) {
                            <span class="type-num text-ink-muted" data-testid="size-change">{{ c }}</span>
                          }
                          @if (openOf(r); as n) {
                            <span class="text-ink-muted" data-testid="size-open">{{ n }} en pedidos abiertos</span>
                          }
                        </div>
                        @if (!digital()) {
                          <div class="flex items-center gap-1">
                            <button
                              uiButton
                              variant="ghost"
                              size="sm"
                              iconOnly
                              type="button"
                              data-testid="size-up"
                              [attr.aria-label]="'Subir la talla ' + name_(r)"
                              [disabled]="first"
                              (click)="move(i, -1)"
                            >
                              <ui-icon name="arrow-up" />
                            </button>
                            <button
                              uiButton
                              variant="ghost"
                              size="sm"
                              iconOnly
                              type="button"
                              data-testid="size-down"
                              [attr.aria-label]="'Bajar la talla ' + name_(r)"
                              [disabled]="last"
                              (click)="move(i, 1)"
                            >
                              <ui-icon name="arrow-down" />
                            </button>
                            <button
                              uiButton
                              variant="ghost"
                              size="sm"
                              iconOnly
                              type="button"
                              data-testid="size-remove"
                              [attr.aria-label]="
                                openOf(r)
                                  ? 'No se puede quitar la talla ' +
                                    name_(r) +
                                    ': ' +
                                    openOf(r) +
                                    ' en pedidos abiertos'
                                  : 'Quitar la talla ' + name_(r)
                              "
                              [attr.title]="openOf(r) ? openOf(r) + ' en pedidos abiertos' : null"
                              [disabled]="openOf(r) > 0"
                              (click)="remove(r)"
                            >
                              <ui-icon name="trash-2" />
                            </button>
                          </div>
                        }
                      </li>
                    } @empty {
                      <li class="px-3 py-4 text-sm text-ink-muted" data-testid="sizes-empty">
                        Aún no hay tallas. Agrega una o elige una opción de arriba.
                      </li>
                    }
                  </ul>
                </div>
              </section>

              <div class="flex flex-wrap justify-end gap-2">
                <button uiButton variant="ghost" type="button" data-testid="cancel-product" (click)="cancel()">
                  Cancelar
                </button>
                <button uiButton variant="primary" type="submit" data-testid="save-product" [loading]="saving()">
                  Guardar
                </button>
              </div>
            </div>

            @if (productId()) {
              <aside uiCard data-testid="product-panel" aria-label="Resumen del producto">
                <div uiCardBody class="gap-4">
                  <h2 uiCardTitle>Resumen</h2>
                  @if (stats.hasValue()) {
                    <dl class="flex flex-col gap-3">
                      <div>
                        <dt class="text-sm text-ink-muted">Inventario total</dt>
                        <dd class="type-num text-2xl font-semibold text-ink-strong" data-testid="panel-total">
                          {{ stats.value()!.totalStock }}
                        </dd>
                      </div>
                      <div>
                        <dt class="text-sm text-ink-muted">Vendidos este año</dt>
                        <dd class="type-num text-2xl font-semibold text-ink-strong" data-testid="panel-sold">
                          {{ stats.value()!.soldThisYear }}
                        </dd>
                      </div>
                      <div>
                        <dt class="text-sm text-ink-muted">En pedidos abiertos</dt>
                        <dd class="type-num text-2xl font-semibold text-ink-strong" data-testid="panel-open">
                          {{ stats.value()!.inOpenOrders }}
                        </dd>
                      </div>
                    </dl>
                  } @else if (stats.error()) {
                    <p class="text-sm text-ink-muted" data-testid="panel-error">No pudimos cargar los datos.</p>
                  } @else {
                    <span uiSkeleton class="block h-24 w-full" aria-busy="true"></span>
                  }
                </div>
              </aside>
            }
          </form>
        } @else {
          <div aria-busy="true" data-testid="editor-loading" class="flex flex-col gap-3">
            <span uiSkeleton class="block h-40 w-full"></span>
            <span uiSkeleton class="block h-40 w-full"></span>
          </div>
        }
      }
    </div>
  `,
})
export default class StoreProductEditorPage {
  readonly #api = inject(StoreApiService);
  readonly #confirmation = inject(Confirmation);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();
  /** Route param of `productos/:productId`; undefined for `productos/nuevo`. */
  readonly productId = input<string>();

  protected readonly presets = SIZE_PRESETS;

  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly categoryId = signal('');
  protected readonly price = signal<number | null>(0);
  /** The link of the product's photo, and whether there is a photo (or old link) to remove (STO-001-S15). */
  protected readonly photoUrl = signal<string | null>(null);
  protected readonly hasPhoto = signal(false);
  protected readonly photoBusy = signal(false);
  protected readonly active = signal(true);
  /** STO-001-S10: a digital product (an event ticket): one size, *Única*, and an event date. */
  protected readonly digital = signal(false);
  /** The event's date and time as a `datetime-local` value (the browser's time zone); '' for none. */
  protected readonly eventLocal = signal('');
  protected readonly rows = signal<SizeRow[]>([]);
  protected readonly saving = signal(false);
  /** Errors of the form show once the manager tried to save. */
  private readonly submitted = signal(false);

  /** What the form held when it was loaded, to know whether there are changes to discard. */
  private readonly initial = signal('');
  private readonly hydrated = signal(false);
  private hydratedFor: string | null = null;
  private nextKey = 1;

  /** From the admin list: the catalog endpoint leaves out hidden products and those of a hidden category. */
  protected readonly products = rxResource({
    params: () => ({ id: this.schoolId(), productId: this.productId() }),
    stream: ({ params }) => (params.productId ? this.#api.storeProductsAdmin(params.id) : of(null)),
  });
  protected readonly categories = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeCategoriesAdmin(params.id),
  });
  /** The school's name and currency; a 403 means this isn't the caller's school. */
  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });
  protected readonly stats = rxResource({
    params: () => ({ productId: this.productId() }),
    stream: ({ params }) => (params.productId ? this.#api.storeProductStats(params.productId) : of(null)),
  });

  private readonly statusOf = (e: unknown) => (e as { status?: number } | undefined)?.status;
  protected readonly denied = computed(() =>
    [this.products, this.categories, this.settings, this.stats].some((r) => this.statusOf(r.error()) === 403),
  );
  protected readonly loadFailed = computed(
    () => !!(this.products.error() || this.categories.error() || this.settings.error()) && !this.denied(),
  );
  protected readonly existing = computed<StoreProductRow | null>(() => {
    const id = this.productId();
    const list = this.products.hasValue() ? this.products.value() : null;
    return id && list ? (list.find((p) => p.id === id) ?? null) : null;
  });
  protected readonly notFound = computed(
    () => !!this.productId() && this.products.hasValue() && this.products.value() !== null && !this.existing(),
  );
  protected readonly ready = computed(() => this.hydrated() && this.categories.hasValue() && this.settings.hasValue());

  protected readonly categoryList = computed(() => (this.categories.hasValue() ? this.categories.value() : []));
  protected readonly priceLabel = computed(() => {
    const code = this.settings.hasValue() ? this.settings.value().currencyCode : null;
    return code ? `Precio (${code})` : 'Precio';
  });
  private readonly openBySize = computed(() => (this.stats.hasValue() ? (this.stats.value()?.openBySize ?? {}) : {}));

  protected readonly dirty = computed(() => this.hydrated() && this.serialize() !== this.initial());
  private readonly duplicates = computed(() => duplicateRows(this.rows()));

  protected readonly nameError = computed(() => (this.submitted() && !this.name().trim() ? NAME_REQUIRED : null));
  protected readonly priceError = computed(() => {
    const p = this.price();
    return this.submitted() && (p === null || !(p >= 0)) ? 'Escribe un precio de 0 o más.' : null;
  });
  protected readonly eventError = computed(() =>
    this.submitted() && this.digital() && !this.eventLocal() ? EVENT_REQUIRED : null,
  );
  protected readonly sizesError = computed(() =>
    this.submitted() && this.rows().length === 0 ? 'Agrega al menos una talla.' : null,
  );
  private readonly invalid = computed(
    () =>
      !this.name().trim() ||
      this.price() === null ||
      !(Number(this.price()) >= 0) ||
      (this.digital() && !this.eventLocal()) ||
      this.rows().length === 0 ||
      this.rows().some((r) => !r.label.trim()) ||
      this.duplicates().size > 0,
  );

  protected readonly level = stockLevel;

  constructor() {
    effect(() => {
      const id = this.productId();
      const loaded = this.existing();
      untracked(() => {
        if (!id) return this.hydrate('nuevo', null);
        if (loaded) this.hydrate(id, loaded);
      });
    });
  }

  private hydrate(key: string, p: StoreProductRow | null): void {
    if (this.hydratedFor === key) return;
    this.hydratedFor = key;
    this.name.set(p?.name ?? '');
    this.description.set(p?.description ?? '');
    this.categoryId.set(p?.categoryId ?? '');
    this.price.set(p ? Number(p.price) : 0);
    this.photoUrl.set(p?.imageUrl ?? null);
    this.hasPhoto.set(p?.hasPhoto ?? false);
    this.active.set(p?.active ?? true);
    this.digital.set(p?.fulfillment === 'DIGITAL');
    this.eventLocal.set(toLocalInput(p?.eventAt));
    this.rows.set(
      (p?.variants ?? [])
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((v) => ({ key: this.nextKey++, id: v.id, label: v.label, loaded: v.stock, stock: v.stock })),
    );
    this.initial.set(this.serialize());
    this.hydrated.set(true);
  }

  private serialize(): string {
    return JSON.stringify([
      this.name(),
      this.description(),
      this.categoryId(),
      this.price(),
      this.active(),
      this.digital(),
      this.eventLocal(),
      this.rows().map((r) => [r.id ?? null, r.label, r.stock]),
    ]);
  }

  protected reload(): void {
    this.products.reload();
    this.categories.reload();
    this.settings.reload();
  }

  // --- Photo (STO-001-S15) ---

  protected uploadPhoto(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const id = this.productId();
    if (!file || !id || this.photoBusy()) return;
    if (!PHOTO_TYPES.includes(file.type)) return void this.#toast.showError(PHOTO_INVALID);
    if (file.size > PHOTO_MAX_BYTES) return void this.#toast.showError(PHOTO_TOO_BIG);
    this.photoBusy.set(true);
    this.#api.uploadStoreProductPhoto(id, file).subscribe({
      next: (p) => this.photoDone(p, 'Foto guardada'),
      error: (e) => this.photoFailed(e, 'No pudimos subir la foto.'),
    });
  }

  protected removePhoto(): void {
    const id = this.productId();
    if (!id || this.photoBusy()) return;
    this.photoBusy.set(true);
    this.#api.removeStoreProductPhoto(id).subscribe({
      next: (p) => this.photoDone(p, 'Foto quitada'),
      error: (e) => this.photoFailed(e, 'No pudimos quitar la foto.'),
    });
  }

  private photoDone(p: StoreProductRow, message: string): void {
    this.photoUrl.set(p.imageUrl);
    this.hasPhoto.set(p.hasPhoto);
    this.photoBusy.set(false);
    this.#toast.showSuccess(message);
  }

  private photoFailed(e: { error?: { message?: string | string[] } }, fallback: string): void {
    this.photoBusy.set(false);
    const message = e?.error?.message;
    this.#toast.showError((Array.isArray(message) ? message.join(' ') : message) || fallback);
  }

  // --- Size rows ---

  /** The size for the labels of its buttons. */
  protected name_(r: SizeRow): string {
    return r.label.trim() || 'sin nombre';
  }

  protected change(r: SizeRow): string | null {
    const c = stockChange(r);
    return c ? changeText(c) : null;
  }

  protected openOf(r: SizeRow): number {
    return r.id ? (this.openBySize()[r.id] ?? 0) : 0;
  }

  protected rowError(r: SizeRow): string | null {
    if (this.duplicates().has(r.key)) return `Ya existe la talla ${r.label.trim()}.`;
    return this.submitted() && !r.label.trim() ? 'Escribe la talla.' : null;
  }

  private patch(r: SizeRow, changes: Partial<SizeRow>): void {
    this.rows.update((rows) => rows.map((x) => (x.key === r.key ? { ...x, ...changes } : x)));
  }

  protected setLabel(r: SizeRow, label: string): void {
    this.patch(r, { label });
  }

  protected bump(r: SizeRow, by: number): void {
    this.patch(r, { stock: Math.max(0, r.stock + by) });
  }

  /** Typing a number sets the change as the difference from the loaded stock; an empty field waits. */
  protected typeStock(r: SizeRow, value: string): void {
    if (value.trim() === '') return;
    const n = Math.floor(Number(value));
    this.patch(r, { stock: Number.isFinite(n) ? Math.max(0, n) : 0 });
  }

  /**
   * STO-001-S10: turning *Producto digital* on leaves the product with the single size *Única* (the one it has, or a
   * new one), the other sizes are dropped on save; turning it off keeps that size to edit.
   */
  protected setDigital(on: boolean): void {
    if (this.existing()?.hasOrders) return;
    this.digital.set(on);
    if (!on) return;
    this.rows.update((rows) => {
      const unica = rows.find((r) => r.label.trim().toLowerCase() === DIGITAL_SIZE.toLowerCase());
      return [
        unica ? { ...unica, label: DIGITAL_SIZE } : { key: this.nextKey++, label: DIGITAL_SIZE, loaded: 0, stock: 0 },
      ];
    });
  }

  protected addSize(): void {
    this.rows.update((rows) => [...rows, { key: this.nextKey++, label: '', loaded: 0, stock: 0 }]);
  }

  protected addPreset(p: SizePreset): void {
    this.rows.update((rows) => {
      const next = appendPreset(rows, p.sizes, this.nextKey);
      this.nextKey += next.length - rows.length;
      return next;
    });
  }

  protected move(index: number, by: -1 | 1): void {
    this.rows.update((rows) => {
      const to = index + by;
      if (to < 0 || to >= rows.length) return rows;
      const copy = rows.slice();
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });
  }

  protected remove(r: SizeRow): void {
    if (this.openOf(r) > 0) return;
    this.rows.update((rows) => rows.filter((x) => x.key !== r.key));
  }

  // --- Leaving and saving ---

  protected cancel(): void {
    if (!this.dirty()) {
      this.leave();
      return;
    }
    this.#confirmation
      .confirm({
        title: '¿Descartar los cambios?',
        message: 'Los cambios de este producto no se guardarán.',
        confirmText: 'Descartar',
        cancelText: 'Seguir editando',
        severity: 'warning',
      })
      .subscribe((discard) => {
        if (discard) this.leave();
      });
  }

  private leave(): void {
    void this.#router.navigate(['/store/manage', this.schoolId(), 'productos']);
  }

  protected save(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    if (this.invalid()) return;
    const id = this.productId();
    const base = {
      name: this.name().trim(),
      description: this.description(),
      price: Number(this.price()),
      active: this.active(),
      fulfillment: this.digital() ? 'DIGITAL' : 'PICKUP',
      eventAt: this.digital() ? new Date(this.eventLocal()).toISOString() : null,
      variants: sizesPayload(this.rows()),
    };
    const category = this.categoryId();
    const request = id
      ? this.#api.updateStoreProduct({ id, ...base, categoryId: category || null })
      : this.#api.createStoreProduct({
          schoolId: this.schoolId(),
          ...base,
          categoryId: category || undefined,
        });
    this.saving.set(true);
    request.subscribe({
      next: (saved: { id?: string }) => {
        this.saving.set(false);
        this.#toast.showSuccess('Producto guardado');
        // STO-001-S15: a new product opens on its own page so its photo can be added; an edit goes back to the list.
        if (id || !saved?.id) this.leave();
        else
          void this.#router.navigate(['/store/manage', this.schoolId(), 'productos', saved.id], { replaceUrl: true });
      },
      error: (e: { error?: { message?: string | string[] }; message?: string }) => {
        this.saving.set(false);
        const message = e?.error?.message;
        this.#toast.showError(
          (Array.isArray(message) ? message.join(' ') : message) || 'No pudimos guardar el producto.',
        );
      },
    });
  }
}
