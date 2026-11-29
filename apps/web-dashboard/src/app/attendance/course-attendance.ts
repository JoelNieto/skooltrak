import {
  Badge,
  BadgeTone,
  Button,
  Confirmation,
  Icon,
  Modal,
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
  UiTableSkeleton,
  UiTableToolbar,
  listState,
  tableQuery,
} from '#/ui';
import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Prisma } from '@generated/prisma';
import { forkJoin, map, of } from 'rxjs';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import AttendanceForm from './attendance-form';
type StudentType = Prisma.StudentGetPayload<{ include: { classGroup: true } }>;

type AttendanceRecordType = {
  id: string;
  studentId: string;
  status: string;
  comment: string | null;
  student: StudentType;
};

type AttendanceSessionType = {
  id: string;
  date: string;
  courseId: string;
  classGroupId: string;
  teacherId: string;
  classGroup: { id: string; name: string };
  records: AttendanceRecordType[];
  createdAt: string;
  updatedAt: string;
};

const STATUS_LABELS: Record<string, string> = {
  PRESENT: 'Presente',
  ABSENT: 'Ausente',
  LATE: 'Tardanza',
  SICK_LEAVE: 'Permiso médico',
  EXCUSED: 'Excusado',
};

const STATUS_TONES: Record<string, BadgeTone> = {
  PRESENT: 'success',
  ABSENT: 'danger',
  LATE: 'warning',
  SICK_LEAVE: 'info',
  EXCUSED: 'neutral',
};

