import {
  AppDatePipe,
  Breadcrumbs,
  Button,
  Confirmation,
  Toast,
  UiPaginator,
  UiRowAction,
  UiRowActions,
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
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { StripHtmlPipe } from '../assignments/assignments';
import Auth from '../auth/auth';
import Store from '../core/store';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

type QuizListItem = {
  id: string;
  title: string;
  details: string;
  createdAt: string;
  course?: { name?: string | null } | null;
  teacher?: { firstName?: string; fatherName?: string } | null;
};

@Component({
  selector: 'app-quizzes',
  imports: [
    AppDatePipe,
    Breadcrumbs,
    Button,
    RouterLink,
    StripHtmlPipe,
    UiPaginator,
    UiRowActions,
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
    <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('title') }]" />
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">{{ t('title') }}</h1>
      @if (canManage()) {
        <a uiButton variant="primary" routerLink="new">{{ t('newQuiz') }}</a>
      }
    </div>
    <ui-table-panel>
      <ui-table-toolbar [label]="t('filter')">
        <ui-table-search [query]="query" [placeholder]="t('search')" />
        <ui-table-count [total]="view.total()" [one]="t('one')" [other]="t('many')" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="quizzesResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="title">{{ t('name') }}</th>
            <th>{{ t('description') }}</th>
            <th uiSortHeader="course">{{ t('course') }}</th>
            <th uiSortHeader="teacher">{{ t('teacher') }}</th>
            <th uiSortHeader="createdAt">{{ t('created') }}</th>
            <th class="w-12">
              <span class="sr-only">{{ t('actions') }}</span>
            </th>
          </tr>
        </thead>
        @switch (quizzesList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="6" (retry)="quizzesResource.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (item of view.rows(); track item.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/quizzes', item.id]" class="link link-primary">
                      {{ item.title }}
                    </a>
                  </td>
                  <td class="max-w-[24rem] truncate">
                    {{ item.details | stripHtml }}
                  </td>
                  <td>{{ item.course?.name ?? '-' }}</td>
                  <td>
                    {{ item.teacher ? item.teacher.firstName + ' ' + item.teacher.fatherName : '-' }}
                  </td>
                  <td>{{ item.createdAt | appDate: 'dateTime' }}</td>
                  <td>
                    @if (canManage()) {
                      <ui-row-actions
                        [actions]="rowActions(item)"
                        [label]="t('actionsFor', { title: item.title })"
                        (action)="onRowAction($event, item)"
                      />
                    }
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="6" icon="list-checks" [title]="t('empty')">
                    @if (canManage()) {
                      <a uiButton size="sm" routerLink="new">{{ t('newQuiz') }}</a>
                    }
                  </tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="view.total()" />
    </ui-table-panel>
  `,
})
export default class Quizzes {
  public store = inject(Store);
  private http = inject(HttpClient);
  public auth = inject(Auth);
  private confirmation = inject(Confirmation);
  private toast = inject(Toast);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);

  protected readonly canManage = computed(() => this.auth.hasPermission('MANAGE_QUIZZES'));

  public quizzesResource = httpResource<QuizListItem[]>(() => {
    const organizationId = this.store.currentOrganizationId();
    if (!organizationId || !this.canManage()) return undefined;
    return {
      url: '/api/v1/quizzes',
      params: { organizationId },
    };
  });

  /** quizzes with smooth loading: rows stay while the list reloads after a delete. */
  protected readonly quizzesList = listState(this.quizzesResource);
  /** Newest first. The organization's quizzes come in full; search, sort and pages apply here. */
  protected readonly query = tableQuery({ sort: { active: 'createdAt', direction: 'desc' } });
  protected readonly view = clientRows(this.quizzesList.rows, this.query, {
    search: (q) => [q.title, q.course?.name, teacherName(q)],
    sort: {
      title: (q) => q.title,
      course: (q) => q.course?.name,
      teacher: (q) => teacherName(q),
      createdAt: (q) => q.createdAt,
    },
  });

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(quiz: QuizListItem): UiRowAction[] {
    return [
      { id: 'view', label: this.t('view'), icon: 'eye', link: ['/quizzes', quiz.id] },
      { id: 'edit', label: this.t('edit'), icon: 'pencil', link: ['/quizzes', quiz.id, 'edit'] },
      { id: 'delete', label: this.t('delete'), icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onRowAction(action: string, quiz: QuizListItem): void {
    if (action === 'delete') this.deleteQuiz(quiz);
  }

  deleteQuiz(quiz: { id?: string; title?: string }) {
    if (!quiz.id) return;
    this.confirmation
      .confirm({
        title: this.t('deleteTitle'),
        message: this.t('deleteConfirm', { title: quiz.title ?? this.t('thisQuiz') }),
      })
      .pipe(
        filter((result) => result),
        switchMap(() => this.http.delete(`/api/v1/quizzes/${quiz.id}`)),
      )
      .subscribe({
        next: () => {
          this.toast.showSuccess(this.t('deleted'));
          this.quizzesResource.reload();
        },
        error: (err: unknown) => {
          this.toast.showError(apiErrorMessage(err, this.t('deleteFailed')));
        },
      });
  }
}

function teacherName(q: QuizListItem): string | undefined {
  return q.teacher ? `${q.teacher.firstName} ${q.teacher.fatherName}` : undefined;
}
