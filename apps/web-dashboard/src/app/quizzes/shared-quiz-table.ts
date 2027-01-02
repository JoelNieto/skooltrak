import {
  AppDatePipe,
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
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SharedQuizListItem, SharedQuizListPage } from '@/api-client-dashboard';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { I18n } from '../core/i18n/i18n';
import Store from '../core/store';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { quizCopier } from './quiz-copy';
import { quizCounts } from './quiz-counts';

/** The sorts of the list, each with the direction it starts in on a phone, where the headers are hidden. */
const SORTS = [
  { key: 'sharedAt', direction: 'desc', label: 'shared.date' },
  { key: 'title', direction: 'asc', label: 'list.name' },
  { key: 'course', direction: 'asc', label: 'list.course' },
  { key: 'questions', direction: 'desc', label: 'list.questions' },
] as const;

const COLUMNS = 7;

/** FR-ACA-004.24: the quizzes that other teachers of the school shared. */
@Component({
  selector: 'app-shared-quiz-table',
  imports: [
    AppDatePipe,
    RouterLink,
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
  host: { class: 'block' },
  template: `
    <ui-table-panel>
      <ui-table-toolbar [label]="t('list.filter')">
        <ui-table-search [query]="query" [placeholder]="t('shared.search')" />
        <!-- A line of its own on a phone, however short the texts beside it are. -->
        <label class="flex basis-full items-center gap-2 text-sm sm:hidden">
          <span class="whitespace-nowrap">{{ t('list.sortBy') }}</span>
          <select uiSelect size="sm" class="min-h-11 min-w-0 flex-1" (change)="sortBy($event)">
            @for (sort of sorts; track sort.key) {
              <option [value]="sort.key" [selected]="sort.key === query.order().active">{{ t(sort.label) }}</option>
            }
          </select>
        </label>
        <ui-table-count [total]="total()" [one]="t('list.one')" [other]="t('list.many')" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="quizzes.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="title">{{ t('list.name') }}</th>
            <th uiSortHeader="course" class="max-sm:hidden">{{ t('list.course') }}</th>
            <th class="max-sm:hidden">{{ t('shared.teacher') }}</th>
            <th uiSortHeader="questions" class="max-sm:hidden">{{ t('list.questions') }}</th>
            <th class="max-sm:hidden">{{ t('list.points') }}</th>
            <th uiSortHeader="sharedAt" class="max-sm:hidden">{{ t('shared.date') }}</th>
            <th>
              <span class="sr-only">{{ t('list.actions') }}</span>
            </th>
          </tr>
        </thead>
        @switch (list.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="columns"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="columns" (retry)="quizzes.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (quiz of list.rows()?.data; track quiz.id) {
                <tr data-testid="quiz-row">
                  <td class="max-sm:w-full max-sm:[overflow-wrap:anywhere]">
                    <a
                      class="link link-primary max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
                      [routerLink]="['/quizzes/shared', quiz.id]"
                      >{{ quiz.title }}</a
                    >
                    <div class="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted sm:hidden">
                      <span>{{ quiz.course.name }}</span>
                      @if (quiz.teacher) {
                        <span>{{ quiz.teacher }}</span>
                      }
                      <span>{{ counts.questions(quiz.questionCount) }}</span>
                      <span>{{ counts.points(quiz.totalPoints) }}</span>
                      <span>{{ quiz.sharedAt | appDate: 'date' }}</span>
                    </div>
                  </td>
                  <td class="max-sm:hidden">{{ quiz.course.name }}</td>
                  <td class="max-sm:hidden">{{ quiz.teacher ?? '—' }}</td>
                  <td class="max-sm:hidden">{{ counts.number(quiz.questionCount) }}</td>
                  <td class="max-sm:hidden">{{ counts.number(quiz.totalPoints) }}</td>
                  <td class="whitespace-nowrap max-sm:hidden">{{ quiz.sharedAt | appDate: 'date' }}</td>
                  <td class="text-right">
                    <ui-row-actions
                      class="max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11"
                      [actions]="actions(quiz)"
                      [label]="t('list.actionsFor', { title: quiz.title })"
                      (action)="onAction($event, quiz)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="columns" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="columns" icon="list-checks" [title]="t('shared.empty')"></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <!-- Only with a total: without one it would take the address's page to be past the end. -->
      @if (total() !== undefined) {
        <ui-paginator [query]="query" [total]="total() ?? 0" />
      }
    </ui-table-panel>
  `,
})
export class SharedQuizTable {
  readonly #store = inject(Store);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #copy = quizCopier();
  protected readonly counts = quizCounts();
  protected readonly sorts = SORTS;
  protected readonly columns = COLUMNS;

  protected readonly query = tableQuery({
    sort: { active: 'sharedAt', direction: 'desc' },
    url: { sortKeys: SORTS.map((s) => s.key) },
  });
  protected readonly quizzes = httpResource<SharedQuizListPage>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return { url: '/api/v1/quizzes/shared', params: toFetchQueryRecord({ ...this.query.params(), schoolId }) };
  });
  protected readonly list = listState(this.quizzes);
  protected readonly total = computed(() => this.list.rows()?.meta.total);

  protected sortBy(event: Event): void {
    const sort = SORTS.find((s) => s.key === (event.target as HTMLSelectElement).value);
    if (sort) this.query.sort.set({ active: sort.key, direction: sort.direction });
  }

  protected actions(quiz: SharedQuizListItem): UiRowAction[] {
    return [
      { id: 'open', label: this.t('shared.open'), icon: 'eye', link: ['/quizzes/shared', quiz.id] },
      { id: 'copy', label: this.t('copy.action'), icon: 'copy' },
    ];
  }

  protected onAction(action: string, quiz: SharedQuizListItem): void {
    // The source's course isn't the caller's: the dialog starts without one.
    if (action === 'copy') this.#copy.open({ id: quiz.id, title: quiz.title, courseId: '', course: null });
  }
}
