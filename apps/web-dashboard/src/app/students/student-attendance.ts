import {
  Badge,
  Button,
  Card,
  CardBody,
  Loader,
  PageHeader,
  StatCard,
  StatusTone,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiPaginator,
  UiSelect,
  UiSortHeader,
  UiStatus,
  UiTable,
  UiTableCount,
  UiTableEmpty,
  UiTableError,
  UiTableNoResults,
  UiTablePanel,
  UiTableSkeleton,
  UiTableToolbar,
  clientRows,
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Component, inject } from '@angular/core';
import Store from '../core/store';
import { attendanceDateText } from '../attendance/attendance-date';
import { isValidId } from '../core/validators';
import { I18n } from '../core/i18n/i18n';
import { STUDENT_TEXTS } from './i18n/student.texts';

type AttendanceRecordType = {
  id: string;
  status: string;
  comment: string | null;
  attendanceSession: {
    id: string;
    date: string;
    course: {
      id: string;
      name: string;
      subject: { name: string };
    };
    classGroup: { id: string; name: string };
  };
};

type AttendanceStatsType = {
  total: number;
  present: number;
  absent: number;
  late: number;
  sickLeave: number;
  excused: number;
  presentPercentage: number;
  absentPercentage: number;
};

const STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'SICK_LEAVE', 'EXCUSED'] as const;

const STATUS_TONES: Record<string, StatusTone> = {
  PRESENT: 'success',
  ABSENT: 'danger',
  LATE: 'warning',
  SICK_LEAVE: 'info',
  EXCUSED: 'neutral',
};

