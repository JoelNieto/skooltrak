import {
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
  clientRows,
  listState,
  tableQuery,
} from '#/ui';
import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';

type SchoolRow = {
  id: string;
  name: string;
  shortName?: string;
  city?: string | null;
  email?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  createdAt?: string;
};

@Component({
  selector: 'app-schools',
  imports: [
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
    <div class="mb-4 flex justify-end">
      <a uiButton variant="primary" routerLink="/schools/new">
        <ui-icon name="circle-plus" class="text-base" /> Agregar colegio
      </a>
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar colegios">
        <ui-table-search [query]="query" placeholder="Buscar por nombre o ciudad" />
        <ui-table-count [total]="view.total()" one="colegio" other="colegios" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="schools.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Colegio</th>
            <th uiSortHeader="shortName">Abreviatura</th>
            <th uiSortHeader="city">Ciudad</th>
            <th>Email</th>
            <th>Teléfono</th>
            <th uiSortHeader="createdAt">Creado</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (schoolsList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="7"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="7" (retry)="schools.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (school of view.rows(); track school.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/schools', school.id]" class="flex items-center gap-3 hover:opacity-80">
                      <div
                        class="min-w-10 max-w-16 min-h-8 max-h-12 rounded-lg border border-line flex items-center justify-center overflow-hidden bg-surface-0 shrink-0"
                      >
                        @if (school.logoUrl) {
                          <img [src]="school.logoUrl" [alt]="school.name" class="w-full h-auto object-contain" />
                        } @else {
                          <ui-icon name="school" class="text-xl text-ink-subtle" />
                        }
                      </div>
                      <span class="link link-hover font-medium">{{ school.name }}</span>
                    </a>
                  </td>
                  <td>{{ school.shortName }}</td>
                  <td>{{ school.city || '-' }}</td>
                  <td>{{ school.email || '-' }}</td>
                  <td>{{ school.phone || '-' }}</td>
                  <td>{{ school.createdAt | date: 'short' }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions(school)"
                      [label]="'Acciones para ' + school.name"
                      (action)="onRowAction($event, school)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="7" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="7" icon="school" title="Aún no hay colegios"></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="view.total()" />
    </ui-table-panel>
  `,
})
export default class Schools {
  #http = inject(HttpClient);
  #confirmation = inject(Confirmation);
  #toast = inject(Toast);
  protected readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' } });

  public schools = httpResource<SchoolRow[]>(() => '/api/v1/schools', { defaultValue: [] });
  /** schools with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly schoolsList = listState(this.schools);
  /** The organization's schools come in full; search, sort and pages apply here. */
  protected readonly view = clientRows(this.schoolsList.rows, this.query, {
    search: (s) => [s.name, s.shortName, s.city],
    sort: {
      name: (s) => s.name,
      shortName: (s) => s.shortName,
      city: (s) => s.city,
      createdAt: (s) => s.createdAt,
    },
  });

  public deleteSchool(school: SchoolRow) {
    this.#confirmation
      .confirm({
        title: 'Eliminar Colegio',
        message: `¿Estás seguro de eliminar el colegio ${school.name}?`,
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
      })
      .pipe(
        filter((confirmed: boolean) => confirmed === true),
        switchMap(() => this.#http.delete(`/api/v1/schools/${school.id}`)),
      )
      .subscribe({
        next: () => {
          this.schools.reload();
          this.#toast.showSuccess('Colegio eliminado correctamente');
        },
        error: (error) => {
          console.error(error);
          this.#toast.showError('Error al eliminar el colegio');
        },
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(school: SchoolRow): UiRowAction[] {
    return [
      { id: 'view', label: 'Ver', icon: 'eye', link: ['/schools', school.id] },
      { id: 'edit', label: 'Editar', icon: 'pencil', link: ['/schools', school.id, 'edit'] },
      { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onRowAction(action: string, school: SchoolRow): void {
    switch (action) {
      case 'delete':
        this.deleteSchool(school);
        break;
    }
  }
}
