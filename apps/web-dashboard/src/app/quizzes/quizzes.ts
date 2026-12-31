import {
  AppDatePipe,
  Breadcrumbs,
  Button,
  Confirmation,
  EmptyState,
  Formats,
  PageHeader,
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
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { QuizDetailState, QuizListItem, QuizListPage } from '@/api-client-dashboard';
import { firstValueFrom } from 'rxjs';
import Auth from '../auth/auth';
import { apiErrorMessage } from '../core/api-error-message';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { PaginatedResponse } from '../core/pagination-meta';
import Store from '../core/store';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { quizCopier } from './quiz-copy';
import { CourseOption, courseLabel } from './quiz-course-combobox';
import { QUIZ_STATES } from './quiz-schedule-state';
import { QuizStateBadge } from './quiz-state-badge';
import { StudentQuizzes } from './student-quizzes';

/** The sorts of the list, each with the direction it starts in on a phone, where the headers are hidden. */
const SORTS = [
  { key: 'updatedAt', direction: 'desc', label: 'list.saved' },
  { key: 'title', direction: 'asc', label: 'list.name' },
  { key: 'course', direction: 'asc', label: 'list.course' },
  { key: 'questions', direction: 'desc', label: 'list.questions' },
] as const;

/** FR-ACA-004.1: the quizzes of the courses the person works on. */
@Component({
  selector: 'app-quizzes',
  imports: [
    AppDatePipe,
    Breadcrumbs,
    Button,
    EmptyState,
    PageHeader,
    QuizStateBadge,
    RouterLink,
    StudentQuizzes,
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
    @if (!canManage()) {
      <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('title') }]" />
      <h1 class="mb-4 text-2xl font-semibold">{{ t('title') }}</h1>
      @if (isStudent()) {
        <app-student-quizzes />
      } @else {
        <lib-empty-state icon="list-checks" [title]="t('list.empty')" />
      }
    } @else {
      <lib-page-header
        [title]="t('title')"
        [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('title') }]"
        [actionLabel]="t('newQuiz')"
        actionIcon="plus"
        (action)="create()"
      />
      <ui-table-panel>
        <ui-table-toolbar [label]="t('list.filter')">
          <ui-table-search [query]="query" [placeholder]="t('list.search')" />
          <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
            <ui-field [label]="t('list.course')">
              <select uiSelect (change)="filterCourse($event)">
                <option value="" [selected]="!query.filters.courseId()">{{ t('list.allCourses') }}</option>
                @for (course of courseOptions(); track course.id) {
                  <option [value]="course.id" [selected]="course.id === query.filters.courseId()">{{ course.label }}</option>
                }
              </select>
            </ui-field>
            <ui-field [label]="t('list.state')">
              <select uiSelect (change)="filterState($event)">
                <option value="" [selected]="!stateFilter()">{{ t('list.allStates') }}</option>
                @for (state of states; track state) {
                  <option [value]="state" [selected]="state === stateFilter()">{{ stateText(state) }}</option>
                }
              </select>
            </ui-field>
          </ui-filter-menu>
          <label class="flex flex-1 items-center gap-2 text-sm sm:hidden">
            <span class="whitespace-nowrap">{{ t('list.sortBy') }}</span>
            <select uiSelect size="sm" class="min-h-11 min-w-0 flex-1" (change)="sortBy($event)">
              @for (sort of sorts; track sort.key) {
                <option [value]="sort.key" [selected]="sort.key === query.order().active">{{ t(sort.label) }}</option>
              }
            </select>
          </label>
          <ui-table-count [total]="total()" [one]="t('list.one')" [other]="t('list.many')" />
          @if (query.activeFilters()) {
            <ng-container uiToolbarChips>
              @if (query.filters.courseId()) {
                <ui-filter-chip
                  [label]="t('list.courseChip', { name: courseName() })"
                  (remove)="query.filters.courseId.set('')"
                />
              }
              @if (stateFilter(); as state) {
                <ui-filter-chip
                  [label]="t('list.stateChip', { name: stateText(state) })"
                  (remove)="query.filters.state.set('')"
                />
              }
              <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">
                {{ t('list.clearFilters') }}
              </button>
            </ng-container>
          }
        </ui-table-toolbar>
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="quizzes.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="title">{{ t('list.name') }}</th>
              <th uiSortHeader="course" class="max-sm:hidden">{{ t('list.course') }}</th>
              <th uiSortHeader="questions" class="max-sm:hidden">{{ t('list.questions') }}</th>
              <th class="max-sm:hidden">{{ t('list.points') }}</th>
              <th class="max-sm:hidden">{{ t('list.state') }}</th>
              <th uiSortHeader="updatedAt" class="max-sm:hidden">{{ t('list.saved') }}</th>
              <th><span class="sr-only">{{ t('list.actions') }}</span></th>
            </tr>
          </thead>
          @switch (list.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="7"></tbody>
            }
            @case ('error') {
              <tbody><tr uiTableError [columns]="7" (retry)="quizzes.reload()"></tr></tbody>
            }
            @case ('ready') {
              <tbody>
                @for (quiz of list.rows()?.data; track quiz.id) {
                  <tr data-testid="quiz-row">
                    <td class="max-sm:w-full max-sm:[overflow-wrap:anywhere]">
                      <a
                        class="link link-primary max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
                        [routerLink]="['/quizzes', quiz.id]"
                        >{{ quiz.title }}</a
                      >
                      <div class="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted sm:hidden">
                        <span>{{ quiz.course.name }}</span>
                        <span>{{ questionsText(quiz.questionCount) }}</span>
                        <span>{{ pointsText(quiz.totalPoints) }}</span>
                        <app-quiz-state-badge size="sm" [state]="quiz.state" />
                      </div>
                    </td>
                    <td class="max-sm:hidden">{{ quiz.course.name }}</td>
                    <td class="max-sm:hidden">{{ number(quiz.questionCount) }}</td>
                    <td class="max-sm:hidden">{{ number(quiz.totalPoints) }}</td>
                    <td class="max-sm:hidden"><app-quiz-state-badge [state]="quiz.state" /></td>
                    <td class="whitespace-nowrap max-sm:hidden">{{ quiz.updatedAt | appDate: 'dateTime' }}</td>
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
                    <tr uiTableNoResults [columns]="7" (clear)="query.clear()"></tr>
                  } @else {
                    <tr uiTableEmpty [columns]="7" icon="list-checks" [title]="t('list.empty')">
                      <button uiButton variant="primary" size="sm" type="button" class="max-sm:min-h-11" (click)="create()">
                        {{ t('newQuiz') }}
                      </button>
                    </tr>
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
    }
  `,
})
export default class Quizzes {
  readonly #auth = inject(Auth);
  readonly #store = inject(Store);
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #confirmation = inject(Confirmation);
  readonly #formats = inject(Formats);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly sorts = SORTS;
  readonly #copy = quizCopier();

  protected readonly isStudent = computed(() => this.#auth.isStudent());
  protected readonly canManage = computed(() => this.#auth.hasPermission('MANAGE_QUIZZES'));

  protected readonly query = tableQuery({
    sort: { active: 'updatedAt', direction: 'desc' },
    filters: { courseId: '', state: '' },
    url: { sortKeys: SORTS.map((s) => s.key) },
  });

  protected readonly states = QUIZ_STATES;
  /** The address may carry anything; only a state filters. */
  protected readonly stateFilter = computed(() => QUIZ_STATES.find((state) => state === this.query.filters.state()));

  protected readonly quizzes = httpResource<QuizListPage>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId || !this.canManage()) return undefined;
    return {
      url: '/api/v1/quizzes',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
        courseId: this.query.filters.courseId(),
        state: this.stateFilter() ?? '',
      }),
    };
  });
  protected readonly list = listState(this.quizzes);
  protected readonly total = computed(() => this.list.rows()?.meta.total);

  readonly #courses = httpResource<PaginatedResponse<CourseOption>>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId || !this.canManage()) return undefined;
    return { url: '/api/v1/courses', params: toFetchQueryRecord({ schoolId, orderBy: 'name', pageSize: 100 }) };
  });
  protected readonly courseOptions = computed(() =>
    (loaded(this.#courses)?.data ?? []).map((course) => ({ id: course.id, label: courseLabel(course) })),
  );
  protected readonly courseName = computed(() => {
    const id = this.query.filters.courseId();
    return (
      this.courseOptions().find((c) => c.id === id)?.label ?? this.list.rows()?.data[0]?.course.name ?? '…'
    );
  });

  protected number(value: number): string {
    return this.#formats.current().number(value);
  }

  protected questionsText(count: number): string {
    return this.t(count === 1 ? 'count.oneQuestion' : 'count.manyQuestions', { count: this.number(count) });
  }

  protected pointsText(points: number): string {
    return this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count: this.number(points) });
  }

  protected filterCourse(event: Event): void {
    this.query.filters.courseId.set((event.target as HTMLSelectElement).value);
  }

  protected stateText(state: QuizDetailState): string {
    return this.t(`list.states.${state}`);
  }

  protected filterState(event: Event): void {
    this.query.filters.state.set((event.target as HTMLSelectElement).value);
  }

  protected sortBy(event: Event): void {
    const sort = SORTS.find((s) => s.key === (event.target as HTMLSelectElement).value);
    if (sort) this.query.sort.set({ active: sort.key, direction: sort.direction });
  }

  protected actions(quiz: QuizListItem): UiRowAction[] {
    return [
      { id: 'edit', label: this.t('list.edit'), icon: 'pencil', link: ['/quizzes', quiz.id] },
      { id: 'copy', label: this.t('copy.action'), icon: 'copy' },
      { id: 'delete', label: this.t('remove.action'), icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onAction(action: string, quiz: QuizListItem): void {
    if (action === 'delete') void this.remove(quiz);
    if (action === 'copy') {
      this.#copy.open({ id: quiz.id, title: quiz.title, courseId: quiz.course.id, course: quiz.course });
    }
  }

  protected create(): void {
    void this.#router.navigate(['/quizzes', 'new']);
  }

  protected async remove(quiz: QuizListItem): Promise<void> {
    const confirmed = await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('remove.title'),
        message: this.t('remove.confirm', { title: quiz.title }),
        confirmText: this.t('remove.action'),
      }),
    );
    if (!confirmed) return;
    try {
      await firstValueFrom(this.#http.delete(`/api/v1/quizzes/${quiz.id}`));
      this.#toast.showSuccess(this.t('remove.done'));
      const page = this.query.page();
      // The last row of a later page: that page is gone.
      if (page > 1 && this.list.rows()?.data.length === 1) this.query.page.set(page - 1);
      else this.quizzes.reload();
    } catch (error) {
      this.#toast.showError(apiErrorMessage(error, this.t('remove.failed')));
    }
  }
}
