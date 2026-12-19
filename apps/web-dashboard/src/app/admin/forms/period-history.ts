import { Alert, Badge, Button, Loader, ModalFooter } from '#/ui';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, input, output } from '@angular/core';

/** An event of `GET /v1/periods/schools/:schoolId/:periodId/history`, newest first. */
export interface PeriodClosureEvent {
  id: string;
  action: 'CLOSE' | 'REOPEN';
  reason: string | null;
  at: string;
  by: { id: string; name: string } | null;
}

/** Who closed and reopened a period, when, and why (FR-ASM-002.8). */
@Component({
  selector: 'app-period-history',
  imports: [Alert, Badge, Button, DatePipe, Loader, ModalFooter],
  template: `
    @if (events.isLoading()) {
      <lib-loader />
    } @else if (events.error()) {
      <div uiAlert tone="danger">No se pudo cargar el historial</div>
    } @else if (!events.value()?.length) {
      <p class="text-sm text-ink-muted" data-testid="period-history-empty">Este periodo aún no se ha cerrado ni reabierto.</p>
    } @else {
      <ol class="flex flex-col gap-3" data-testid="period-history">
        @for (event of events.value(); track event.id) {
          <li class="rounded-box border border-line bg-surface-0 p-3" data-testid="period-history-event">
            <div class="flex flex-wrap items-center gap-2">
              <span uiBadge size="sm" [tone]="event.action === 'CLOSE' ? 'neutral' : 'warning'">
                {{ event.action === 'CLOSE' ? 'Cerrado' : 'Reabierto' }}
              </span>
              <span class="text-sm font-medium text-ink-strong">{{ event.by?.name ?? 'Usuario eliminado' }}</span>
              <span class="text-sm text-ink-muted">{{ event.at | date: 'dd/MM/yyyy HH:mm' }}</span>
            </div>
            @if (event.reason) {
              <p class="mt-1 text-sm text-ink">{{ event.reason }}</p>
            }
          </li>
        }
      </ol>
    }
    <div uiModalFooter class="flex justify-end gap-2">
      <button uiButton variant="ghost" type="button" (click)="closeModal.emit(false)">Cerrar</button>
    </div>
  `,
})
export default class PeriodHistory {
  public readonly data = input.required<{ schoolId: string; periodId: string }>();
  public readonly closeModal = output<boolean>();

  protected readonly events = httpResource<PeriodClosureEvent[]>(() => ({
    url: `/api/v1/periods/schools/${this.data().schoolId}/${this.data().periodId}/history`,
  }));
}
