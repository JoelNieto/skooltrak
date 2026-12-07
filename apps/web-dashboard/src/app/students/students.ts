import {
  Badge,
  StatusTone,
  Breadcrumbs,
  Button,
  Confirmation,
  Icon,
  Toast,
  UiPaginator,
  UiRowAction,
  UiRowActions,
  UiSortHeader,
  UiStatus,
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
import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { $Enums } from '@generated/prisma';
import { filter, of, switchMap } from 'rxjs';
import Auth from '../auth/auth';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';

const ENROLLMENT_STATUS_LABELS: Record<$Enums.EnrollmentStatus, string> = {
  ACTIVE: 'Activo',
  CANDIDATE: 'Candidato',
  RETIRED: 'Retirado',
};

const ENROLLMENT_STATUS_TONES: Record<$Enums.EnrollmentStatus, StatusTone> = {
  ACTIVE: 'success',
  CANDIDATE: 'warning',
  RETIRED: 'neutral',
};

type StudentRow = {
  id: string;
  name: string;
  preferredName?: string | null;
  studentCode?: string;
  email?: string;
  documentId?: string;
  enrollmentStatus?: $Enums.EnrollmentStatus;
  classGroupId?: string;
  classGroup?: { name: string };
  user?: { emailVerified?: boolean };
  createdAt?: string;
};

@Component({
  imports: [
    Badge,
    Breadcrumbs,
    Button,
    DatePipe,
    Icon,
    RouterLink,
    UiPaginator,
    UiRowActions,
    UiSortHeader,
    UiStatus,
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
    <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: 'Alumnos' }]" />
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">Alumnos</h1>
      <div class="flex flex-wrap items-center gap-2">
        @if (auth.hasPermission('MANAGE_PROFILE_PHOTOS')) {
          <a uiButton variant="ghost" routerLink="/photo-proposals">
            <ui-icon name="image" class="text-base" /> Propuestas de foto
          </a>
        }
        @if (auth.hasPermission('MANAGE_STUDENTS') || auth.hasPermission('VIEW_STUDENT_HEALTH')) {
          <a uiButton variant="ghost" routerLink="/change-requests">
            <ui-icon name="clipboard-list" class="text-base" /> Solicitudes de cambio
          </a>
        }
        <a uiButton variant="primary" routerLink="/students/new">
          <ui-icon name="circle-plus" class="text-base" /> Agregar alumno
        </a>
      </div>
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar alumnos">
        <ui-table-search [query]="query" placeholder="Buscar por nombre, documento o correo" />
        <ui-table-count [total]="total()" one="alumno" other="alumnos" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="students.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th>Correo</th>
            <th uiSortHeader="documentId">Documento</th>
            <th uiSortHeader="enrollmentStatus">Estado</th>
            <th uiSortHeader="classGroup">Grupo</th>
            <th uiSortHeader="createdAt">Fecha de creación</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (studentsList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="7"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="7" (retry)="students.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (student of studentsList.rows()?.data; track student.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/students', student.id]" class="link link-hover">{{ student.name }}</a>
                    @if (student.preferredName) {
                      <span class="block text-xs text-ink-muted">Le dicen “{{ student.preferredName }}”</span>
                    }
                  </td>
                  <td>
                    <div class="flex items-center gap-2">
                      {{ student.email }}
                      @if (student.user?.emailVerified) {
                        <span uiStatus tone="success" title="Verificado">Verificado</span>
                      } @else {
                        <span uiStatus tone="warning" title="Pendiente de verificación">Sin verificar</span>
                      }
                    </div>
                  </td>
                  <td>{{ student.documentId }}</td>
                  <td>
                    <span uiStatus [tone]="enrollmentTone(student.enrollmentStatus ?? 'ACTIVE')">
                      {{ getStatusLabel(student.enrollmentStatus ?? 'ACTIVE') }}
                    </span>
                  </td>
                  <td>
                    @if (student.classGroup) {
                      <a uiBadge tone="action" size="sm" [routerLink]="['/groups', student.classGroupId]">
                        {{ student.classGroup.name }}
                      </a>
                    } @else {
                      <span class="text-ink-subtle">-</span>
                    }
                  </td>
                  <td>{{ student.createdAt | date: 'short' }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions(student)"
                      [label]="'Acciones para ' + student.name"
                      (action)="onRowAction($event, student)"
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
                    icon="users"
                    title="Aún no hay estudiantes"
                    description="Agrégalos uno por uno o impórtalos desde un CSV."
                  ></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel>
  `,
})
export default class Students {
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  private confirmation = inject(Confirmation);
  protected readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' } });
  public auth = inject(Auth);
  public total = computed(() => this.studentsList.rows()?.meta?.total ?? 0);

  public students = httpResource<PaginatedResponse<StudentRow>>(() => ({
    url: '/api/v1/students',
    params: toFetchQueryRecord(this.query.params()),
  }));
  /** students with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly studentsList = listState(this.students);

  getStatusLabel(status: $Enums.EnrollmentStatus): string {
    return ENROLLMENT_STATUS_LABELS[status] || status;
  }

  enrollmentTone(status: $Enums.EnrollmentStatus): StatusTone {
    return ENROLLMENT_STATUS_TONES[status] || 'neutral';
  }

  public resendInvitationForStudent(student: { email?: string }) {
    if (student?.email) {
      this.resendInvitation(student.email);
    }
  }

  public resendInvitation(email: string) {
    this.http.post('/api/v1/auth/resend-invitation', { email }).subscribe({
      next: () => {
        this.toasts.showSuccess('Invitación reenviada');
        this.students.reload();
      },
      error: (err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Error al reenviar invitación';
        this.toasts.showError(msg);
      },
    });
  }

  public deleteStudent(student: { id?: string; name?: string }) {
    if (!student?.id) return;
    this.confirmation
      .confirm({
        title: 'Eliminar Alumno',
        message: `¿Estás seguro de eliminar al alumno ${student.name ?? 'este alumno'}?`,
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
      })
      .pipe(
        filter((confirmed: boolean) => confirmed === true),
        switchMap(() => {
          if (!student.id) return of(null);
          return this.http.delete(`/api/v1/students/${student.id}`);
        }),
      )
      .subscribe({
        next: () => {
          this.students.reload();
          this.toasts.showSuccess('Alumno eliminado correctamente');
        },
        error: (error) => {
          console.error(error);
          this.toasts.showError('Error al eliminar el alumno');
        },
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(student: StudentRow): UiRowAction[] {
    return [
      { id: 'view', label: 'Ver', icon: 'eye', link: ['/students', student.id] },
      {
        id: 'edit',
        label: 'Editar',
        icon: 'pencil',
        link: ['/students', student.id, 'edit'],
        hidden: !this.auth.hasPermission('MANAGE_STUDENTS'),
      },
      {
        id: 'resend',
        label: 'Reenviar invitación',
        icon: 'mail',
        hidden: !(student.user && !student.user.emailVerified),
      },
      {
        id: 'delete',
        label: 'Eliminar',
        icon: 'trash-2',
        tone: 'danger',
        hidden: !this.auth.hasPermission('MANAGE_STUDENTS'),
      },
    ];
  }

  protected onRowAction(action: string, student: StudentRow): void {
    switch (action) {
      case 'resend':
        this.resendInvitationForStudent(student);
        break;
      case 'delete':
        this.deleteStudent(student);
        break;
    }
  }
}
