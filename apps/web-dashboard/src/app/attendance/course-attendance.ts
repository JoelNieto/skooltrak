import {
  Alert,
  Badge,
  Button,
  Confirmation,
  Icon,
  Modal,
  StatusTone,
  Toast,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiNum,
  UiPaginator,
  UiRowAction,
  UiRowActions,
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
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Prisma } from '@generated/prisma';
import { forkJoin, map, of } from 'rxjs';
import { attendanceStatusWord } from '@/shared';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { refusalText } from '../gradebook/refusal-text';
import AttendanceForm from './attendance-form';
import { attendanceDateText } from './attendance-date';
import { ATTENDANCE_TEXTS } from './i18n/attendance.texts';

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

const STATUS_TONES: Record<string, StatusTone> = {
  PRESENT: 'success',
  ABSENT: 'danger',
  LATE: 'warning',
  SICK_LEAVE: 'info',
  EXCUSED: 'neutral',
};

@Component({
  selector: 'app-course-attendance',
  imports: [
    Alert,
    Badge,
    Button,
    FormsModule,
    Icon,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiNum,
    UiPaginator,
    UiRowActions,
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
    <div class="mb-4 flex justify-end">
      <button uiButton variant="primary" [disabled]="!groupsResource.hasValue()" (click)="openForm()">
        <ui-icon name="plus" />
        {{ t('form.newTitle') }}
      </button>
    </div>

    @if (groupsResource.error()) {
      <div uiAlert tone="danger" role="alert" class="mb-4">
        <ui-icon name="circle-alert" />
        <span class="flex-1">{{ t('list.groupsFailed') }}</span>
        <button
          uiButton
          variant="ghost"
          size="sm"
          class="whitespace-nowrap"
          type="button"
          (click)="groupsResource.reload()"
        >
          {{ t('retry') }}
        </button>
      </div>
    }

    <ui-table-panel>
      <ui-table-toolbar [label]="t('list.filter')">
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-field [label]="t('list.group')">
            <select uiSelect [(ngModel)]="query.filters.classGroupId">
              <option value="">{{ t('list.allGroups') }}</option>
              @for (group of groups(); track group.id) {
                <option [value]="group.id">{{ group.name }}</option>
              }
            </select>
          </ui-field>
        </ui-filter-menu>
        <ui-table-count [total]="total()" [one]="t('list.oneSession')" [other]="t('list.manySessions')" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            <ui-filter-chip
              [label]="t('list.groupChip', { name: selectedGroupName() })"
              (remove)="query.filters.classGroupId.set('')"
            />
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">
              {{ t('list.clearFilters') }}
            </button>
          </ng-container>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="sessionsResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="date">{{ t('list.date') }}</th>
            <th uiSortHeader="classGroup">{{ t('list.group') }}</th>
            <th uiNum>{{ t('list.present') }}</th>
            <th uiNum>{{ t('list.absent') }}</th>
            <th uiNum>{{ t('list.late') }}</th>
            <th uiNum>{{ t('list.other') }}</th>
            <th class="w-12">
              <span class="sr-only">{{ t('list.actions') }}</span>
            </th>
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
                      {{ fullDate(session.date) }}
                    </span>
                  </td>
                  <td>
                    <span uiBadge>
                      {{ session.classGroup.name }}
                    </span>
                  </td>
                  <td uiNum>{{ stats.present }}</td>
                  <td uiNum>{{ stats.absent }}</td>
                  <td uiNum>{{ stats.late }}</td>
                  <td uiNum>{{ stats.other }}</td>
                  <td class="text-right">
                    <ui-row-actions
                      [actions]="rowActions()"
                      [label]="t('list.actionsFor', { name: session.classGroup.name })"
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
                    [title]="t('list.emptyTitle')"
                    [description]="t('list.emptyText')"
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
          <h3 class="font-bold text-lg mb-4">{{ t('detail.title', { date: fullDate(selectedSession()!.date) }) }}</h3>
          <div uiBadge class="mb-4">
            {{ selectedSession()!.classGroup.name }}
          </div>
          <div class="overflow-x-auto max-h-96">
            <table uiTable density="compact">
              <thead>
                <tr>
                  <th>{{ t('detail.student') }}</th>
                  <th>{{ t('detail.status') }}</th>
                  <th>{{ t('detail.comment') }}</th>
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
                      <span uiStatus [tone]="statusTone(record.status)">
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
            <button uiButton (click)="selectedSession.set(null)">{{ t('detail.close') }}</button>
          </div>
        </div>
        <form method="dialog" class="modal-backdrop">
          <button (click)="selectedSession.set(null)">{{ t('detail.close') }}</button>
        </form>
      </dialog>
    }
  `,
})
export default class CourseAttendance {
  protected readonly formats = inject(Formats);
  public courseId = input.required<string>();

  #http = inject(HttpClient);
  #modal = inject(Modal);
  #confirmation = inject(Confirmation);
  #toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(ATTENDANCE_TEXTS);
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
  /** The course's groups, or none while loading or failed (reading `value()` in an error state throws). */
  protected readonly groups = computed(() => loaded(this.groupsResource) ?? []);
  /** sessions with smooth loading: previous rows stay while the next page / sort / filter loads. */
  protected readonly sessionsList = listState(this.sessionsResource);
  protected readonly total = computed(() => this.sessionsList.rows()?.total ?? 0);
  protected readonly selectedGroupName = computed(
    () => this.groups().find((g) => g.id === this.query.filters.classGroupId())?.name ?? '',
  );

  protected readonly fullDate = (iso: string) => attendanceDateText(iso, this.formats.current());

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
    return attendanceStatusWord(status, this.i18n.language());
  }

  statusTone(status: string): StatusTone {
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
        title: () => this.t(session ? 'form.editTitle' : 'form.newTitle'),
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
        title: this.t('list.deleteTitle'),
        message: this.t('list.deleteConfirm'),
      })
      .subscribe((confirmed) => {
        if (confirmed) {
          this.#http.delete(`/api/v1/attendance/sessions/${session.id}`).subscribe({
            next: () => {
              this.sessionsResource.reload();
            },
            error: (error) => this.#toast.showError(refusalText(error, this.t('list.deleteFailed'))),
          });
        }
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected readonly rowActions = computed<UiRowAction[]>(() => [
    { id: 'view', label: this.t('list.view'), icon: 'eye' },
    { id: 'edit', label: this.t('list.edit'), icon: 'pencil' },
    { id: 'delete', label: this.t('list.delete'), icon: 'trash-2', tone: 'danger' },
  ]);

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
