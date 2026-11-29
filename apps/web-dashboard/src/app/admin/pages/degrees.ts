import {
  Button,
  Confirmation,
  Icon,
  Modal,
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
import { filter, switchMap } from 'rxjs';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import Store from '../../core/store';
import DegreesForm from '../forms/degrees-form';

type DegreeRow = {
  id: string;
  name: string;
  shortName: string;
  createdAt: string;
  updatedAt: string;
  school: { name: string };
};
@Component({
  selector: 'app-degrees',
  imports: [
    Button,
    DatePipe,
    Icon,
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
      <button uiButton variant="primary" (click)="editDegree()"><ui-icon name="circle-plus" /> Agregar nivel</button>
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar niveles">
        <ui-table-search [query]="query" placeholder="Buscar nivel" />
        <ui-table-count [total]="view.total()" one="nivel" other="niveles" />
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="degrees.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="shortName">Nombre corto</th>
            <th>Escuela</th>
            <th uiSortHeader="createdAt">Fecha de creación</th>
            <th uiSortHeader="updatedAt">Fecha de actualización</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (degreesList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="6" (retry)="degrees.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (degree of view.rows(); track degree.id) {
                <tr>
                  <td>{{ degree.name }}</td>
                  <td>{{ degree.shortName }}</td>
                  <td>{{ degree.school.name }}</td>
                  <td>{{ degree.createdAt | date: 'short' }}</td>
                  <td>{{ degree.updatedAt | date: 'short' }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions"
                      [label]="'Acciones para ' + degree.name"
                      (action)="onRowAction($event, degree)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="6" icon="school" title="Aún no hay niveles"></tr>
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
export default class Degrees {
  #http = inject(HttpClient);
  private store = inject(Store);
  private toast = inject(Toast);
  private modal = inject(Modal);
  private confirmation = inject(Confirmation);

  protected readonly query = tableQuery({ sort: { active: 'createdAt', direction: 'asc' } });

  public degrees = httpResource<DegreeRow[]>(
    () => {
      const schoolId = this.store.currentSchoolId();
      if (!schoolId) return undefined;
      return {
        url: `/api/v1/degrees/by-school`,
        params: toFetchQueryRecord({ schoolId }),
      };
    },
    { defaultValue: [] },
  );
  /** degrees with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly degreesList = listState(this.degrees);
  /** A school has a handful of levels: they come in full and sort, search and page here. */
  protected readonly view = clientRows(this.degreesList.rows, this.query, {
    search: (d) => [d.name, d.shortName],
    sort: {
      name: (d) => d.name,
      shortName: (d) => d.shortName,
      createdAt: (d) => d.createdAt,
      updatedAt: (d) => d.updatedAt,
    },
  });

  public editDegree(degree?: DegreeRow) {
    this.modal
      .open(DegreesForm, {
        title: degree ? 'Editar Nivel' : 'Agregar Nivel',
        size: 'large',
        data: {
          degree,
        },
      })
      .closed.subscribe(() => {
        this.degrees.reload();
      });
  }

  public deleteDegree(degree: DegreeRow) {
    this.confirmation
      .confirm({
        title: 'Eliminar Nivel',
        message: `¿Estás seguro de eliminar el nivel ${degree.name}?`,
      })
      .pipe(
        filter((confirmed: boolean) => confirmed === true),
        switchMap(() => this.#http.delete(`/api/v1/degrees/${degree.id}`)),
      )
      .subscribe({
        next: () => {
          this.degrees.reload();
          this.toast.showSuccess('Nivel eliminado correctamente');
        },
        error: (error) => {
          console.error(error);
          this.toast.showError('Error al eliminar el nivel');
        },
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected readonly rowActions: UiRowAction[] = [
    { id: 'edit', label: 'Editar', icon: 'pencil' },
    { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
  ];

  protected onRowAction(action: string, degree: DegreeRow): void {
    switch (action) {
      case 'edit':
        this.editDegree(degree);
        break;
      case 'delete':
        this.deleteDegree(degree);
        break;
    }
  }
}
