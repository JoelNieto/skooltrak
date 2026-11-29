import {
  Badge,
  Breadcrumbs,
  Button,
  Confirmation,
  Icon,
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
  listState,
  tableQuery,
} from '#/ui';
import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Prisma } from '@generated/prisma';
import { catchError, filter, of, switchMap } from 'rxjs';
import Auth from '../auth/auth';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import Store from '../core/store';

type Teacher = Prisma.TeacherGetPayload<{ include: { user: true } }> & {
  name: string;
  initials: string;
  user: { id: string; email: string; color: string | null; initials: string; emailVerified: boolean | null };
};

@Component({
  selector: 'app-teachers',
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
    <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: 'Docentes' }]" />
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">Docentes</h1>
      @if (auth.hasPermission('MANAGE_TEACHERS')) {
        <a uiButton variant="primary" routerLink="/teachers/new">
          <ui-icon name="circle-plus" class="text-base" /> Agregar docente
        </a>
      }
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar docentes">
        <ui-table-search [query]="query" placeholder="Buscar por nombre o correo" />
        <ui-table-count [total]="total()" one="docente" other="docentes" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="teachers.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="createdAt">Creado</th>
            <th uiSortHeader="updatedAt">Actualizado</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (teachersList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="4"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="4" (retry)="teachers.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (teacher of teachersList.rows()?.data; track teacher.id) {
                <tr>
                  <td>
                    <div class="flex gap-2 items-center cursor-pointer" [routerLink]="['/teachers', teacher.id]">
                      <div class="avatar avatar-placeholder">
                        @if (avatarUrlFor(teacher)) {
                          <div class="w-8 rounded-full overflow-hidden">
                            <img
                              [src]="avatarUrlFor(teacher)!"
                              [alt]="teacher.name"
                              class="w-full h-full object-cover"
                            />
                          </div>
                        } @else {
                          <div class="text-white w-8 rounded-full" [style.background]="teacher.user?.color">
                            <span class="text-sm">{{ teacher.initials }}</span>
                          </div>
                        }
                      </div>
                      <div class="flex flex-col">
                        <div class="flex items-center gap-2">
                          {{ teacher.name }}
                          @if (teacher.user?.emailVerified) {
                            <span uiBadge tone="success" size="sm" class="gap-1">
                              <ui-icon name="circle-check" class="text-sm!" />
                              Verificado
                            </span>
                          } @else {
                            <span uiBadge tone="warning" size="sm" class="gap-1">
                              <ui-icon name="clock" class="text-sm!" />
                              Pendiente
                            </span>
                          }
                        </div>
                        <span class="text-sm text-ink-subtle">{{ teacher.user?.email }}</span>
                      </div>
                    </div>
                  </td>
                  <td>{{ teacher.createdAt | date: 'short' }}</td>
                  <td>{{ teacher.updatedAt | date: 'short' }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions(teacher)"
                      [label]="'Acciones para ' + teacher.name"
                      (action)="onRowAction($event, teacher)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="4" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="4" icon="users" title="Aún no hay docentes"></tr>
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
export default class Teachers {
  public store = inject(Store);
  private http = inject(HttpClient);
  public auth = inject(Auth);
  #confirmation = inject(Confirmation);
  #toasts = inject(Toast);
  protected readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' } });
  total = computed(() => this.teachersList.rows()?.meta.total ?? 0);

  public teachers = httpResource<PaginatedResponse<Teacher>>(() => ({
    url: '/api/v1/teachers',
    params: toFetchQueryRecord(this.query.params()),
  }));
  /** teachers with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly teachersList = listState(this.teachers);

  public avatarMap = httpResource<Record<string, string | null>>(
    () => {
      const ids = (this.teachersList.rows()?.data ?? []).map((t) => t.user?.id).filter((id): id is string => !!id);
      if (!ids.length) return undefined;
      return { method: 'POST', url: '/api/v1/users/avatar-urls', body: { userIds: ids } };
    },
    { defaultValue: {} },
  );

  public avatarUrlFor(teacher: Teacher): string | null {
    const id = teacher.user?.id;
    if (!id) return null;
    return this.avatarMap.value()?.[id] ?? null;
  }

  public resendInvitationForTeacher(teacher: { user?: { email?: string } | null }) {
    if (teacher.user?.email) {
      this.resendInvitation(teacher.user.email);
    }
  }

  public resendInvitation(email: string) {
    this.http.post('/api/v1/auth/resend-invitation', { email }).subscribe({
      next: () => {
        this.#toasts.showSuccess('Invitación reenviada');
        this.teachers.reload();
      },
      error: (err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Error al reenviar invitación';
        this.#toasts.showError(msg);
      },
    });
  }

  public deleteTeacher(teacher: { id?: string }) {
    this.#confirmation
      .confirm({
        title: 'Eliminar Profesor',
        message: '¿Estás seguro de eliminar este profesor?',
      })
      .pipe(
        filter((result) => result),
        switchMap(() => {
          if (!teacher.id) return of(null);
          return this.http.delete(`/api/v1/teachers/${teacher.id}`);
        }),
        catchError((error) => {
          console.error(error);
          this.#toasts.showError('Error al eliminar el profesor');
          return of(null);
        }),
      )
      .subscribe(() => {
        this.#toasts.showSuccess('Profesor eliminado correctamente');
        this.teachers.reload();
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(teacher: Teacher): UiRowAction[] {
    return [
      { id: 'view', label: 'Ver', icon: 'eye', link: ['/teachers', teacher.id] },
      {
        id: 'edit',
        label: 'Editar',
        icon: 'pencil',
        link: ['/teachers', teacher.id, 'edit'],
        hidden: !this.auth.hasPermission('MANAGE_TEACHERS'),
      },
      {
        id: 'resend',
        label: 'Reenviar invitación',
        icon: 'mail',
        hidden: !(this.auth.hasPermission('MANAGE_TEACHERS') && teacher.user && !teacher.user.emailVerified),
      },
      {
        id: 'delete',
        label: 'Eliminar',
        icon: 'trash-2',
        tone: 'danger',
        hidden: !this.auth.hasPermission('MANAGE_TEACHERS'),
      },
    ];
  }

  protected onRowAction(action: string, teacher: Teacher): void {
    switch (action) {
      case 'resend':
        this.resendInvitationForTeacher(teacher);
        break;
      case 'delete':
        this.deleteTeacher(teacher);
        break;
    }
  }
}
