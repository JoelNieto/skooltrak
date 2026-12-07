import { Badge, Button, Modal, Toast } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { ChangeRequestForm, ChangeRequestFormData } from './change-request-form';
import { ChangeRequestsStore, ChangeSection, requestFor, requestState, SECTION_LABELS } from './change-request';
import { StudentProfile } from './student-layout';

/**
 * *Solicitar cambio* on a section of the child's profile (PPL-002 FR .13) and the status of the guardian's request:
 * *Enviada*, *Aplicada* or *Rechazada* with its reason. It renders only for the child's guardian (`viewer`), who never
 * writes the record: the request goes to the school, which applies it.
 */
@Component({
  selector: 'app-change-request',
  imports: [Badge, Button],
  template: `
    @if (student().viewer === 'guardian') {
      <div class="flex flex-col gap-1" [attr.data-testid]="'change-request-' + section()">
        <div class="flex flex-wrap items-center gap-2">
          <button uiButton variant="ghost" size="sm" type="button" class="min-h-11" (click)="open()">Solicitar cambio</button>
          @if (state(); as current) {
            <span uiBadge size="sm" [tone]="current.tone" data-testid="change-request-state">{{ current.label }}</span>
          }
        </div>
        @if (state()?.detail; as reason) {
          <p class="text-xs text-ink-muted" data-testid="change-request-reason">Motivo: {{ reason }}</p>
        }
      </div>
    }
  `,
})
export class ChangeRequestAction {
  readonly student = input.required<StudentProfile>();
  readonly section = input.required<ChangeSection>();

  private readonly modal = inject(Modal);
  private readonly toasts = inject(Toast);
  private readonly store = inject(ChangeRequestsStore);

  private readonly request = computed(() => requestFor(this.store.requests.hasValue() ? this.store.requests.value().requests : [], this.section()));
  protected readonly state = computed(() => requestState(this.request()));

  protected open(): void {
    const data: ChangeRequestFormData = { student: this.student(), section: this.section(), replacing: this.request()?.status === 'OPEN' };
    this.modal
      .open<boolean, ChangeRequestForm>(ChangeRequestForm, { title: `Solicitar cambio: ${SECTION_LABELS[this.section()]}`, size: 'medium', data: data as unknown as Record<string, unknown> })
      .closed.subscribe((sent) => {
        if (!sent) return;
        this.toasts.showSuccess('Solicitud enviada. Te avisaremos cuando la revisemos.');
        this.store.reload();
      });
  }
}