@Component({
  selector: 'app-student-attendance',
  imports: [
    Badge,
    Button,
    Card,
    CardBody,
    FormsModule,
    Loader,
    PageHeader,
    StatCard,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiPaginator,
    UiSelect,
    UiSortHeader,
    UiStatus,
    UiTable,
    UiTableCount,
    UiTableEmpty,
    UiTableError,
    UiTableNoResults,
    UiTablePanel,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <lib-page-header [title]="t('attendance.title')" [subtitle]="t('attendance.subtitle')" />

    @if (statsResource.isLoading()) {
      <div class="flex justify-center py-8">
        <lib-loader />
      </div>
    }

    @if (statsResource.hasValue()) {
      @let stats = statsResource.value()!;
      <div class="grid gap-4 md:grid-cols-4">
        <lib-stat-card
          [label]="t('attendance.attended')"
          [value]="stats.present.toString()"
          [helper]="t('attendance.ofTotal', { percent: stats.presentPercentage })"
        />
        <lib-stat-card
          [label]="t('attendance.late')"
          [value]="stats.late.toString()"
          [helper]="t('attendance.lateHelper')"
        />
        <lib-stat-card
          [label]="t('attendance.absences')"
          [value]="stats.absent.toString()"
          [helper]="t('attendance.ofTotal', { percent: stats.absentPercentage })"
        />
        <lib-stat-card
          [label]="t('attendance.excused')"
          [value]="(stats.sickLeave + stats.excused).toString()"
          [helper]="t('attendance.excusedHelper')"
        />
      </div>
    }

    <div uiCard class="mt-6">
      <div uiCardBody>
        <h2 class="text-lg font-semibold text-ink-strong">{{ t('attendance.records') }}</h2>

        <ui-table-panel class="mt-4">
          <ui-table-toolbar [label]="t('attendance.filter')">
            <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
              <ui-field [label]="t('attendance.status')">
                <select uiSelect [(ngModel)]="query.filters.status">
                  <option value="">{{ t('attendance.all') }}</option>
                  @for (s of statuses; track s) {
                    <option [value]="s">{{ getStatusLabel(s) }}</option>
                  }
                </select>
              </ui-field>
            </ui-filter-menu>
            <ui-table-count
              [total]="view.total()"
              [one]="t('attendance.oneRecord')"
              [other]="t('attendance.manyRecords')"
            />
            @if (query.activeFilters()) {
              <ng-container uiToolbarChips>
                <ui-filter-chip
                  [label]="t('attendance.statusChip', { status: getStatusLabel(query.filters.status()) })"
                  (remove)="query.filters.status.set('')"
                />
                <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">
                  {{ t('attendance.clearFilters') }}
                </button>
              </ng-container>
            }
          </ui-table-toolbar>
          <table uiTable [(sort)]="query.sort" [attr.aria-busy]="recordsResource.isLoading()">
            <thead>
              <tr>
                <th uiSortHeader="date">{{ t('attendance.date') }}</th>
                <th uiSortHeader="course">{{ t('attendance.course') }}</th>
                <th uiSortHeader="status">{{ t('attendance.status') }}</th>
                <th>{{ t('attendance.note') }}</th>
              </tr>
            </thead>
            @switch (records.phase()) {
              @case ('skeleton') {
                <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="4"></tbody>
              }
              @case ('error') {
                <tbody>
                  <tr uiTableError [columns]="4" (retry)="recordsResource.reload()"></tr>
                </tbody>
              }
              @case ('ready') {
                <tbody>
                  @for (record of view.rows(); track record.id) {
                    <tr>
                      <td>
                        @if (record.attendanceSession) {
                          {{ fullDate(record.attendanceSession.date) }}
                        } @else {
                          -
                        }
                      </td>
                      <td>{{ record.attendanceSession?.course?.subject?.name ?? '-' }}</td>
                      <td>
                        <span uiStatus [tone]="statusTone(record.status)">
                          {{ getStatusLabel(record.status) }}
                        </span>
                      </td>
                      <td class="text-sm text-ink-muted">
                        {{ record.comment || '-' }}
                      </td>
                    </tr>
                  } @empty {
                    @if (query.filtered()) {
                      <tr uiTableNoResults [columns]="4" (clear)="query.clear()"></tr>
                    } @else {
                      <tr uiTableEmpty [columns]="4" icon="calendar-check" [title]="t('attendance.empty')"></tr>
                    }
                  }
                </tbody>
              }
            }
          </table>
          <ui-paginator [query]="query" [total]="view.total()" />
        </ui-table-panel>
      </div>
    </div>
  `,
})
export default class StudentAttendance {
  protected readonly formats = inject(Formats);
  protected readonly t = inject(I18n).area(STUDENT_TEXTS);
  protected readonly fullDate = (iso: string) => attendanceDateText(iso, this.formats.current());
  #store = inject(Store);

  public statsResource = httpResource<AttendanceStatsType | null>(() => {
    const studentId = this.#store.currentStudentId();
    return isValidId(studentId) ? `/api/v1/attendance/stats/by-student/${studentId}` : undefined;
  });

  public recordsResource = httpResource<AttendanceRecordType[]>(
    () => {
      const studentId = this.#store.currentStudentId();
      if (!isValidId(studentId)) return undefined;
      return { url: `/api/v1/attendance/records/by-student/${studentId}`, params: { take: '50' } };
    },
    { defaultValue: [] },
  );
  protected readonly records = listState(this.recordsResource);

  protected readonly statuses = STATUSES;
  /** Newest first. */
  protected readonly query = tableQuery({
    sort: { active: 'date', direction: 'desc' },
    filters: { status: '' },
  });
  protected readonly view = clientRows(this.records.rows, this.query, {
    sort: {
      date: (r) => r.attendanceSession?.date,
      course: (r) => r.attendanceSession?.course?.subject?.name,
      status: (r) => this.getStatusLabel(r.status),
    },
    filter: (r, f) => !f.status || r.status === f.status,
  });

  getStatusLabel(status: string): string {
    const known = STATUSES.find((s) => s === status);
    return known ? this.t(`attendance.${known}`) : status;
  }

  statusTone(status: string): StatusTone {
    return STATUS_TONES[status] || 'neutral';
  }
}
