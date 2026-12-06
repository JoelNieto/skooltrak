import { SchoolContext } from '#/shared';
import {
  Alert,
  Badge,
  Button,
  Toast,
  UiCheckbox,
  UiChoice,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiNum,
  UiPaginator,
  UiRowAction,
  UiRowActions,
  UiSelect,
  UiSortHeader,
  UiStatus,
  UiTable,
  UiTableCount,
  UiTableEmpty,
  UiTableError,
  UiTableNoResults,
  UiTablePanel,
  UiTableSearch,
  UiTableSkeleton,
  UiTableToolbar,
  clientRows,
  listState,
  tableQuery,
} from '#/ui';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map, of } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import { storeBaseSegments } from '../store-nav';

@Component({
  selector: 'app-products-admin',
  imports: [
    Alert,
    Badge,
    Button,
    FormsModule,
    RouterLink,
    UiCheckbox,
    UiChoice,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiNum,
    UiPaginator,
    UiRowActions,
    UiSelect,
    UiSortHeader,
    UiStatus,
    UiTable,
    UiTableCount,
    UiTableEmpty,
    UiTableError,
    UiTableNoResults,
    UiTablePanel,
    UiTableSearch,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <div class="flex justify-between items-center mb-4">
      <h3 class="text-lg font-medium">Productos</h3>
      <a uiButton variant="primary" size="sm" routerLink="new">Nuevo producto</a>
    </div>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else {
      <ui-table-panel>
        <ui-table-toolbar label="Filtrar productos">
          <ui-table-search [query]="query" placeholder="Buscar producto" />
          <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
            <ui-field label="Estado">
              <select uiSelect [(ngModel)]="query.filters.active">
                <option value="">Todos</option>
                <option value="yes">Activos</option>
                <option value="no">Inactivos</option>
              </select>
            </ui-field>
            <ui-choice label="Solo con alguna talla agotada">
              <input uiCheckbox type="checkbox" [(ngModel)]="query.filters.outOfStock" />
            </ui-choice>
          </ui-filter-menu>
          <ui-table-count [total]="view.total()" one="producto" other="productos" />
          @if (query.activeFilters()) {
            <ng-container uiToolbarChips>
              @if (query.filters.active()) {
                <ui-filter-chip
                  [label]="query.filters.active() === 'yes' ? 'Activos' : 'Inactivos'"
                  (remove)="query.filters.active.set('')"
                />
              }
              @if (query.filters.outOfStock()) {
                <ui-filter-chip label="Con talla agotada" (remove)="query.filters.outOfStock.set(false)" />
              }
              <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
            </ng-container>
          }
        </ui-table-toolbar>
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="products.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="name">Nombre</th>
              <th uiSortHeader="totalStock" uiNum>Stock total</th>
              <th>Alerta</th>
              <th uiSortHeader="price" uiNum>Precio</th>
              <th uiSortHeader="active">Activo</th>
              <th class="w-12"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          @switch (productsList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="6" (retry)="products.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (p of view.rows(); track p.id) {
                  <tr>
                    <td>{{ p.name }}</td>
                    <td uiNum>{{ p.totalStock }}</td>
                    <td>
                      @if (p.hasOutOfStockVariant) {
                        <span uiStatus tone="warning">Alguna talla agotada</span>
                      } @else {
                        —
                      }
                    </td>
                    <td uiNum>{{ formatPrice(p.price) }}</td>
                    <td>{{ p.active ? 'Sí' : 'No' }}</td>
                    <td>
                      <ui-row-actions
                        [actions]="rowActions(p.id!)"
                        [label]="'Acciones para ' + p.name"
                        (action)="onRowAction($event, p.id!)"
                      />
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                  } @else {
                    <tr uiTableEmpty [columns]="6" icon="store" title="Aún no hay productos">
                      <a uiButton size="sm" routerLink="new">Nuevo producto</a>
                    </tr>
                  }
                }
              </tbody>
            }
          }
        </table>
        <ui-paginator [query]="query" [total]="view.total()" />
      </ui-table-panel>
    }
  `,
})
export default class ProductsAdmin {
  protected readonly school = inject(SchoolContext);
  private readonly api = inject(StoreApiService);
  private readonly toast = inject(Toast);
  private readonly listTick = signal(0);

  protected products = rxResource({
    params: () => ({ schoolId: this.school.currentSchoolId(), tick: this.listTick() }),
    stream: ({ params }) => {
      if (!params.schoolId) return of([]);
      return this.api.storeProductsAdmin(params.schoolId).pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
    },
  });

  /** products with smooth loading: previous rows stay while the list reloads. */
  protected readonly productsList = listState(this.products);

  protected readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    filters: { active: '' as '' | 'yes' | 'no', outOfStock: false },
  });
  /** The school's products come in full; search, filters, sort and pages apply here. */
  protected readonly view = clientRows(this.productsList.rows, this.query, {
    search: (p) => p.name,
    sort: {
      name: (p) => p.name,
      totalStock: (p) => p.totalStock,
      price: (p) => Number(p.price),
      active: (p) => p.active,
    },
    filter: (p, f) => (!f.active || (f.active === 'yes') === !!p.active) && (!f.outOfStock || !!p.hasOutOfStockVariant),
  });

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(id: string): UiRowAction[] {
    return [
      {
        id: 'edit',
        label: 'Editar',
        icon: 'pencil',
        link: [...storeBaseSegments(this.school), 'admin', 'products', id, 'edit'],
      },
      { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onRowAction(action: string, id: string): void {
    if (action === 'delete') this.remove(id);
  }

  protected formatPrice(price: unknown): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: this.school.currencyCode(),
    }).format(Number(price));
  }

  protected remove(id: string) {
    this.api.deleteStoreProduct(id).subscribe({
      next: () => {
        this.toast.showSuccess('Producto eliminado');
        this.listTick.update((n) => n + 1);
      },
      error: (e: Error) => this.toast.showError(e.message),
    });
  }
}
