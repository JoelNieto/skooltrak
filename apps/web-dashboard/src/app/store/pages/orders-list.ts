import { SchoolContext } from '#/shared';
import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map, of } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import {
  formatMoney,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
  StoreOrderStatusValue,
  StorePaymentStatusValue,
} from '../store-format';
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
  UiStatus,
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
    UiStatus,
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
                  <option [value]="s">{{ statusText(s) }}</option>
                }
              </select>
            </ui-field>
          </ui-filter-menu>
          <ui-table-count [total]="view.total()" one="pedido" other="pedidos" />
          @if (query.activeFilters()) {
            <ng-container uiToolbarChips>
              <ui-filter-chip [label]="'Estado: ' + statusText(query.filters.status())" (remove)="query.filters.status.set('')" />
              <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
            </ng-container>
          }
        </ui-table-toolbar>
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="orders.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="number">Pedido</th>
              <th uiSortHeader="createdAt">Fecha</th>
              <th uiSortHeader="status">Estado</th>
              <th uiSortHeader="paymentStatus">Pago</th>
              <th uiSortHeader="total" uiNum>Total</th>
              <th><span class="sr-only">Detalle</span></th>
            </tr>
          </thead>
          @switch (ordersList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="6" (retry)="orders.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (o of view.rows(); track o.id) {
                  <tr>
                    <td class="type-num font-semibold">{{ o.numberLabel }}</td>
                    <td>{{ o.createdAt | date: 'short' }}</td>
                    <td>
                      <span uiStatus [tone]="statusTone(o.status)">{{ statusText(o.status) }}</span>
                      @if (o.pickupCode) {
                        <span class="ml-2 text-xs text-ink-muted">Código {{ o.pickupCode }}</span>
                      }
                    </td>
                    <td>
                      <span uiStatus [tone]="paymentTone(o.paymentStatus)">{{ paymentText(o.paymentStatus) }}</span>
                    </td>
                    <td uiNum>{{ formatPrice(o.total) }}</td>
                    <td>
                      <a [routerLink]="[o.id]" class="link link-primary">Detalle</a>
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                  } @else {
                    <tr
                      uiTableEmpty
                      [columns]="6"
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

  /** *Nuevo* is both PENDING and CONFIRMED, so the filter offers it once. */
  protected readonly statuses: StoreOrderStatusValue[] = ['PENDING', 'PROCESSING', 'READY', 'DELIVERED', 'CANCELLED'];
  /** Newest first. The orders come in full; search, filters, sort and pages apply here. */
  protected readonly query = tableQuery({
    sort: { active: 'createdAt', direction: 'desc' },
    filters: { status: '' },
  });
  protected readonly view = clientRows(this.ordersList.rows, this.query, {
    sort: {
      number: (o) => Number(o.number),
      createdAt: (o) => o.createdAt as string | undefined,
      total: (o) => Number(o.total),
      status: (o) => o.status as string | undefined,
      paymentStatus: (o) => o.paymentStatus as string | undefined,
    },
    filter: (o, f) =>
      !f.status || o.status === f.status || (f.status === 'PENDING' && o.status === 'CONFIRMED'),
  });

  protected statusText = (s: StoreOrderStatusValue | string) => ORDER_STATUS_LABEL[s as StoreOrderStatusValue] ?? s;
  protected statusTone = (s: StoreOrderStatusValue) => ORDER_STATUS_TONE[s];
  protected paymentText = (s: StorePaymentStatusValue) => PAYMENT_STATUS_LABEL[s];
  protected paymentTone = (s: StorePaymentStatusValue) => PAYMENT_STATUS_TONE[s];

  protected formatPrice(price: unknown): string {
    return formatMoney(price, this.school.currencyCode());
  }
}
