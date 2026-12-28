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

const STATUS_LABELS: Record<string, string> = {
  PRESENT: 'Presente',
  ABSENT: 'Ausente',
  LATE: 'Tardanza',
  SICK_LEAVE: 'Permiso médico',
  EXCUSED: 'Excusado',
};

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
    <lib-page-header title="Mi Asistencia" subtitle="Resumen de asistencia por curso y sesiones recientes." />

    @if (statsResource.isLoading()) {
      <div class="flex justify-center py-8">
        <lib-loader />
      </div>
    }

    @if (statsResource.hasValue()) {
      @let stats = statsResource.value()!;
      <div class="grid gap-4 md:grid-cols-4">
        <lib-stat-card
          label="Asistencias"
          [value]="stats.present.toString()"
          [helper]="stats.presentPercentage + '% del total'"
        />
        <lib-stat-card label="Tardanzas" [value]="stats.late.toString()" helper="Procura llegar a tiempo" />
        <lib-stat-card
          label="Faltas"
          [value]="stats.absent.toString()"
          [helper]="stats.absentPercentage + '% del total'"
        />
        <lib-stat-card label="Permisos" [value]="(stats.sickLeave + stats.excused).toString()" helper="Justificadas" />
      </div>
    }

    <div uiCard class="mt-6">
      <div uiCardBody>
        <h2 class="text-lg font-semibold text-ink-strong">Registro reciente</h2>

        <ui-table-panel class="mt-4">
          <ui-table-toolbar label="Filtrar asistencia">
            <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
              <ui-field label="Estado">
                <select uiSelect [(ngModel)]="query.filters.status">
                  <option value="">Todos</option>
                  @for (s of statuses; track s) {
                    <option [value]="s">{{ getStatusLabel(s) }}</option>
                  }
                </select>
              </ui-field>
            </ui-filter-menu>
            <ui-table-count [total]="view.total()" one="registro" other="registros" />
            @if (query.activeFilters()) {
              <ng-container uiToolbarChips>
                <ui-filter-chip
                  [label]="'Estado: ' + getStatusLabel(query.filters.status())"
                  (remove)="query.filters.status.set('')"
                />
                <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">
                  Limpiar filtros
                </button>
              </ng-container>
            }
          </ui-table-toolbar>
          <table uiTable [(sort)]="query.sort" [attr.aria-busy]="recordsResource.isLoading()">
            <thead>
              <tr>
                <th uiSortHeader="date">Fecha</th>
                <th uiSortHeader="course">Curso</th>
                <th uiSortHeader="status">Estado</th>
                <th>Observación</th>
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
                      <tr uiTableEmpty [columns]="4" icon="calendar-check" title="No hay registros de asistencia"></tr>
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

  protected readonly statuses = Object.keys(STATUS_LABELS);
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
    return STATUS_LABELS[status] || status;
  }

  statusTone(status: string): StatusTone {
    return STATUS_TONES[status] || 'neutral';
  }
}
