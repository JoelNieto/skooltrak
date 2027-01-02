import { Alert, Button, CalendarEvent, CalendarRange, MonthCalendar } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import Auth from '../auth/auth';
import { assignmentTypeInfo } from '../assignments/assignment-meta';
import { ASSIGNMENTS_TEXTS } from '../assignments/i18n/assignments.texts';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { COURSE_TEXTS } from './i18n/course.texts';
import Store from '../core/store';

/** One row of `GET /assignments/dates/by-course`. */
interface AssignmentDateRow {
  id: string;
  date: string;
  classGroupId: string;
  classGroup?: { name: string } | null;
  assignment: { id: string; title: string; type: string };
}

@Component({
  selector: 'app-course-assignments',
  imports: [Alert, Button, MonthCalendar],
  template: `
    @if (assignmentDates.error()) {
      <div uiAlert tone="danger" role="alert" class="mb-4">
        <span class="flex-1">{{ t('calendar.loadFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="assignmentDates.reload()">
          {{ t('retry') }}
        </button>
      </div>
    }
    <ui-month-calendar
      [label]="t('page.calendarTitle')"
      [emptyLabel]="assignmentDates.error() ? '' : t('calendar.empty')"
      [events]="events()"
      [loading]="assignmentDates.isLoading()"
      (rangeChange)="range.set($event)"
    />
  `,
})
export default class CourseAssignments {
  #http = inject(HttpClient);
  #auth = inject(Auth);
  #store = inject(Store);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(COURSE_TEXTS);
  readonly #kinds = this.#i18n.area(ASSIGNMENTS_TEXTS);

  public courseId = input.required<string>();
  /** False for a homeroom teacher's read-only view (BR-ACA-001.16). */
  public linkable = input(true);

  /** The weeks on screen, set by the calendar on first render and on every month change. */
  protected readonly range = signal<CalendarRange | null>(null);

  protected readonly assignmentDates = rxResource({
    params: () => {
      const range = this.range();
      return range
        ? { ...range, courseId: this.courseId(), classGroupId: this.#store.currentStudentGroupId() }
        : undefined;
    },
    stream: ({ params }) =>
      this.#http.get<AssignmentDateRow[]>(`/api/v1/assignments/dates/by-course`, {
        params: {
          courseId: params.courseId,
          startDate: params.start.toISOString(),
          endDate: params.end.toISOString(),
          classGroupId: params.classGroupId || '',
        },
      }),
  });

  protected readonly events = computed<CalendarEvent[]>(() => {
    const showGroup = !this.#auth.isStudent();
    const linkable = this.linkable();
    return (loaded(this.assignmentDates) ?? []).map((row) => ({
      id: row.id,
      date: new Date(row.date),
      title: row.assignment.title,
      meta: [assignmentTypeInfo(row.assignment.type, this.#kinds).label, showGroup ? row.classGroup?.name : null]
        .filter(Boolean)
        .join(' · '),
      icon: assignmentTypeInfo(row.assignment.type, this.#kinds).icon,
      link: linkable ? ['/assignments', row.assignment.id] : null,
    }));
  });
}