@Component({
  selector: 'app-course-attendance',
  imports: [
    Badge,
    Button,
    DatePipe,
    FormsModule,
    Icon,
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
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <div class="mb-4 flex justify-end">
      <button uiButton variant="primary" [disabled]="!groupsResource.hasValue()" (click)="openForm()">
        <ui-icon name="plus" />
        Nueva asistencia
      </button>
    </div>

    <ui-table-panel>
      <ui-table-toolbar label="Filtrar asistencias">
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-field label="Grupo">
            <select uiSelect [(ngModel)]="query.filters.classGroupId">
              <option value="">Todos los grupos</option>
              @for (group of groupsResource.value(); track group.id) {
                <option [value]="group.id">{{ group.name }}</option>
              }
            </select>
          </ui-field>
        </ui-filter-menu>
        <ui-table-count [total]="total()" one="sesión" other="sesiones" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            <ui-filter-chip [label]="'Grupo: ' + selectedGroupName()" (remove)="query.filters.classGroupId.set('')" />
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
          </ng-container>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="sessionsResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="date">Fecha</th>
            <th uiSortHeader="classGroup">Grupo</th>
            <th>Presentes</th>
            <th>Ausentes</th>
            <th>Tardanzas</th>
            <th>Otros</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (sessionsList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="7"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="7" (retry)="sessionsResource.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (session of sessionsList.rows()?.data; track session.id) {
                @let stats = getStats(session);
                <tr>
                  <td>
                    <span class="font-medium">
                      {{ session.date | date: 'fullDate' }}
                    </span>
                  </td>
                  <td>
                    <span uiBadge>
                      {{ session.classGroup.name }}
                    </span>
                  </td>
                  <td>
                    <span uiBadge tone="success" class="gap-1">
                      <ui-icon name="check" class="text-sm!" />
                      {{ stats.present }}
                    </span>
                  </td>
                  <td>
                    <span uiBadge tone="danger" class="gap-1">
                      <ui-icon name="x" class="text-sm!" />
                      {{ stats.absent }}
                    </span>
                  </td>
                  <td>
                    <span uiBadge tone="warning" class="gap-1">
                      <ui-icon name="clock" class="text-sm!" />
                      {{ stats.late }}
                    </span>
                  </td>
                  <td>
                    <span uiBadge tone="info" class="gap-1">
                      {{ stats.other }}
                    </span>
                  </td>
                  <td class="text-right">
                    <ui-row-actions
                      [actions]="rowActions"
                      [label]="'Acciones para ' + session.classGroup.name"
                      (action)="onRowAction($event, session)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="7" (clear)="query.clear()"></tr>
                } @else {
                  <tr
                    uiTableEmpty
                    [columns]="7"
                    icon="clipboard-list"
                    title="Aún no hay asistencias"
                    description="Las sesiones de asistencia que registres aparecerán aquí."
                  ></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel>

    <!-- Session Detail Modal -->
    @if (selectedSession()) {
      <dialog class="modal modal-open">
        <div class="modal-box max-w-3xl">
          <h3 class="font-bold text-lg mb-4">Asistencia - {{ selectedSession()!.date | date: 'fullDate' }}</h3>
          <div uiBadge class="mb-4">
            {{ selectedSession()!.classGroup.name }}
          </div>
          <div class="overflow-x-auto max-h-96">
            <table uiTable density="compact">
              <thead>
                <tr>
                  <th>Estudiante</th>
                  <th>Estado</th>
                  <th>Comentario</th>
                </tr>
              </thead>
              <tbody>
                @for (record of selectedSession()!.records; track record.id) {
                  <tr>
                    <td>
                      {{ record.student.firstName }}
                      {{ record.student.fatherName }}
                    </td>
                    <td>
                      <span uiBadge [tone]="statusTone(record.status)">
                        {{ getStatusLabel(record.status) }}
                      </span>
                    </td>
                    <td class="text-sm text-ink-muted">
                      {{ record.comment || '-' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="modal-action">
            <button uiButton (click)="selectedSession.set(null)">Cerrar</button>
          </div>
        </div>
        <form method="dialog" class="modal-backdrop">
          <button (click)="selectedSession.set(null)">close</button>
        </form>
      </dialog>
    }
  `,
})
export default class CourseAttendance {
  public courseId = input.required<string>();

  #http = inject(HttpClient);
  #modal = inject(Modal);
  #confirmation = inject(Confirmation);
  /** Newest first. */
  protected readonly query = tableQuery({
    sort: { active: 'date', direction: 'desc' },
    filters: { classGroupId: '' },
  });
  public selectedSession = signal<AttendanceSessionType | null>(null);

  public groupsResource = httpResource<{ id: string; name: string }[]>(() => {
    if (!this.courseId()) return undefined;
    return `/api/v1/class-groups/by-course/${this.courseId()}`;
  });

  public sessionsResource = rxResource({
    params: () =>
      toFetchQueryRecord({
        ...this.query.params(),
        courseId: this.courseId(),
        classGroupId: this.query.filters.classGroupId(),
      }),
    stream: ({ params }) => {
      if (!params['courseId']) return of({ data: [] as AttendanceSessionType[], total: 0 });
      return forkJoin({
        total: this.#http.get<number>('/api/v1/attendance/sessions/count', { params }),
        data: this.#http.get<AttendanceSessionType[]>('/api/v1/attendance/sessions', { params }),
      }).pipe(map(({ total, data }) => ({ data: data ?? [], total: total ?? 0 })));
    },
  });
  /** sessions with smooth loading: previous rows stay while the next page / sort / filter loads. */
  protected readonly sessionsList = listState(this.sessionsResource);
  protected readonly total = computed(() => this.sessionsList.rows()?.total ?? 0);
  protected readonly selectedGroupName = computed(
    () => this.groupsResource.value()?.find((g) => g.id === this.query.filters.classGroupId())?.name ?? '',
  );

  getStats(session: AttendanceSessionType) {
    const records = session.records;
    return {
      present: records.filter((r) => r.status === 'PRESENT').length,
      absent: records.filter((r) => r.status === 'ABSENT').length,
      late: records.filter((r) => r.status === 'LATE').length,
      other: records.filter((r) => ['SICK_LEAVE', 'EXCUSED'].includes(r.status)).length,
    };
  }

  getStatusLabel(status: string): string {
    return STATUS_LABELS[status] || status;
  }

  statusTone(status: string): BadgeTone {
    return STATUS_TONES[status] || 'neutral';
  }

  /**
   * The form gets the course's groups once, when it opens. Until they have loaded it would show an
   * empty "Grupo" list, so the button stays disabled and the form doesn't open.
   */
  openForm(session?: AttendanceSessionType) {
    if (!this.groupsResource.hasValue()) return;
    this.#modal
      .open(AttendanceForm, {
        title: session ? 'Editar asistencia' : 'Nueva asistencia',
        size: 'large',
        data: {
          courseId: this.courseId(),
          session,
          groups: this.groupsResource.value(),
        },
      })
      .closed.subscribe((result) => {
        if (result) {
          this.sessionsResource.reload();
        }
      });
  }

  viewSession(session: AttendanceSessionType) {
    this.selectedSession.set(session);
  }

  editSession(session: AttendanceSessionType) {
    this.openForm(session);
  }

  deleteSession(session: AttendanceSessionType) {
    this.#confirmation
      .confirm({
        title: 'Eliminar sesión de asistencia',
        message: '¿Está seguro de eliminar esta sesión de asistencia?',
      })
      .subscribe((confirmed) => {
        if (confirmed) {
          this.#http.delete(`/api/v1/attendance/sessions/${session.id}`).subscribe({
            next: () => {
              this.sessionsResource.reload();
            },
          });
        }
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected readonly rowActions: UiRowAction[] = [
    { id: 'view', label: 'Ver detalles', icon: 'eye' },
    { id: 'edit', label: 'Editar', icon: 'pencil' },
    { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
  ];

  protected onRowAction(action: string, session: AttendanceSessionType): void {
    switch (action) {
      case 'view':
        this.viewSession(session);
        break;
      case 'edit':
        this.editSession(session);
        break;
      case 'delete':
        this.deleteSession(session);
        break;
    }
  }
}
