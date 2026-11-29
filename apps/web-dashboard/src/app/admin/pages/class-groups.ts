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
import { RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import { PaginatedResponse } from '../../core/pagination-meta';
import Store from '../../core/store';
import ClassGroupsForm from '../forms/class-groups-form';

type ClassGroupRow = {
  id: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
  teacher?: { firstName?: string; fatherName?: string };
  studyPlan: { name: string };
};

type StudyPlanRow = {
  id: string;
  name: string;
};

@Component({
  selector: 'app-groups',
  imports: [
    Button,
    DatePipe,
    FormsModule,
    Icon,
    RouterLink,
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
    <div class="mb-4 flex justify-end">
      <button uiButton variant="primary" type="button" (click)="editClassGroup()">
        <ui-icon name="circle-plus" class="text-base" /> Nuevo grupo
      </button>
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar grupos">
        <ui-table-search [query]="query" placeholder="Buscar grupo" />
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-field label="Plan de estudios">
            <select uiSelect [(ngModel)]="query.filters.studyPlanId">
              <option value="">Todos los planes</option>
              @for (studyPlan of studyPlans.value()?.data; track studyPlan.id) {
                <option [value]="studyPlan.id">{{ studyPlan.name }}</option>
              }
            </select>
          </ui-field>
        </ui-filter-menu>
        <ui-table-count [total]="total()" one="grupo" other="grupos" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            <ui-filter-chip [label]="'Plan: ' + selectedStudyPlanName()" (remove)="query.filters.studyPlanId.set('')" />
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
          </ng-container>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="classGroups.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="teacher">Profesor</th>
            <th uiSortHeader="studyPlan">Plan de estudio</th>
            <th uiSortHeader="createdAt">Fecha de creación</th>
            <th uiSortHeader="updatedAt">Fecha de actualización</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (classGroupsList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="6" (retry)="classGroups.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (group of classGroupsList.rows()?.data; track group.id) {
                <tr>
                  <td>
                    <a class="link link-primary" [routerLink]="['/groups', group.id]">{{ group.name }}</a>
                  </td>
                  <td>
                    @if (group.teacher) {
                      {{ group.teacher.firstName }} {{ group.teacher.fatherName }}
                    } @else {
                      --
                    }
                  </td>
                  <td>{{ group.studyPlan.name }}</td>
                  <td>{{ group.createdAt | date: 'short' }}</td>
                  <td>{{ group.updatedAt | date: 'short' }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions(group)"
                      [label]="'Acciones para ' + group.name"
                      (action)="onRowAction($event, group)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="6" icon="users" title="Aún no hay grupos"></tr>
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
export default class ClassGroups {
  /** Name of the selected filter, for its chip. */
  protected readonly selectedStudyPlanName = computed(
    () => (this.studyPlans.value()?.data ?? []).find((x) => x.id === this.query.filters.studyPlanId())?.name ?? '',
  );
  private modal = inject(Modal);
  private http = inject(HttpClient);
  private store = inject(Store);
  private confirmation = inject(Confirmation);
  private toasts = inject(Toast);
  protected readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    filters: { studyPlanId: '' },
  });
  total = computed(() => this.classGroupsList.rows()?.meta?.total ?? 0);

  public classGroups = httpResource<PaginatedResponse<ClassGroupRow>>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) {
      return undefined;
    }
    return {
      url: '/api/v1/class-groups',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
        studyPlanId: this.query.filters.studyPlanId(),
      }),
    };
  });
  /** classGroups with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly classGroupsList = listState(this.classGroups);

  public studyPlans = httpResource<PaginatedResponse<StudyPlanRow>>(() => {
    const schoolId = this.store.currentSchoolId();

    if (!schoolId) {
      return undefined;
    }

    return {
      url: '/api/v1/study-plans',
      params: toFetchQueryRecord({
        schoolId,
        page: 1,
        pageSize: 50,
      }),
    };
  });

  public editClassGroup(group?: ClassGroupRow) {
    this.modal
      .open(ClassGroupsForm, {
        title: group ? 'Editar grupo' : 'Nuevo grupo',
        data: {
          group,
        },
      })
      .closed.subscribe(() => {
        this.classGroups.reload();
      });
  }

  public deleteClassGroup(id: string) {
    this.confirmation
      .confirm({
        title: 'Eliminar grupo',
        message: '¿Estás seguro de eliminar este grupo?',
      })
      .pipe(
        filter((result) => result),
        switchMap(() => this.http.delete(`/api/v1/class-groups/${id}`)),
      )
      .subscribe(() => {
        this.toasts.showSuccess('Grupo eliminado correctamente');
        this.classGroups.reload();
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(group: ClassGroupRow): UiRowAction[] {
    return [
      { id: 'view', label: 'Ver', icon: 'eye', link: ['/groups', group.id] },
      { id: 'edit', label: 'Editar', icon: 'pencil' },
      { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onRowAction(action: string, group: ClassGroupRow): void {
    switch (action) {
      case 'edit':
        this.editClassGroup(group);
        break;
      case 'delete':
        this.deleteClassGroup(group.id);
        break;
    }
  }
}
