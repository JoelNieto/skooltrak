import { SchoolContext } from '#/shared';
import {
  Alert,
  Button,
  Toast,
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
  UiTableSearch,
  UiTableSkeleton,
  UiTableToolbar,
  clientRows,
  listState,
  tableQuery,
} from '#/ui';
import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { map, of } from 'rxjs';
import { StoreApiService } from '../store-api.service';

@Component({
  selector: 'app-orders-admin',
  imports: [
    Alert,
    Button,
    DatePipe,
    FormsModule,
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
    UiTableSearch,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <h3 class="text-lg font-medium mb-4">Pedidos (escuela)</h3>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else {
      <ui-table-panel>
        <ui-table-toolbar label="Filtrar pedidos">
          <ui-table-search [query]="query" placeholder="Buscar por ID de pedido o usuario" />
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
        <table uiTable density="compact" [(sort)]="query.sort" [attr.aria-busy]="orders.isLoading()">
          <thead>
            <tr>
              <th>ID</th>
              <th uiSortHeader="createdAt">Fecha</th>
              <th>Usuario</th>
              <th uiSortHeader="total" uiNum>Total</th>
              <th uiSortHeader="status">Estado</th>
              <th uiSortHeader="paymentStatus">Pago</th>
              <th><span class="sr-only">Cambiar estado</span></th>
            </tr>
          </thead>
          @switch (ordersList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="7"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="7" (retry)="orders.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (o of view.rows(); track o.id) {
                  <tr>
                    <td class="font-mono text-xs">{{ o.id!.slice(0, 8) }}…</td>
                    <td>{{ o.createdAt | date: 'short' }}</td>
                    <td>{{ o.userId!.slice(0, 8) }}…</td>
                    <td uiNum>{{ formatPrice(o.total) }}</td>
                    <td>{{ o.status }}</td>
                    <td>{{ o.paymentStatus }}</td>
                    <td>
                      <select
                        uiSelect
                        size="xs"
                        [attr.aria-label]="'Estado del pedido ' + o.id!.slice(0, 8)"
                        [ngModel]="o.status"
                        (ngModelChange)="updateStatus(o.id!, $event)"
                      >
                        <option value="PENDING">PENDING</option>
                        <option value="CONFIRMED">CONFIRMED</option>
                        <option value="PROCESSING">PROCESSING</option>
                        <option value="READY">READY</option>
                        <option value="DELIVERED">DELIVERED</option>
                        <option value="CANCELLED">CANCELLED</option>
                      </select>
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="7" (clear)="query.clear()"></tr>
                  } @else {
                    <tr uiTableEmpty [columns]="7" icon="receipt" title="Aún no hay pedidos"></tr>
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
export default class OrdersAdmin {
  protected readonly school = inject(SchoolContext);
  private readonly api = inject(StoreApiService);
  private readonly toast = inject(Toast);
  private readonly tick = signal(0);

  protected orders = rxResource({
    params: () => ({ schoolId: this.school.currentSchoolId(), t: this.tick() }),
    stream: ({ params }) => {
      if (!params.schoolId) return of([]);
      return this.api.storeOrdersAdmin(params.schoolId).pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
    },
  });

  /** orders with smooth loading: previous rows stay while the list reloads after a status change. */
  protected readonly ordersList = listState(this.orders);

  protected readonly statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED', 'CANCELLED'];
  /** Newest first. The orders come in full; search, filters, sort and pages apply here. */
  protected readonly query = tableQuery({
    sort: { active: 'createdAt', direction: 'desc' },
    filters: { status: '' },
  });
  protected readonly view = clientRows(this.ordersList.rows, this.query, {
    search: (o) => [o.id, o.userId],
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

  protected updateStatus(orderId: string, status: string) {
    this.api.updateStoreOrderStatus({ orderId, status }).subscribe({
      next: () => {
        this.toast.showSuccess('Estado actualizado');
        this.tick.update((n) => n + 1);
      },
      error: (e: Error) => this.toast.showError(e.message),
    });
  }
}
