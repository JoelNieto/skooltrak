import {
  Breadcrumbs,
  UiPaginator,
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
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { httpResource } from '@angular/common/http';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import Store from '../core/store';

type ClassGroupRow = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  teacher?: { firstName?: string; fatherName?: string; name?: string };
  studyPlan?: { name?: string };
};
@Component({
  imports: [
    Breadcrumbs,
    DatePipe,
    RouterLink,
    UiPaginator,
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
  template: `<ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: 'Grupos' }]" />
    <h1 class="mb-4 text-2xl font-semibold">Grupos</h1>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar grupos">
        <ui-table-search [query]="query" placeholder="Buscar grupo" />
        <ui-table-count [total]="total()" one="grupo" other="grupos" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="classGroupsResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="teacher">Profesor</th>
            <th uiSortHeader="studyPlan">Plan de estudio</th>
            <th uiSortHeader="createdAt">Fecha de creación</th>
            <th uiSortHeader="updatedAt">Fecha de actualización</th>
          </tr>
        </thead>
        @switch (classGroupsList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="5"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="5" (retry)="classGroupsResource.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (group of classGroups(); track group.id) {
                <tr>
                  <td>
                    <a class="link link-primary" [routerLink]="[group.id]">{{ group.name }}</a>
                  </td>
                  <td>{{ group.teacher?.name }}</td>
                  <td>{{ group.studyPlan?.name }}</td>
                  <td>{{ group.createdAt | date: 'short' }}</td>
                  <td>{{ group.updatedAt | date: 'short' }}</td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="5" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="5" icon="users" title="Aún no hay grupos"></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel> `,
})
export default class Groups {
  private store = inject(Store);
  public total = computed(() => this.classGroupsList.rows()?.meta.total ?? 0);
  protected readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' } });

  public classGroupsResource = httpResource<PaginatedResponse<ClassGroupRow>>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) {
      return undefined;
    }
    return {
      url: '/api/v1/class-groups',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
      }),
    };
  });

  /** class groups with smooth loading: previous rows stay while the next page loads. */
  protected readonly classGroupsList = listState(this.classGroupsResource);

  public classGroups = computed(() =>
    (this.classGroupsList.rows()?.data ?? []).map((g) => ({
      ...g,
      teacher: g.teacher
        ? {
            ...g.teacher,
            name: g.teacher.name ?? `${g.teacher.firstName ?? ''} ${g.teacher.fatherName ?? ''}`.trim(),
          }
        : g.teacher,
    })),
  );
}
