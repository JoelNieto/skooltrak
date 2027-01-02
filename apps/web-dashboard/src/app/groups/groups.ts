import {
  AppDatePipe,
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
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { httpResource } from '@angular/common/http';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import Store from '../core/store';
import { I18n } from '../core/i18n/i18n';
import { GROUPS_TEXTS } from './i18n/groups.texts';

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
    AppDatePipe,
    Breadcrumbs,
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
  template: `<ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('title') }]" />
    <h1 class="mb-4 text-2xl font-semibold">{{ t('title') }}</h1>
    <ui-table-panel>
      <ui-table-toolbar [label]="t('list.filter')">
        <ui-table-search [query]="query" [placeholder]="t('list.search')" />
        <ui-table-count [total]="total()" [one]="t('list.one')" [other]="t('list.many')" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="classGroupsResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">{{ t('list.name') }}</th>
            <th uiSortHeader="teacher">{{ t('list.teacher') }}</th>
            <th uiSortHeader="studyPlan">{{ t('list.studyPlan') }}</th>
            <th uiSortHeader="createdAt">{{ t('list.createdAt') }}</th>
            <th uiSortHeader="updatedAt">{{ t('list.updatedAt') }}</th>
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
                  <td>{{ group.createdAt | appDate: 'dateTime' }}</td>
                  <td>{{ group.updatedAt | appDate: 'dateTime' }}</td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="5" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="5" icon="users" [title]="t('list.empty')"></tr>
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
  protected readonly t = inject(I18n).area(GROUPS_TEXTS);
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
