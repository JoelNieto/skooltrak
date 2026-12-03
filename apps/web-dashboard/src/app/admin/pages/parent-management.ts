import {
  Badge,
  Breadcrumbs,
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
  UiPaginator,
  listState,
  tableQuery,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import { PaginatedResponse } from '../../core/pagination-meta';

/** A row of `GET /api/v1/parents`: contact details and the students the parent is linked to. */
export type ParentRow = {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  /** Whether the parent has signed in to Skooltrak (their profile is linked to a user). */
  hasAccount: boolean;
  students: Array<{ id: string; name: string; classGroup: { id: string; name: string } | null }>;
};

/**
 * The organization's parent directory, for staff holding VIEW_PARENTS (admins, teachers, office
 * staff). Shown inside Administración and, with `standalone`, as its own page at /parents.
 */
@Component({
  selector: 'app-parent-management',
  imports: [
    Badge,
    Breadcrumbs,
    RouterLink,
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
  template: `
    @if (standalone()) {
      <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: 'Padres y acudientes' }]" />
      <h1 class="mb-4 text-2xl font-semibold">Padres y acudientes</h1>
    }
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar padres y acudientes">
        <ui-table-search [query]="query" placeholder="Buscar por nombre, correo, teléfono o alumno" />
        <ui-table-count [total]="total()" one="padre o acudiente" other="padres y acudientes" />
      </ui-table-toolbar>
      <div class="overflow-x-auto">
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="parents.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="name">Nombre</th>
              <th uiSortHeader="relationship">Parentesco</th>
              <th>Teléfono</th>
              <th uiSortHeader="email">Correo</th>
              <th>Alumnos vinculados</th>
              <th>Cuenta</th>
            </tr>
          </thead>
          @switch (parentsList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="6" (retry)="parents.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (parent of parentsList.rows()?.data; track parent.id) {
                  <tr>
                    <td class="font-medium text-ink-strong">{{ parent.name }}</td>
                    <td>{{ parent.relationship || '-' }}</td>
                    <td>
                      @if (parent.phone) {
                        <a class="link link-hover" [href]="'tel:' + parent.phone">{{ parent.phone }}</a>
                      } @else {
                        <span class="text-ink-subtle">-</span>
                      }
                    </td>
                    <td>
                      @if (parent.email) {
                        <a class="link link-hover" [href]="'mailto:' + parent.email">{{ parent.email }}</a>
                      } @else {
                        <span class="text-ink-subtle">-</span>
                      }
                    </td>
                    <td>
                      <div class="flex flex-wrap gap-1">
                        @for (student of parent.students; track student.id) {
                          <a
                            uiBadge
                            tone="action"
                            size="sm"
                            [routerLink]="['/students', student.id]"
                            [title]="student.classGroup?.name ?? 'Sin grupo asignado'"
                          >
                            {{ student.name }}
                          </a>
                        } @empty {
                          <span class="text-ink-subtle">Sin alumnos</span>
                        }
                      </div>
                    </td>
                    <td>
                      @if (parent.hasAccount) {
                        <span uiBadge tone="success" size="sm">Activo</span>
                      } @else {
                        <span uiBadge tone="neutral" size="sm" title="Aún no ha ingresado a Skooltrak">
                          Sin cuenta
                        </span>
                      }
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                  } @else {
                    <tr
                      uiTableEmpty
                      [columns]="6"
                      icon="users-round"
                      title="Aún no hay padres ni acudientes"
                      description="Aparecen aquí cuando se vinculan a un alumno, con su código de matrícula o desde la carga masiva."
                    ></tr>
                  }
                }
              </tbody>
            }
          }
        </table>
      </div>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel>
  `,
})
export default class ParentManagement {
  /** Show the page's own breadcrumbs and title (the /parents route; Administración has its own header). */
  public readonly standalone = input(false);

  protected readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' } });

  public parents = httpResource<PaginatedResponse<ParentRow>>(() => ({
    url: '/api/v1/parents',
    params: toFetchQueryRecord(this.query.params()),
  }));
  /** Previous rows stay while the next page / sort / search loads. */
  protected readonly parentsList = listState(this.parents);
  public total = computed(() => this.parentsList.rows()?.meta?.total ?? 0);
}
