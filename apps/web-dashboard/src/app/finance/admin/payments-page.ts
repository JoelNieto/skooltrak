import {
  Button,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiInput,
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
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import Store from '../../core/store';
import { FinancePaymentList, PAYMENT_METHOD_LABEL, PaymentMethod } from '../finance.types';
import { FinanceRefresh } from './finance-shell';

/** Finanzas › Pagos (FR-FIN-001.15): the school's payments, newest first, with their receipts. */
@Component({
  selector: 'app-finance-payments',
  imports: [
    Button,
    FormsModule,
    RouterLink,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiInput,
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
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar pagos">
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-field label="Método">
            <select uiSelect [(ngModel)]="query.filters.method">
              <option value="">Todos los métodos</option>
              @for (m of methods; track m.value) {
                <option [value]="m.value">{{ m.label }}</option>
              }
            </select>
          </ui-field>
          <ui-field label="Desde">
            <input uiInput type="date" [(ngModel)]="query.filters.from" />
          </ui-field>
          <ui-field label="Hasta">
            <input uiInput type="date" [(ngModel)]="query.filters.to" />
          </ui-field>
        </ui-filter-menu>
        <ui-table-count [total]="list.rows()?.total" one="pago" other="pagos" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            @if (query.filters.method()) {
              <ui-filter-chip [label]="'Método: ' + methodName(query.filters.method())" (remove)="query.filters.method.set('')" />
            }
            @if (query.filters.from()) {
              <ui-filter-chip [label]="'Desde: ' + date(query.filters.from())" (remove)="query.filters.from.set('')" />
            }
            @if (query.filters.to()) {
              <ui-filter-chip [label]="'Hasta: ' + date(query.filters.to())" (remove)="query.filters.to.set('')" />
            }
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
          </ng-container>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="payments.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="receiptNumber">Recibo</th>
            <th uiSortHeader="receivedAt">Fecha</th>
            <th>Cuenta</th>
            <th uiSortHeader="method">Método</th>
            <th>Referencia</th>
            <th uiSortHeader="amount" uiNum>Monto</th>
          </tr>
        </thead>
        @switch (list.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
          }
          @case ('error') {
            <tbody><tr uiTableError [columns]="6" (retry)="payments.reload()"></tr></tbody>
          }
          @case ('ready') {
            <tbody>
              @for (p of list.rows()?.items; track p.id) {
                <tr data-testid="payment-row">
                  <td>
                    <a class="link link-primary font-mono" [routerLink]="['/financial-module/payments', p.id]">{{ p.receiptNumber }}</a>
                    @if (p.status === 'VOIDED') {
                      <span uiStatus tone="danger" class="ml-2">Anulado</span>
                    }
                  </td>
                  <td class="whitespace-nowrap">{{ date(p.receivedAt) }}</td>
                  <td>
                    <a class="link" [routerLink]="['/financial-module/accounts', p.account.id]">{{ p.account.name }}</a>
                    <div class="font-mono text-xs text-ink-subtle">{{ p.account.number }}</div>
                  </td>
                  <td>{{ methodLabel[p.method] }}</td>
                  <td class="font-mono text-sm">{{ p.reference ?? '—' }}</td>
                  <td uiNum class="font-semibold" [class.line-through]="p.status === 'VOIDED'">{{ fmt(p.amount) }}</td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="6" icon="receipt" title="Sin pagos" description="Los pagos registrados aparecerán aquí."></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="list.rows()?.total ?? 0" />
    </ui-table-panel>
  `,
})
export default class PaymentsPage {
  protected readonly formats = inject(Formats);
  private store = inject(Store);
  private refresh = inject(FinanceRefresh);

  protected readonly methodLabel = PAYMENT_METHOD_LABEL;
  protected readonly methods = (['BANK_TRANSFER', 'YAPPY', 'CARD'] as PaymentMethod[]).map((value) => ({ value, label: PAYMENT_METHOD_LABEL[value] }));
  protected readonly query = tableQuery({
    sort: { active: 'receivedAt', direction: 'desc' },
    pageSize: 25,
    filters: { method: '', from: '', to: '' },
  });

  protected readonly payments = httpResource<FinancePaymentList>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) return undefined;
    this.refresh.version();
    return {
      url: '/api/v1/finance/payments',
      params: toFetchQueryRecord({ ...this.query.params(), schoolId, ...this.query.filterValues() }),
    };
  });
  protected readonly list = listState(this.payments);

  protected methodName(method: string) {
    return PAYMENT_METHOD_LABEL[method as PaymentMethod] ?? method;
  }

  protected fmt(amount: number) {
    return this.formats.current().money(amount, this.payments.value()?.currencyCode);
  }

  protected date(d: string) {
    return this.formats.current().date(d, { timeZone: 'UTC' });
  }
}
