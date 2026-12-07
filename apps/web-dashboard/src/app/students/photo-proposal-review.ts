import { Breadcrumbs, Button, Modal, Toast, UiPaginator, listState, tableQuery } from '#/ui';
import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import { PersonPhoto } from '../core/person-photo';
import { PhotoProposal, rejectBody } from './photo-proposal';
import { PhotoProposalReject } from './photo-proposal-reject';

/** One row of `GET /photo-proposals` (PPL-001 FR .11). */
export interface ProposalReviewItem extends PhotoProposal {
  student: { id: string; name: string };
  guardian: { id: string; name: string };
  currentPhotoUrl: string | null;
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

/** The pending photo proposals of the school, each beside the student's current photo (route guarded by `MANAGE_PROFILE_PHOTOS`). */
@Component({
  imports: [Breadcrumbs, Button, DatePipe, PersonPhoto, RouterLink, UiPaginator],
  template: `
    <ui-breadcrumbs
      [items]="[{ label: 'Inicio', link: '/' }, { label: 'Alumnos', link: '/students' }, { label: 'Propuestas de foto' }]"
    />
    <div class="mb-4 mt-4">
      <h1 class="text-2xl font-semibold">Propuestas de foto</h1>
      <p class="text-sm text-ink-muted">
        Los acudientes proponen una foto para su hijo. Al aprobarla, pasa a ser la foto oficial del estudiante.
      </p>
    </div>

    @switch (list.phase()) {
      @case ('skeleton') {
        <p class="text-ink-muted" aria-busy="true">Cargando propuestas…</p>
      }
      @case ('error') {
        <div class="flex items-center gap-3" role="alert">
          <span>No se pudieron cargar las propuestas.</span>
          <button uiButton size="sm" type="button" (click)="proposals.reload()">Reintentar</button>
        </div>
      }
      @case ('ready') {
        <ul class="flex flex-col gap-4" aria-label="Propuestas pendientes">
          @for (item of list.rows()?.data; track item.id) {
            <li class="rounded-lg border border-line bg-surface-0 p-4" [attr.data-testid]="'proposal-' + item.id">
              <div class="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div class="flex items-center gap-6">
                  <figure class="flex flex-col items-center gap-1">
                    <app-person-photo [url]="item.currentPhotoUrl" [name]="'Foto actual de ' + item.student.name" [initials]="initialsOf(item.student.name)" size="lg" />
                    <figcaption class="text-xs text-ink-subtle">{{ item.currentPhotoUrl ? 'Foto actual' : 'Sin foto' }}</figcaption>
                  </figure>
                  <figure class="flex flex-col items-center gap-1">
                    <app-person-photo [url]="item.previewUrl" [name]="'Foto propuesta para ' + item.student.name" [initials]="initialsOf(item.student.name)" size="lg" />
                    <figcaption class="text-xs text-ink-subtle">Propuesta</figcaption>
                  </figure>
                </div>
                <div class="min-w-0 flex-1">
                  <a [routerLink]="['/students', item.student.id]" class="font-semibold link link-hover">{{ item.student.name }}</a>
                  <p class="text-sm text-ink-muted">
                    Propuesta por {{ item.guardian.name }} · {{ item.createdAt | date: 'medium' }}
                  </p>
                </div>
                <div class="flex gap-2">
                  <button uiButton variant="primary" size="sm" type="button" [disabled]="busyId() === item.id" (click)="approve(item)">
                    Aprobar
                  </button>
                  <button uiButton variant="ghost" size="sm" type="button" [disabled]="busyId() === item.id" (click)="reject(item)">
                    Rechazar
                  </button>
                </div>
              </div>
            </li>
          } @empty {
            <li class="rounded-lg border border-dashed border-line p-8 text-center text-ink-muted">
              No hay propuestas de foto pendientes.
            </li>
          }
        </ul>
        <ui-paginator [query]="query" [total]="total()" />
      }
    }
  `,
})
export default class PhotoProposalReview {
  private readonly http = inject(HttpClient);
  private readonly toasts = inject(Toast);
  private readonly modal = inject(Modal);

  protected readonly query = tableQuery({ sort: { active: 'createdAt', direction: 'asc' } });
  protected readonly proposals = httpResource<PaginatedResponse<ProposalReviewItem>>(() => ({
    url: '/api/v1/photo-proposals',
    params: { ...toFetchQueryRecord(this.query.params()), status: 'PENDING' },
  }));
  protected readonly list = listState(this.proposals);
  protected readonly total = computed(() => this.list.rows()?.meta?.total ?? 0);
  protected readonly busyId = signal('');
  protected readonly initialsOf = initialsOf;

  protected approve(item: ProposalReviewItem): Promise<void> {
    return this.review(item, 'approve', {}, `Aprobamos la foto de ${item.student.name}`);
  }

  protected reject(item: ProposalReviewItem): void {
    this.modal
      .open<string | null, PhotoProposalReject>(PhotoProposalReject, { title: `Rechazar la foto de ${item.student.name}`, size: 'small' })
      .closed.subscribe((reason) => {
        if (reason === null || reason === undefined) return;
        void this.review(item, 'reject', rejectBody(reason), 'Propuesta rechazada');
      });
  }

  private async review(item: ProposalReviewItem, action: 'approve' | 'reject', body: object, done: string): Promise<void> {
    this.busyId.set(item.id);
    try {
      await firstValueFrom(this.http.post(`/api/v1/photo-proposals/${item.id}/${action}`, body));
      this.toasts.showSuccess(done);
    } catch (error: unknown) {
      const status = (error as { status?: number })?.status;
      this.toasts.showError(status === 409 ? 'Esta propuesta ya fue revisada.' : 'No se pudo revisar la propuesta');
    } finally {
      this.busyId.set('');
      this.proposals.reload();
    }
  }
}
