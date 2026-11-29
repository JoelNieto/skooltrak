import {
  Button,
  Confirmation,
  Icon,
  Modal,
  Toast,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiPaginator,
  UiRowAction,
  UiRowActions,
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
  listState,
  tableQuery,
} from '#/ui';
import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { filter, switchMap } from 'rxjs';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import { PaginatedResponse } from '../../core/pagination-meta';
import Store from '../../core/store';
import Auth from '../../auth/auth';
import StudyPlanCopyCoursesForm from '../forms/study-plan-copy-courses-form';
import StudyPlanDuplicateForm from '../forms/study-plan-duplicate-form';
import StudyPlansBulkForm from '../forms/study-plans-bulk-form';
import StudyPlanForm, { StudyPlanFormRow } from '../forms/study-plans-forms';

type StudyPlanRow = StudyPlanFormRow & {
  degree: { name: string };
  createdAt?: string;
  updatedAt?: string;
};

type DegreeRow = {
  id: string;
  name: string;
};

@Component({
  selector: 'app-study-plans',
  imports: [
    Button,
    DatePipe,
    FormsModule,
    Icon,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiPaginator,
    UiRowActions,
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
    <div class="mb-4 flex flex-wrap justify-end gap-2">
      <button uiButton variant="ghost" type="button" (click)="bulkCreate()">
        <ui-icon name="list-ordered" class="text-base" /> Crear varios
      </button>
      <button uiButton variant="primary" type="button" (click)="editStudyPlan()">
        <ui-icon name="circle-plus" class="text-base" /> Nuevo plan
      </button>
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar planes de estudio">
        <ui-table-search [query]="query" placeholder="Buscar plan" />
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-field label="Nivel">
            <select uiSelect [(ngModel)]="query.filters.degreeId">
              <option value="">Todos los niveles</option>
              @for (degree of degrees.value(); track degree.id) {
                <option [value]="degree.id">{{ degree.name }}</option>
              }
            </select>
          </ui-field>
        </ui-filter-menu>
        <ui-table-count [total]="total()" one="plan" other="planes" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            <ui-filter-chip [label]="'Nivel: ' + selectedDegreeName()" (remove)="query.filters.degreeId.set('')" />
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
          </ng-container>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="studyPlans.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="shortName">Nombre corto</th>
            <th uiSortHeader="level">Grado</th>
            <th uiSortHeader="degree">Nivel</th>
            <th uiSortHeader="createdAt">Creado</th>
            <th uiSortHeader="updatedAt">Actualizado</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (studyPlansList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="7"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="7" (retry)="studyPlans.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (studyPlan of studyPlansList.rows()?.data; track studyPlan.id) {
                <tr>
                  <td>{{ studyPlan.name }}</td>
                  <td>{{ studyPlan.shortName }}</td>
                  <td>{{ studyPlan.level }}</td>
                  <td>{{ studyPlan.degree.name }}</td>
                  <td>{{ studyPlan.createdAt | date: 'short' }}</td>
                  <td>{{ studyPlan.updatedAt | date: 'short' }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions"
                      [label]="'Acciones para ' + studyPlan.name"
                      (action)="onRowAction($event, studyPlan)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="7" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="7" icon="clipboard-list" title="Aún no hay planes de estudio"></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel>
  `,
})
export default class StudyPlans {
  /** Name of the selected filter, for its chip. */
  protected readonly selectedDegreeName = computed(
    () => (this.degrees.value() ?? []).find((x) => x.id === this.query.filters.degreeId())?.name ?? '',
  );
  private http = inject(HttpClient);
  private store = inject(Store);
  private toast = inject(Toast);
  private modal = inject(Modal);
  private confirmation = inject(Confirmation);
  protected readonly query = tableQuery({
    sort: { active: 'level', direction: 'asc' },
    filters: { degreeId: '' },
  });

  public pagination = computed(() => this.studyPlansList.rows()?.meta);
  total = computed(() => this.pagination()?.total ?? 0);
  public degrees = httpResource<DegreeRow[]>(
    () => {
      const schoolId = this.store.currentSchoolId();
      if (!schoolId) return undefined;
      return {
        url: `/api/v1/degrees/by-school`,
        params: { schoolId },
      };
    },
    { defaultValue: [] },
  );

  public studyPlans = httpResource<PaginatedResponse<StudyPlanRow>>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) {
      return undefined;
    }

    return {
      url: '/api/v1/study-plans',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
        degreeId: this.query.filters.degreeId(),
      }),
    };
  });
  /** studyPlans with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly studyPlansList = listState(this.studyPlans);

  public editStudyPlan(studyPlan?: StudyPlanRow) {
    this.modal
      .open(StudyPlanForm, {
        title: studyPlan ? 'Editar Plan de Estudio' : 'Agregar Plan de Estudio',
        size: 'large',
        data: {
          studyPlan,
          degreeId: this.query.filters.degreeId() || undefined,
        },
      })
      .closed.subscribe(() => {
        this.studyPlans.reload();
      });
  }

  /** One plan per grade of a degree, in one step. */
  public bulkCreate() {
    this.modal
      .open(StudyPlansBulkForm, {
        title: 'Crear varios planes de estudio',
        data: { degreeId: this.query.filters.degreeId() || undefined },
      })
      .closed.subscribe(() => this.studyPlans.reload());
  }

  /** A copy of the plan, with its courses, as another grade. */
  public duplicateStudyPlan(studyPlan: StudyPlanRow) {
    this.modal
      .open(StudyPlanDuplicateForm, {
        title: 'Duplicar plan de estudio',
        size: 'large',
        data: { studyPlan },
      })
      .closed.subscribe(() => this.studyPlans.reload());
  }

  deleteStudyPlan(studyPlan: StudyPlanRow) {
    this.confirmation
      .confirm({
        title: 'Eliminar Plan de Estudio',
        message: '¿Estás seguro de eliminar este plan de estudio?',
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
      })
      .pipe(
        filter((result) => result === true),
        switchMap(() => this.http.delete(`/api/v1/study-plans/${studyPlan.id}`)),
      )
      .subscribe({
        next: () => {
          this.studyPlans.reload();
          this.toast.showSuccess('Plan de estudio eliminado');
        },
        error: (error) => {
          console.error(error);
          this.toast.showError('Error al eliminar el plan de estudio');
        },
      });
  }

  /** The actions in each row's menu (ui-row-actions). Copying courses needs MANAGE_COURSES. */
  protected readonly rowActions: UiRowAction[] = [
    { id: 'edit', label: 'Editar', icon: 'pencil' },
    { id: 'duplicate', label: 'Duplicar', icon: 'copy' },
    {
      id: 'copy-courses',
      label: 'Copiar materias',
      icon: 'book-open',
      hidden: !inject(Auth).hasPermission('MANAGE_COURSES'),
    },
    { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
  ];

  /** Courses of another plan, copied into this one. */
  public copyCourses(studyPlan: StudyPlanRow) {
    this.modal
      .open(StudyPlanCopyCoursesForm, { title: 'Copiar materias', data: { studyPlan } })
      .closed.subscribe(() => this.studyPlans.reload());
  }

  protected onRowAction(action: string, studyPlan: StudyPlanRow): void {
    switch (action) {
      case 'edit':
        this.editStudyPlan(studyPlan);
        break;
      case 'duplicate':
        this.duplicateStudyPlan(studyPlan);
        break;
      case 'copy-courses':
        this.copyCourses(studyPlan);
        break;
      case 'delete':
        this.deleteStudyPlan(studyPlan);
        break;
    }
  }
}
