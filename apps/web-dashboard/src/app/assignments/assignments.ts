import {
  AppDatePipe,
  Alert,
  Badge,
  Breadcrumbs,
  Button,
  Icon,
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
  clientRows,
  listState,
  tableQuery,
} from '#/ui';
import { Component, Pipe, PipeTransform, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { HttpClient, HttpParams } from '@angular/common/http';
import { addDays, endOfWeek, startOfWeek, subDays } from 'date-fns';
import { map, of } from 'rxjs';
import Auth from '../auth/auth';
import Store from '../core/store';
import { KEY_PATTERN } from './assignment-key';
import { I18n } from '../core/i18n/i18n';
import { ASSIGNMENTS_TEXTS } from './i18n/assignments.texts';

@Pipe({ name: 'stripHtml', standalone: true })
export class StripHtmlPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    if (!value) return '';
    return value
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

@Component({
  selector: 'app-assignments',
  imports: [
    AppDatePipe,
    Alert,
    Badge,
    Breadcrumbs,
    Button,
    Icon,
    RouterLink,
    StripHtmlPipe,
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
        <div class="flex items-center gap-1">
          <button
            uiButton
            variant="ghost"
            size="sm"
            iconOnly
            type="button"
            [attr.aria-label]="t('list.previousWeek')"
            (click)="previousWeek()"
          >
            <ui-icon name="chevron-left" />
          </button>
          <span class="min-w-48 text-center text-sm font-medium text-ink-strong"
            >{{ startDate() | appDate }} – {{ endDate() | appDate }}</span
          >
          <button
            uiButton
            variant="ghost"
            size="sm"
            iconOnly
            type="button"
            [attr.aria-label]="t('list.nextWeek')"
            (click)="nextWeek()"
          >
            <ui-icon name="chevron-right" />
          </button>
          <button uiButton size="sm" type="button" (click)="today()">
            <ui-icon name="calendar-check" class="text-base" /> {{ t('list.today') }}
          </button>
        </div>
        <ui-table-search [query]="query" [placeholder]="t('list.search')" />
        <ui-table-count [total]="view.total()" [one]="t('list.one')" [other]="t('list.many')" />
      </ui-table-toolbar>
      @if (outsideWeekKey(); as key) {
        <div uiAlert tone="info" class="mx-4 mb-3" data-testid="key-outside-week">
          <ui-icon name="calendar-x" />
          <span>{{ t('list.notThisWeek', { key }) }}</span>
          <a uiButton variant="ghost" size="sm" [routerLink]="['/assignments', key]">{{ t('list.open', { key }) }}</a>
        </div>
      }
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="assignmentDatesResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="title">{{ t('list.name') }}</th>
            <th>{{ t('list.details') }}</th>
            <th uiSortHeader="date">{{ t('list.dueDate') }}</th>
            @if (!isStudent()) {
              <th uiSortHeader="classGroup">{{ t('list.group') }}</th>
            }
            <th uiSortHeader="course">{{ t('list.course') }}</th>
            <th uiSortHeader="teacher">{{ t('list.teacher') }}</th>
          </tr>
        </thead>
        @switch (assignmentsList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="columns()"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="columns()" (retry)="assignmentDatesResource.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (item of view.rows(); track item.id) {
                <tr>
                  <td>
                    <span class="flex items-center gap-2">
                      <span uiBadge size="sm" class="shrink-0 font-mono">{{ item.assignment.key }}</span>
                      <a [routerLink]="['/assignments', item.assignment.id]" class="link link-primary">{{
                        item.assignment.title
                      }}</a>
                    </span>
                  </td>
                  <td class="max-w-[24rem] truncate">
                    {{ item.assignment.details | stripHtml }}
                  </td>
                  <td>{{ item.date | appDate: 'dateTime' }}</td>
                  @if (!isStudent()) {
                    <td>
                      <span uiBadge>{{ item.classGroup.name }}</span>
                    </td>
                  }
                  <td>{{ item.assignment.course.name }}</td>
                  <td>
                    {{ item.assignment.teacher.firstName }}
                    {{ item.assignment.teacher.fatherName }}
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="columns()" (clear)="query.clear()"></tr>
                } @else {
                  <tr
                    uiTableEmpty
                    [columns]="columns()"
                    icon="calendar-x"
                    [title]="t('list.empty')"
                    [description]="t('list.emptyText')"
                  ></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="view.total()" />
    </ui-table-panel> `,
})
export default class Assignments {
  private store = inject(Store);
  private http = inject(HttpClient);
  private auth = inject(Auth);
  protected readonly t = inject(I18n).area(ASSIGNMENTS_TEXTS);

  public isStudent = this.auth.isStudent;
  /** Students don't see the group column. */
  protected readonly columns = computed(() => (this.isStudent() ? 5 : 6));
  public currentDate = signal(new Date());
  public startDate = computed(() => startOfWeek(this.currentDate(), { weekStartsOn: 1 }));
  public endDate = computed(() => endOfWeek(this.currentDate(), { weekStartsOn: 1 }));

  /** Soonest first. A new week starts again on its first page. */
  protected readonly query = tableQuery({ sort: { active: 'date', direction: 'asc' } });

  public nextWeek() {
    this.currentDate.set(addDays(this.currentDate(), 7));
    this.query.page.set(1);
  }

  public previousWeek() {
    this.currentDate.set(subDays(this.currentDate(), 7));
    this.query.page.set(1);
  }

  public today() {
    this.currentDate.set(new Date());
    this.query.page.set(1);
  }

  public assignmentDatesResource = rxResource({
    params: () => ({
      startDate: this.startDate(),
      endDate: this.endDate(),
      schoolId: this.store.currentSchoolId(),
      classGroupId: this.store.currentStudentGroupId(),
    }),
    stream: ({ params }) => {
      const { startDate, endDate, schoolId, classGroupId } = params;
      if (!schoolId) {
        return of([]);
      }
      let p = new HttpParams()
        .set('schoolId', schoolId)
        .set('startDate', startDate.toISOString())
        .set('endDate', endDate.toISOString());
      if (classGroupId) {
        p = p.set('classGroupId', classGroupId);
      }
      return this.http
        .get<
          Array<{
            id: string;
            date: string;
            classGroup: { name: string };
            assignment: {
              id: string;
              key: string;
              title: string;
              details: string;
              course: { name: string };
              teacher: { firstName: string; fatherName: string };
            };
          }>
        >(`/api/v1/assignments/dates/by-school`, { params: p })
        .pipe(
          map((rows) =>
            (rows ?? []).map((item) => ({
              ...item,
              date: new Date(item.date ?? ''),
            })),
          ),
        );
    },
  });
  /** assignments with smooth loading: this week's rows stay while the next week loads. */
  protected readonly assignmentsList = listState(this.assignmentDatesResource);
  /**
   * ACA-003 FR .4: the search is a whole key (any case) that no row of the loaded week has: it is
   * dated in another week, so offer to open it (S01's route resolves it). Upper case, as keys are stored.
   */
  protected readonly outsideWeekKey = computed(() => {
    const term = this.query.term().trim();
    if (this.assignmentsList.phase() !== 'ready' || !KEY_PATTERN.test(term)) return null;
    const key = term.toUpperCase();
    return this.assignmentsList.rows()?.some((r) => r.assignment.key.toUpperCase() === key) ? null : key;
  });
  /** The week's assignments come in full; search, sort and pages apply here. */
  protected readonly view = clientRows(this.assignmentsList.rows, this.query, {
    search: (r) => [r.assignment.title, r.assignment.key, r.assignment.course.name, teacherName(r.assignment.teacher), r.classGroup.name],
    sort: {
      title: (r) => r.assignment.title,
      date: (r) => r.date,
      classGroup: (r) => r.classGroup.name,
      course: (r) => r.assignment.course.name,
      teacher: (r) => teacherName(r.assignment.teacher),
    },
  });
}

function teacherName(t: { firstName: string; fatherName: string }): string {
  return `${t.firstName} ${t.fatherName}`;
}
