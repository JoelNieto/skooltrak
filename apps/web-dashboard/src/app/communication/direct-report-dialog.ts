import { Alert, Button, OptionGroup, OptionRow, Sheet, SheetFooter, Toast, UiField, UiInput } from '#/ui';
import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from './channel-form';
import { CommunicationApi } from './communication-api';

/** COM-006 FR .8: what the dialog offers; the chosen label is what the server stores (Q4). */
export const REPORT_REASONS = ['Lenguaje inapropiado', 'Acoso o amenazas', 'Otro motivo'] as const;
export const OTHER_REASON: (typeof REPORT_REASONS)[number] = 'Otro motivo';
/** BR .6: the free text is at most this long, so the label and the text always fit the API's 1000. */
export const REPORT_TEXT_MAX = 500;

/** BR .6: `reason` is the option's label, followed by `": "` and the text when there is one. */
export function composeReason(label: string, text: string): string {
  const note = text.trim();
  return note ? `${label}: ${note}` : label;
}

/**
 * COM-006 FR .8: *Reportar conversación* as a dialog (`ui-sheet`): "¿Qué pasó?", an optional "Cuéntanos
 * más" (required for *Otro motivo*) and what reporting means. Sends `POST direct/:id/report` as
 * FR-COM-003.20; on success it closes and tells the page (`reported`).
 */
@Component({
  selector: 'app-direct-report',
  imports: [Alert, Button, FormsModule, OptionGroup, OptionRow, Sheet, SheetFooter, UiField, UiInput],
  template: `
    <ui-sheet title="Reportar conversación" size="fit" [(open)]="open" (closed)="onClosed()">
      <form id="direct-report-form" class="grid gap-4 px-4 pb-4" (submit)="send($event)">
        <div class="-mx-4 grid">
          <p id="direct-report-what" class="px-4 pb-1 text-sm font-medium text-ink-strong">¿Qué pasó?</p>
          <div uiOptionGroup aria-labelledby="direct-report-what">
            @for (r of reasons; track r) {
              <ui-option-row mode="radio" [title]="r" [selected]="reason() === r" (click)="reason.set(r)" />
            }
          </div>
        </div>
        <ui-field label="Cuéntanos más" [optional]="!needsText()" [required]="needsText()" [hint]="textHint()">
          <textarea
            uiInput
            rows="3"
            name="text"
            [attr.maxlength]="textMax"
            [ngModel]="text()"
            (ngModelChange)="text.set($event)"
          ></textarea>
        </ui-field>
        <p class="text-sm text-ink-muted">
          La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre.
        </p>
        @if (error(); as message) {
          <div uiAlert tone="danger" role="alert" data-testid="report-error">{{ message }}</div>
        }
      </form>
      <div uiSheetFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="open.set(false)">Cancelar</button>
        <button uiButton variant="danger" type="submit" form="direct-report-form" data-testid="report-send" [disabled]="!valid() || sending()">
          Enviar reporte
        </button>
      </div>
    </ui-sheet>
  `,
})
export class DirectReportDialog {
  readonly #api = inject(CommunicationApi);
  readonly #toast = inject(Toast);

  readonly conversationId = input.required<string>();
  readonly open = model(false);
  /** The report was saved; the dialog is closing. */
  readonly reported = output<void>();
  /** The dialog is shut (by any route), after focus went back to the opener. */
  readonly closed = output<void>();

  protected readonly reasons = REPORT_REASONS;
  protected readonly textMax = REPORT_TEXT_MAX;
  readonly reason = signal<string | null>(null);
  readonly text = signal('');
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  protected readonly needsText = computed(() => this.reason() === OTHER_REASON);
  protected readonly textHint = computed(() => `${this.text().length}/${REPORT_TEXT_MAX}`);
  readonly valid = computed(() => {
    const reason = this.reason();
    if (!reason) return false;
    if (this.text().length > REPORT_TEXT_MAX) return false;
    return reason !== OTHER_REASON || !!this.text().trim();
  });

  protected onClosed(): void {
    this.reason.set(null);
    this.text.set('');
    this.error.set(null);
    this.closed.emit();
  }

  async send(event: Event): Promise<void> {
    event.preventDefault();
    const reason = this.reason();
    if (!reason || !this.valid() || this.sending()) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.#api.reportDirect(this.conversationId(), composeReason(reason, this.text()));
      this.#toast.showSuccess('Conversación reportada');
      this.open.set(false);
      this.reported.emit();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.sending.set(false);
    }
  }
}
