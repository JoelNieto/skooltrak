import { Card, CardBody, EmptyState, Loader, UiPaginator, listState, tableQuery } from '#/ui';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, input, output } from '@angular/core';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { PaginatedResponse } from '../core/pagination-meta';
import { isValidId } from '../core/validators';
import { activitySectionLabel } from './student-sections';

/** One entry of `GET /api/v1/students/:id/activity`. */
interface ActivityEntry {
  id: string;
  section: string;
  createdAt: string;
  /** Null when the reader's account was deleted. */
  actor: { id: string; name: string | null } | null;
}

/**
 * "Actividad del perfil": who read this student's full health record or the guardians' contact
 * details, newest first. Admins only (PPL-001 FR .6, BR .4); the server refuses everyone else.
 */
@Component({
  selector: 'app-student-activity',
  imports: [Card, CardBody, DatePipe, EmptyState, Loader, UiPaginator],
  template: `
    <div uiCard data-testid="student-activity">
      <div uiCardBody>
        <h3 class="text-base/7 font-semibold">Actividad del perfil</h3>
        <p class="text-sm/6 text-ink-muted">Quién consultó datos sensibles de este perfil.</p>
        @switch (list.phase()) {
          @case ('pending') {}
          @case ('skeleton') {
            <lib-loader />
          }
          @case ('error') {
            <p class="text-sm text-danger" role="alert">No se pudo cargar la actividad.</p>
          }
          @default {
            @if (entries().length) {
              <ul class="divide-y divide-line">
                @for (entry of entries(); track entry.id) {
                  <li class="flex items-center justify-between gap-4 py-3 text-sm">
                    <span>
                      <span class="font-medium text-ink-strong">{{ entry.actor?.name ?? 'Cuenta eliminada' }}</span>
                      consultó
                      <span class="font-medium">{{ label(entry.section) }}</span>
                    </span>
                    <time class="text-ink-subtle" [attr.datetime]="entry.createdAt">
                      {{ entry.createdAt | date: 'dd/MM/yyyy HH:mm' }}
                    </time>
                  </li>
                }
              </ul>
              @if (limit(); as max) {
                @if (total() > max) {
                  <button type="button" class="link link-primary mt-2 min-h-11 self-start text-sm" (click)="seeAll.emit()">
                    Ver toda la actividad
                  </button>
                }
              } @else {
                <ui-paginator [query]="query" [total]="total()" label="Paginación de la actividad" />
              }
            } @else {
              <lib-empty-state
                title="Sin actividad todavía"
                description="Aquí aparecerá cada consulta de la salud o del contacto de los acudientes."
                icon="inbox"
              />
            }
          }
        }
      </div>
    </div>
  `,
})
export default class StudentActivity {
  readonly studentId = input.required<string>();
  /** The preview in Resumen: only the latest entries and a link to the whole log (PPL-002 FR .5). */
  readonly limit = input<number | null>(null);
  readonly seeAll = output<void>();

  protected readonly query = tableQuery({ sort: { active: 'createdAt', direction: 'desc' } });
  protected readonly activity = httpResource<PaginatedResponse<ActivityEntry>>(() =>
    isValidId(this.studentId())
      ? { url: `/api/v1/students/${this.studentId()}/activity`, params: toFetchQueryRecord(this.query.params()) }
      : undefined,
  );
  /** Previous rows stay while the next page loads. */
  protected readonly list = listState(this.activity);
  protected readonly entries = computed(() => (this.list.rows()?.data ?? []).slice(0, this.limit() ?? Infinity));
  protected readonly total = computed(() => this.list.rows()?.meta.total ?? 0);
  protected readonly label = activitySectionLabel;
}
