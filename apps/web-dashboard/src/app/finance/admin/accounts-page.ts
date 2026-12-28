import {
  Icon,
  StatusTone,
  UiCheckbox,
  UiChoice,
  UiFilterChip,
  UiFilterMenu,
  UiNum,
  UiPaginator,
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
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, effect, inject, input, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import Store from '../../core/store';
import { FinanceAccountList, FinanceAccountSummary, overdueLabel } from '../finance.types';
import { FinanceRefresh } from './finance-shell';

/** Finanzas › Cuentas (FR-FIN-001.2): the school's family accounts, most overdue first. */
@Component({
  selector: 'app-finance-accounts',
  imports: [
    FormsModule,
    Icon,
    RouterLink,
    UiCheckbox,
    UiChoice,
    UiFilterChip,
    UiFilterMenu,
    UiNum,
    UiPaginator,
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
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar cuentas">
        <ui-table-search [query]="query" label="Buscar cuenta" placeholder="Buscar por estudiante, acudiente o cédula" />
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-choice label="Solo con saldo vencido">
            <input uiCheckbox type="checkbox" [(ngModel)]="query.filters.overdue" />
          </ui-choice>
        </ui-filter-menu>
        <ui-table-count [total]="list.rows()?.total" one="cuenta" other="cuentas" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            <ui-filter-chip label="Con saldo vencido" (remove)="query.filters.overdue.set(false)" />
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
          </ng-container>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="accounts.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Cuenta</th>
            <th>Acudientes</th>
            <th>Estudiantes</th>
            <th uiSortHeader="dueAmount" uiNum>Por pagar</th>
            <th uiSortHeader="overdueAmount" uiNum>Vencido</th>
            <th uiSortHeader="creditAmount" uiNum>Saldo a favor</th>
          </tr>
        </thead>
        @switch (list.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="6" (retry)="accounts.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (a of list.rows()?.items; track a.id) {
                <tr data-testid="account-row">
                  <td>
                    <a class="link link-primary font-semibold" [routerLink]="['/financial-module/accounts', a.id]">{{ a.name }}</a>
                    <div class="font-mono text-xs text-ink-subtle mt-0.5">{{ a.number }}</div>
                  </td>
                  <td>
                    @for (g of a.guardians; track g.id; let first = $first) {
                      <div [class.text-ink-subtle]="!first" [class.text-xs]="!first">{{ g.name }}</div>
                    } @empty {
                      <span class="text-ink-subtle">Sin acudiente</span>
                    }
                  </td>
                  <td>
                    @for (s of a.students; track s.id; let first = $first) {
                      <div [class.text-ink-subtle]="!first" [class.text-xs]="!first">
                        {{ s.name }}{{ s.classGroup ? ' · ' + s.classGroup.name : '' }}
                      </div>
                    }
                  </td>
                  <td uiNum class="font-semibold text-ink-strong">{{ fmt(a.dueAmount) }}</td>
                  <td uiNum>
                    @if (a.overdueAmount > 0) {
                      <span uiStatus [tone]="overdueTone(a)">{{ fmt(a.overdueAmount) }} · {{ days(a.overdueDays) }}</span>
                    } @else {
                      <span class="text-ink-subtle">—</span>
                    }
                  </td>
                  <td uiNum>
                    @if (a.creditAmount > 0) {
                      <span class="font-semibold text-success">{{ fmt(a.creditAmount) }}</span>
                    } @else {
                      <span class="text-ink-subtle">—</span>
                    }
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                } @else {
                  <tr
                    uiTableEmpty
                    [columns]="6"
                    icon="wallet"
                    title="Aún no hay cuentas"
                    description="Cada estudiante del colegio tendrá su cuenta familiar."
                  ></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="list.rows()?.total ?? 0" />
    </ui-table-panel>
    <p class="mt-4 text-sm text-ink-muted">
      Cada estudiante pertenece a una sola cuenta por colegio. Los hermanos con el mismo acudiente comparten cuenta.
    </p>
  `,
})
export default class AccountsPage {
  protected readonly formats = inject(Formats);
  /** `?overdue=true` (the home "Cargos vencidos" tile) opens with that filter on. */
  readonly overdue = input<string>();

  private store = inject(Store);
  private refresh = inject(FinanceRefresh);

  /** Most overdue first, as the list opens from the home "Cargos vencidos" tile. */
  protected readonly query = tableQuery({
    sort: { active: 'overdueAmount', direction: 'desc' },
    pageSize: 25,
    filters: { overdue: false },
  });

  protected readonly accounts = httpResource<FinanceAccountList>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) return undefined;
    this.refresh.version();
    return {
      url: '/api/v1/finance/accounts',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
        overdue: this.query.filters.overdue() || null,
      }),
    };
  });
  protected readonly list = listState(this.accounts);

  constructor() {
    effect(() => {
      if (this.overdue() === 'true') untracked(() => this.query.filters.overdue.set(true));
    });
  }

  protected fmt(amount: number) {
    return this.formats.current().money(amount, this.accounts.value()?.currencyCode);
  }

  protected days(d: number | null) {
    return overdueLabel(d);
  }

  /** Past 60 days the overdue badge turns red. */
  protected overdueTone(a: FinanceAccountSummary): StatusTone {
    return (a.overdueDays ?? 0) > 60 ? 'danger' : 'warning';
  }
}
