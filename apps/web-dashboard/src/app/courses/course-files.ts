import {
  Badge,
  Button,
  Icon,
  Modal,
  Toast,
  UiNum,
  UiPaginator,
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
import { Component, computed, inject, input } from '@angular/core';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import CourseFileUploadForm from './course-file-upload-form';

type CourseFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  updatedAt: string;
  access?: 'VIEW' | 'EDIT' | null;
};

@Component({
  selector: 'app-course-files',
  imports: [
    Badge,
    Button,
    DatePipe,
    Icon,
    UiNum,
    UiPaginator,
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
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar archivos">
        <ui-table-search [query]="query" placeholder="Buscar por nombre" />
        <ui-table-count [total]="total()" one="archivo" other="archivos" />
        @if (!readOnly()) {
          <button uiToolbarEnd uiButton variant="primary" size="sm" (click)="openUploadModal()">
            <ui-icon name="file-up" class="text-base" />
            Subir archivos
          </button>
        }
      </ui-table-toolbar>
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="filesResource.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="mimeType">Tipo</th>
            <th uiSortHeader="size" uiNum>Tamaño</th>
            <th>Acceso</th>
            <th uiSortHeader="updatedAt">Actualizado</th>
            <th class="w-12"><span class="sr-only">Abrir</span></th>
          </tr>
        </thead>
        @switch (filesList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="6"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="6" (retry)="filesResource.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (file of filesList.rows()?.data; track file.id) {
                <tr>
                  <td class="font-medium">{{ file.name }}</td>
                  <td class="text-ink-muted">{{ file.mimeType }}</td>
                  <td uiNum class="text-ink-muted">{{ formatBytes(file.size ?? 0) }}</td>
                  <td>
                    @if (file.access) {
                      <span uiStatus [tone]="file.access === 'EDIT' ? 'success' : 'info'">
                        {{ file.access === 'EDIT' ? 'Editar' : 'Ver' }}
                      </span>
                    } @else {
                      <span class="text-ink-muted">-</span>
                    }
                  </td>
                  <td class="text-ink-muted">
                    {{ file.updatedAt | date: 'short' }}
                  </td>
                  <td class="text-right">
                    @if (file.access) {
                      <button
                        uiButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        type="button"
                        [attr.aria-label]="'Abrir ' + file.name"
                        (click)="openFile(file.id)"
                      >
                        <ui-icon name="external-link" class="text-base" />
                      </button>
                    }
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="6" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="6" icon="folder-open" title="Aún no hay archivos en este curso">
                    @if (!readOnly()) {
                      <button uiButton size="sm" (click)="openUploadModal()">Subir archivos</button>
                    }
                  </tr>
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
export default class CourseFiles {
  #http = inject(HttpClient);
  #modal = inject(Modal);
  #toast = inject(Toast);
  public courseId = input.required<string>();
  /** A homeroom teacher's read-only view (BR-ACA-001.16): no uploads. */
  public readOnly = input(false);
  /** Newest first. */
  protected readonly query = tableQuery({ sort: { active: 'updatedAt', direction: 'desc' } });

  public filesResource = httpResource<PaginatedResponse<CourseFile>>(() => ({
    url: '/api/v1/files/for-course',
    params: toFetchQueryRecord({ ...this.query.params(), courseId: this.courseId() }),
  }));

  /** files with smooth loading: rows stay while a search or reload is in flight. */
  protected readonly filesList = listState(this.filesResource);
  protected readonly total = computed(() => this.filesList.rows()?.meta.total ?? 0);

  openFile(fileId: string) {
    this.#http.post<{ downloadUrl: string }>('/api/v1/files/download-url', { fileId }).subscribe({
      next: (result) => {
        const url = result?.downloadUrl;
        if (url) {
          window.open(url, '_blank');
        }
      },
      error: () => {
        this.#toast.showError('Error al abrir el archivo');
      },
    });
  }

  openUploadModal() {
    this.#modal
      .open(CourseFileUploadForm, {
        title: 'Subir archivo',
        size: 'small',
        data: { courseId: this.courseId() },
      })
      .closed.subscribe((result) => {
        const typedResult = result as { created?: boolean } | undefined;
        if (typedResult?.created) {
          this.filesResource.reload();
        }
      });
  }

  formatBytes(bytes: number) {
    if (bytes === 0) {
      return '0 B';
    }
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const value = bytes / Math.pow(k, i);
    return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${sizes[i]}`;
  }
}
