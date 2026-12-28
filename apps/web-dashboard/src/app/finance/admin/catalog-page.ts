import {
  Button,
  Confirmation,
  Icon,
  Modal,
  Toast,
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
  clientRows,
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import Store from '../../core/store';
import {
  apiError,
  FEE_KIND_LABEL,
  FeeAssignment,
  FeeItem,
  FeeItemList,
  FeeTargets,
  yearOptions,
} from '../finance.types';
import FeeAssignmentForm from './fee-assignment-form';
import FeeItemForm from './fee-item-form';
import { FinanceRefresh } from './finance-shell';

/**
 * Finanzas › Catálogo (FR-FIN-001.4, .5): the school's fee items, and which degree or study plan
 * each applies to in a year. "Generar cargos" turns the year's assignments into charges (FR .6).
 */
@Component({
  selector: 'app-finance-catalog',
  imports: [
    Button,
    FormsModule,
    Icon,
    RouterLink,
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
    <section class="flex flex-col gap-3" aria-labelledby="fee-items-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="fee-items-title" class="type-heading-md text-ink-strong">Conceptos de cobro</h2>
          <p class="text-sm text-ink-muted">Matrícula, mensualidad y otros cobros del colegio.</p>
        </div>
        <button uiButton variant="secondary" size="sm" (click)="editItem()">
          <ui-icon name="plus" /> Nuevo concepto
        </button>
      </div>
      <ui-table-panel>
        <table uiTable [(sort)]="itemQuery.sort" [attr.aria-busy]="items.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="name">Concepto</th>
              <th uiSortHeader="kind">Tipo</th>
              <th>Calendario</th>
              <th uiSortHeader="amount" uiNum>Monto</th>
              <th><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          @switch (itemList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="3" [columns]="5"></tbody>
            }
            @case ('error') {
              <tbody><tr uiTableError [columns]="5" (retry)="items.reload()"></tr></tbody>
            }
            @case ('ready') {
              <tbody>
                @for (i of itemView.rows(); track i.id) {
                  <tr data-testid="fee-item-row" [class.opacity-60]="!i.active">
                    <td class="font-semibold text-ink-strong">
                      {{ i.name }}
                      @if (!i.active) {
                        <span uiStatus class="ml-2">Inactivo</span>
                      }
                    </td>
                    <td>{{ kindLabel[i.kind] }}</td>
                    <td>{{ i.scheduleLabel }}</td>
                    <td uiNum class="font-semibold">{{ fmt(i.amount) }}</td>
                    <td class="text-right">
                      <ui-row-actions [actions]="itemActions" [label]="'Acciones para ' + i.name" (action)="editItem(i)" />
                    </td>
                  </tr>
                } @empty {
                  <tr
                    uiTableEmpty
                    [columns]="5"
                    icon="wallet"
                    title="Aún no hay conceptos"
                    description="Crea la matrícula, la mensualidad y los demás cobros del colegio."
                  ></tr>
                }
              </tbody>
            }
          }
        </table>
        <ui-paginator [query]="itemQuery" [total]="itemView.total()" />
      </ui-table-panel>
    </section>

    <section class="flex flex-col gap-3 mt-8" aria-labelledby="fee-assignments-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="fee-assignments-title" class="type-heading-md text-ink-strong">Asignaciones</h2>
          <p class="text-sm text-ink-muted">
            Lo que se cobra en cada nivel y plan de estudio. El plan reemplaza el monto del nivel para el mismo concepto.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <label class="flex items-center gap-2 text-sm text-ink-muted">
            Año
            <select uiSelect class="w-28" aria-label="Año escolar" [ngModel]="year()" (ngModelChange)="year.set(+$event); assignmentQuery.page.set(1)">
              @for (y of years(); track y) {
                <option [ngValue]="y">{{ y }}</option>
              }
            </select>
          </label>
          <button uiButton variant="secondary" size="sm" [disabled]="!targets.hasValue() || !itemList.rows()" (click)="assign()">
            <ui-icon name="plus" /> Asignar
          </button>
          <a uiButton variant="primary" size="sm" routerLink="/financial-module/charges/generate" [queryParams]="{ year: year() }">
            Generar cargos
          </a>
        </div>
      </div>
      <ui-table-panel>
        <ui-table-toolbar label="Filtrar asignaciones">
          <ui-table-search [query]="assignmentQuery" placeholder="Buscar por concepto, nivel o plan" />
          <ui-table-count [total]="assignmentView.total()" one="asignación" other="asignaciones" />
        </ui-table-toolbar>
        <table uiTable [(sort)]="assignmentQuery.sort" [attr.aria-busy]="assignments.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="feeItem">Concepto</th>
              <th uiSortHeader="target">Aplica a</th>
              <th uiSortHeader="amount" uiNum>Monto</th>
              <th><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          @switch (assignmentList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="3" [columns]="4"></tbody>
            }
            @case ('error') {
              <tbody><tr uiTableError [columns]="4" (retry)="assignments.reload()"></tr></tbody>
            }
            @case ('ready') {
              <tbody>
                @for (a of assignmentView.rows(); track a.id) {
                  <tr data-testid="fee-assignment-row">
                    <td class="font-semibold text-ink-strong">{{ a.feeItem.name }}</td>
                    <td>{{ targetLabel(a) }}</td>
                    <td uiNum>
                      <span class="font-semibold">{{ fmt(a.amount) }}</span>
                      @if (a.amountOverride !== null) {
                        <div class="text-xs text-ink-subtle">monto propio</div>
                      }
                    </td>
                    <td class="text-right">
                      <ui-row-actions
                        [actions]="assignmentActions"
                        [label]="'Acciones para ' + a.feeItem.name + ' en ' + targetLabel(a)"
                        (action)="unassign(a)"
                      />
                    </td>
                  </tr>
                } @empty {
                  @if (assignmentQuery.filtered()) {
                    <tr uiTableNoResults [columns]="4" (clear)="assignmentQuery.clear()"></tr>
                  } @else {
                    <tr
                      uiTableEmpty
                      [columns]="4"
                      icon="layers"
                      [title]="'Sin asignaciones en ' + year()"
                      description="Asigna los conceptos a un nivel o a un plan de estudio."
                    ></tr>
                  }
                }
              </tbody>
            }
          }
        </table>
        <ui-paginator [query]="assignmentQuery" [total]="assignmentView.total()" />
      </ui-table-panel>
    </section>
  `,
})
export default class CatalogPage {
  protected readonly formats = inject(Formats);
  private store = inject(Store);
  private http = inject(HttpClient);
  private modal = inject(Modal);
  private toast = inject(Toast);
  private confirmation = inject(Confirmation);
  private refresh = inject(FinanceRefresh);

  protected readonly kindLabel = FEE_KIND_LABEL;
  protected readonly itemActions = [{ id: 'edit', label: 'Editar', icon: 'pencil' as const }];
  protected readonly assignmentActions = [{ id: 'delete', label: 'Quitar asignación', icon: 'circle-minus' as const, tone: 'danger' as const }];
  protected readonly year = signal<number | null>(null);

  protected readonly items = httpResource<FeeItemList>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) return undefined;
    this.refresh.version();
    return { url: '/api/v1/finance/fee-items', params: { schoolId } };
  });
  protected readonly itemList = listState(this.items);
  protected readonly itemQuery = tableQuery({ sort: { active: 'name', direction: 'asc' } });
  protected readonly itemView = clientRows(
    computed(() => this.itemList.rows()?.items),
    this.itemQuery,
    { sort: { name: (i) => i.name, kind: (i) => this.kindLabel[i.kind], amount: (i) => i.amount } },
  );

  protected readonly targets = httpResource<FeeTargets>(() => {
    const schoolId = this.store.currentSchoolId();
    return schoolId ? { url: '/api/v1/finance/fee-targets', params: { schoolId } } : undefined;
  });

  /** `targets.value()` throws once its request has failed. */
  private readonly loadedTargets = computed(() => (this.targets.hasValue() ? this.targets.value() : undefined));

  protected readonly assignments = httpResource<FeeAssignment[]>(() => {
    const schoolId = this.store.currentSchoolId();
    const year = this.year();
    if (!schoolId || year == null) return undefined;
    this.refresh.version();
    return { url: '/api/v1/finance/fee-assignments', params: { schoolId, year } };
  });
  protected readonly assignmentList = listState(this.assignments);
  protected readonly assignmentQuery = tableQuery({ sort: { active: 'feeItem', direction: 'asc' } });
  protected readonly assignmentView = clientRows(this.assignmentList.rows, this.assignmentQuery, {
    search: (a) => [a.feeItem.name, this.targetLabel(a)],
    sort: { feeItem: (a) => a.feeItem.name, target: (a) => this.targetLabel(a), amount: (a) => a.amount },
  });

  protected readonly years = computed(() => yearOptions(this.loadedTargets()?.currentYear ?? new Date().getFullYear()));

  constructor() {
    // Start on the school's current year.
    effect(() => {
      const current = this.loadedTargets()?.currentYear;
      if (current != null) untracked(() => this.year() == null && this.year.set(current));
    });
  }

  protected fmt(amount: number) {
    return this.formats.current().money(amount, this.itemList.rows()?.currencyCode);
  }

  protected targetLabel(a: FeeAssignment): string {
    return a.degree ? `Nivel ${a.degree.name}` : (a.studyPlan?.name ?? '');
  }

  protected editItem(item?: FeeItem) {
    this.modal
      .open(FeeItemForm, { title: item ? 'Editar concepto' : 'Nuevo concepto', size: 'medium', data: { item } })
      .closed.subscribe(() => this.refresh.bump());
  }

  protected assign() {
    const targets = this.loadedTargets();
    // The last loaded concepts: `items.value()` is empty while they reload after a write.
    const items = this.itemList.rows()?.items;
    const year = this.year();
    if (!targets || !items || year == null) return;
    this.modal
      .open(FeeAssignmentForm, { title: 'Asignar concepto', size: 'medium', data: { year, items, targets } })
      .closed.subscribe(() => this.refresh.bump());
  }

  protected unassign(a: FeeAssignment) {
    this.confirmation
      .confirm({
        title: 'Quitar asignación',
        message: `${a.feeItem.name} dejará de aplicarse a ${this.targetLabel(a)} en ${a.year}. Los cargos ya generados no cambian.`,
        confirmText: 'Quitar',
        severity: 'warning',
      })
      .pipe(filter(Boolean))
      .subscribe(async () => {
        try {
          await firstValueFrom(this.http.delete(`/api/v1/finance/fee-assignments/${a.id}`));
          this.toast.showSuccess('Asignación quitada');
          this.refresh.bump();
        } catch (err) {
          this.toast.showError(apiError(err, 'No se pudo quitar la asignación'));
        }
      });
  }
}
