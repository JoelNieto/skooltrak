import {
  AppDatePipe,
  Badge,
  Breadcrumbs,
  Button,
  Confirmation,
  Modal,
  Toast,
  UiPaginator,
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import { ChangeRequestReject } from './change-request-reject';
import {
  applyConflict,
  diffRows,
  errorMessage,
  householdWarning,
  REVIEWED_MESSAGE,
  ReviewItem,
  SECTION_LABELS,
  staleMessage,
} from './change-request';

/**
 * The change requests guardians sent, as the caller may review them (PPL-002 FR .13): each one shows what the record
 * holds now against what was asked, the household-wide warning, and *Aplicar* / *Rechazar*. Applying a request whose
 * fields changed since it was sent asks for a confirmation first. The route is for `MANAGE_STUDENTS` and
 * `VIEW_STUDENT_HEALTH`; the server returns only the sections the caller may review.
 */
@Component({
  imports: [AppDatePipe, Badge, Breadcrumbs, Button, RouterLink, UiPaginator],
  template: `
    <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: 'Alumnos', link: '/students' }, { label: 'Solicitudes de cambio' }]" />
    <div class="mb-4 mt-4">
      <h1 class="text-2xl font-semibold">Solicitudes de cambio</h1>
      <p class="text-sm text-ink-muted">
        Los acudientes piden cambiar los datos de sus hijos. Al aplicar una solicitud, los datos se guardan como si los hubieras editado tú.
      </p>
    </div>

    @switch (list.phase()) {
      @case ('skeleton') {
        <p class="text-ink-muted" aria-busy="true">Cargando solicitudes…</p>
      }
      @case ('error') {
        <div class="flex items-center gap-3" role="alert">
          <span>No se pudieron cargar las solicitudes.</span>
          <button uiButton size="sm" type="button" (click)="requests.reload()">Reintentar</button>
        </div>
      }
      @case ('ready') {
        <ul class="flex flex-col gap-4" aria-label="Solicitudes abiertas">
          @for (item of list.rows()?.data; track item.id) {
            <li class="flex flex-col gap-4 rounded-lg border border-line bg-surface-0 p-4" [attr.data-testid]="'request-' + item.id">
              <div class="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div class="min-w-0">
                  <p class="font-semibold">
                    <a [routerLink]="['/students', item.student.id]" class="link link-hover">{{ item.student.name }}</a>
                    <span class="font-normal text-ink-muted"> · {{ sectionLabel(item) }}</span>
                  </p>
                  <p class="text-sm text-ink-muted">Pedido por {{ item.guardian.name }} · {{ item.createdAt | appDate: 'dateTime' }}</p>
                </div>
                @if (item.staleFields.length) {
                  <span uiBadge tone="warning" size="sm" data-testid="stale-badge">Cambió desde que se envió</span>
                }
              </div>

              @if (item.note; as note) {
                <p class="rounded-md bg-surface-2 p-3 text-sm" data-testid="request-note"><span class="font-medium">Nota:</span> {{ note }}</p>
              }

              <div class="flex flex-col divide-y divide-line text-sm" role="table" aria-label="Valores actuales y solicitados">
                <div class="hidden gap-4 py-2 font-medium text-ink-muted sm:grid sm:grid-cols-[10rem_1fr_1fr]" role="row">
                  <span role="columnheader">Dato</span>
                  <span role="columnheader">Ahora</span>
                  <span role="columnheader">Solicitado</span>
                </div>
                @for (row of diff(item); track row.field) {
                  <div class="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[10rem_1fr_1fr] sm:gap-4" role="row" [attr.data-testid]="'diff-' + row.field">
                    <span class="font-medium text-ink-strong" role="rowheader">{{ row.label }}</span>
                    <span role="cell" [class.text-warning]="row.stale">
                      <span class="text-xs text-ink-subtle sm:hidden">Ahora: </span>
                      @for (line of row.current; track $index) {
                        <span class="block">{{ line }}</span>
                      }
                    </span>
                    <span role="cell" class="font-medium text-ink-strong">
                      <span class="text-xs font-normal text-ink-subtle sm:hidden">Solicitado: </span>
                      @for (line of row.proposed; track $index) {
                        <span class="block">{{ line }}</span>
                      }
                    </span>
                  </div>
                }
              </div>

              @if (warning(item); as text) {
                <p class="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm" role="note" data-testid="household-warning">{{ text }}</p>
              }

              <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button uiButton variant="ghost" type="button" class="min-h-11" [disabled]="busyId() === item.id" (click)="reject(item)">Rechazar</button>
                <button uiButton variant="primary" type="button" class="min-h-11" [loading]="busyId() === item.id" (click)="apply(item)">Aplicar</button>
              </div>
            </li>
          } @empty {
            <li class="rounded-lg border border-dashed border-line p-8 text-center text-ink-muted">No hay solicitudes de cambio pendientes.</li>
          }
        </ul>
        <ui-paginator [query]="query" [total]="total()" />
      }
    }
  `,
})
export default class ChangeRequestReview {
  protected readonly formats = inject(Formats);
  private readonly http = inject(HttpClient);
  private readonly toasts = inject(Toast);
  private readonly modal = inject(Modal);
  private readonly confirmation = inject(Confirmation);

  protected readonly query = tableQuery({ sort: { active: 'createdAt', direction: 'asc' } });
  protected readonly requests = httpResource<PaginatedResponse<ReviewItem>>(() => ({
    url: '/api/v1/change-requests',
    params: { ...toFetchQueryRecord(this.query.params()), status: 'open' },
  }));
  protected readonly list = listState(this.requests);
  protected readonly total = computed(() => this.list.rows()?.meta?.total ?? 0);
  protected readonly busyId = signal('');

  protected sectionLabel(item: ReviewItem): string {
    return SECTION_LABELS[item.section];
  }

  protected diff(item: ReviewItem) {
    return diffRows(item, this.formats.current());
  }

  protected warning(item: ReviewItem): string | null {
    return item.section === 'HOUSEHOLD' ? householdWarning(item.household) : null;
  }

  protected async apply(item: ReviewItem): Promise<void> {
    await this.review(item, 'apply', {}, `Aplicamos la solicitud de ${item.student.name}`);
  }

  protected reject(item: ReviewItem): void {
    this.modal
      .open<string | null, ChangeRequestReject>(ChangeRequestReject, { title: `Rechazar la solicitud de ${item.student.name}`, size: 'small' })
      .closed.subscribe((reason) => {
        if (reason === null || reason === undefined) return;
        void this.review(item, 'reject', { reason }, 'Solicitud rechazada');
      });
  }

  private async review(item: ReviewItem, action: 'apply' | 'reject', body: object, done: string): Promise<void> {
    this.busyId.set(item.id);
    try {
      await firstValueFrom(this.http.post(`/api/v1/change-requests/${item.id}/${action}`, body));
      this.toasts.showSuccess(done);
    } catch (error: unknown) {
      const conflict = action === 'apply' ? applyConflict(error, this.formats.current()) : null;
      if (conflict?.kind === 'stale') {
        await this.confirmStale(item, staleMessage(item.section, conflict.rows));
        return;
      }
      this.toasts.showError((error as { status?: number })?.status === 409 ? REVIEWED_MESSAGE : errorMessage(error, 'No se pudo revisar la solicitud'));
    } finally {
      this.busyId.set('');
      this.requests.reload();
    }
  }

  /** The record changed since the request was sent: apply only once the reviewer has seen both values and confirms (BR .6). */
  private async confirmStale(item: ReviewItem, message: string): Promise<void> {
    const confirmed = await firstValueFrom(
      this.confirmation.confirm({ title: 'Los datos cambiaron', message, confirmText: 'Aplicar de todos modos', severity: 'warning' }),
    );
    if (!confirmed) return;
    await this.review(item, 'apply', { confirm: true }, `Aplicamos la solicitud de ${item.student.name}`);
  }
}
