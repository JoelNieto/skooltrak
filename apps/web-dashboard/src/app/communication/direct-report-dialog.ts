import { Alert, Button, OptionGroup, OptionRow, Sheet, SheetFooter, Toast, UiField, UiInput } from '#/ui';
import { composeReason, OTHER_REASON, REPORT_REASONS, REPORT_TEXT_MAX } from '@/shared';
import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { actionError } from './action-error';
import { CommunicationApi } from './communication-api';
import { DIRECT_TEXTS } from './i18n/direct.texts';
import { reasonText } from './report-reasons';

/**
 * COM-006 FR .8: *Reportar conversación* as a dialog (`ui-sheet`): "¿Qué pasó?", an optional "Cuéntanos
 * más" (required for *Otro motivo*) and what reporting means. Sends `POST direct/:id/report` as
 * FR-COM-003.20; on success it closes and tells the page (`reported`).
 */
@Component({
  selector: 'app-direct-report',
  imports: [Alert, Button, FormsModule, OptionGroup, OptionRow, Sheet, SheetFooter, UiField, UiInput],
  template: `
    <ui-sheet [title]="t('reportConversation')" size="fit" [(open)]="open" (closed)="onClosed()">
      <form id="direct-report-form" class="grid gap-4 px-4 pb-4" (submit)="send($event)">
        <div class="-mx-4 grid">
          <p id="direct-report-what" class="px-4 pb-1 text-sm font-medium text-ink-strong">{{ t('report.what') }}</p>
          <div uiOptionGroup aria-labelledby="direct-report-what">
            @for (r of reasons; track r) {
              <ui-option-row mode="radio" [title]="reasonLabel(r)" [selected]="reason() === r" (click)="reason.set(r)" />
            }
          </div>
        </div>
        <ui-field [label]="t('report.more')" [optional]="!needsText()" [required]="needsText()" [hint]="textHint()">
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
          {{ t('report.notice') }}
        </p>
        @if (error(); as message) {
          <div uiAlert tone="danger" role="alert" data-testid="report-error">{{ message }}</div>
        }
      </form>
      <div uiSheetFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="open.set(false)">{{ t('cancel') }}</button>
        <button uiButton variant="danger" type="submit" form="direct-report-form" data-testid="report-send" [disabled]="!valid() || sending()">
          {{ t('report.send') }}
        </button>
      </div>
    </ui-sheet>
  `,
})
export class DirectReportDialog {
  readonly #api = inject(CommunicationApi);
  readonly #toast = inject(Toast);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(DIRECT_TEXTS);

  readonly conversationId = input.required<string>();
  readonly open = model(false);
  /** The report was saved; the dialog is closing. */
  readonly reported = output<void>();
  /** The dialog is shut (by any route), after focus went back to the opener. */
  readonly closed = output<void>();

  protected readonly reasons = REPORT_REASONS;
  protected readonly reasonLabel = (r: (typeof REPORT_REASONS)[number]) => reasonText(r, this.t);
  protected readonly textMax = REPORT_TEXT_MAX;
  readonly reason = signal<(typeof REPORT_REASONS)[number] | null>(null);
  readonly text = signal('');
  readonly sending = signal(false);
  readonly #failure = signal<ShownError | null>(null);
  readonly error = computed(() => {
    const failure = this.#failure();
    return failure ? shownError(failure, this.#i18n) : null;
  });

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
    this.#failure.set(null);
    this.closed.emit();
  }

  async send(event: Event): Promise<void> {
    event.preventDefault();
    const reason = this.reason();
    if (!reason || !this.valid() || this.sending()) return;
    this.sending.set(true);
    this.#failure.set(null);
    const language = this.#i18n.language();
    try {
      await this.#api.reportDirect(this.conversationId(), composeReason(reason, this.text()));
      this.#toast.showSuccess(this.t('report.sent'));
      this.open.set(false);
      this.reported.emit();
    } catch (e) {
      this.#failure.set(actionError(e, language));
    } finally {
      this.sending.set(false);
    }
  }
}
