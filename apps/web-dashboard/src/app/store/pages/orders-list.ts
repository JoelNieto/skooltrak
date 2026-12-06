import { SchoolContext } from '#/shared';
import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map, of } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import {
  Alert,
  Button,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiNum,
  UiPaginator,
  UiSelect,
  UiSortHeader,
  UiTable,
  UiTableCount,
  UiTableEmpty,
  UiTableError,
  UiTableNoResults,
  UiTablePanel,
  UiTableSkeleton,
  UiTableToolbar,
  clientRows,
  listState,
  tableQuery,
} from '#/ui';

@Component({
  selector: 'app-orders-list',
  imports: [
    Alert,
    Button,
    DatePipe,
    FormsModule,
    RouterLink,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiNum,
    UiPaginator,
    UiSelect,
    UiSortHeader,
    UiTable,
    UiTableCount,
    UiTableEmpty,
    UiTableError,
    UiTableNoResults,
    UiTablePanel,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <h2 class="text-xl font-semibold mb-4">Mis pedidos</h2>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else {
      <ui-table-panel>
        <ui-table-toolbar label="Filtrar pedidos">
          <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
            <ui-field label="Estado">
              <select uiSelect [(ngModel)]="query.filters.status">
                <option value="">Todos</option>
                @for (s of statuses; track s) {
                  <option [value]="s">{{ s }}</option>
                }
              </select>
            </ui-field>
          </ui-filter-menu>
          <ui-table-count [total]="view.total()" one="pedido" other="pedidos" />
          @if (query.activeFilters()) {
            <ng-container uiToolbarChips>
              <ui-filter-chip [label]="'Estado: ' + query.filters.status()" (remove)="query.filters.status.set('')" />
              <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
            </ng-container>
          }
        </ui-table-toolbar>
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="orders.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="createdAt">Fecha</th>
              <th uiSortHeader="status">Estado</th>
              <th uiSortHeader="paymentStatus">Pago</th>
              <th uiSortHeader="total" uiNum>Total</th>
              <th><span class="sr-only">Detalle</span></th>
            </tr>
          </thead>
          @switch (ordersList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="5"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="5" (retry)="orders.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (o of view.rows(); track o.id) {
                  <tr>
                    <td>{{ o.createdAt | date: 'short' }}</td>
                    <td>{{ o.status }}</td>
                    <td>{{ o.paymentStatus }}</td>
                    <td uiNum>{{ formatPrice(o.total) }}</td>
                    <td>
                      <a [routerLink]="[o.id]" class="link link-primary">Detalle</a>
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="5" (clear)="query.clear()"></tr>
                  } @else {
                    <tr
                      uiTableEmpty
                      [columns]="5"
                      icon="shopping-cart"
                      title="Aún no tienes pedidos"
                      description="Tus compras en la tienda aparecerán aquí."
                    ></tr>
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
export default class OrdersList {
  protected readonly school = inject(SchoolContext);
  private readonly api = inject(StoreApiService);

  protected orders = rxResource({
    params: () => ({ schoolId: this.school.currentSchoolId() }),
    stream: ({ params }) => {
      if (!params.schoolId) {
        return of([]);
      }
      return this.api.myStoreOrders(params.schoolId).pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
    },
  });

  /** orders with smooth loading. */
  protected readonly ordersList = listState(this.orders);

  protected readonly statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED', 'CANCELLED'];
  /** Newest first. The orders come in full; search, filters, sort and pages apply here. */
  protected readonly query = tableQuery({
    sort: { active: 'createdAt', direction: 'desc' },
    filters: { status: '' },
  });
  protected readonly view = clientRows(this.ordersList.rows, this.query, {
    sort: {
      createdAt: (o) => o.createdAt as string | undefined,
      total: (o) => Number(o.total),
      status: (o) => o.status as string | undefined,
      paymentStatus: (o) => o.paymentStatus as string | undefined,
    },
    filter: (o, f) => !f.status || o.status === f.status,
  });

  protected formatPrice(price: unknown): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: this.school.currencyCode(),
    }).format(Number(price));
  }
}
