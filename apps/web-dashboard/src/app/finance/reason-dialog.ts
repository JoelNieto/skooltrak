import { Button, ModalFooter, Toast, UiField, UiInput } from '#/ui';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiError } from './finance.types';
import { financeEs } from './i18n/finance.es';

/** A function is read again when what it reads changes (the reader's language). */
type Text = string | (() => string);

export interface ReasonDialogData {
  message: Text;
  confirmText: Text;
  /** The dialog's own words; Spanish for a caller that gives none (staff screens, until S20). */
  words?: () => typeof financeEs.reasonDialog;
  /** Sends the reason; a rejection keeps the dialog open and shows the API's message. */
  submit: (reason: string) => Promise<void>;
  [key: string]: unknown;
}

const read = (text: Text) => (typeof text === 'function' ? text() : text);

/**
 * Asks for the mandatory reason of an irreversible finance action: voiding a payment
 * (FR-FIN-001.16) or cancelling a charge (FR-FIN-001.8). The caller gives the texts, so the dialog reads in
 * the language of the screen that opens it.
 */
@Component({
  selector: 'app-finance-reason-dialog',
  imports: [Button, FormsModule, UiField, UiInput, ModalFooter],
  template: `
    <form class="flex flex-col gap-4" (submit)="confirm($event)">
      <p class="text-ink-muted">{{ message() }}</p>
      <ui-field [label]="words().reason">
        <textarea uiInput name="reason" rows="3" maxlength="500" [ngModel]="reason()" (ngModelChange)="reason.set($event)"></textarea>
      </ui-field>
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit()">{{ words().back }}</button>
        <button uiButton variant="danger" type="submit" [disabled]="saving() || !reason().trim()">{{ confirmText() }}</button>
      </div>
    </form>
  `,
})
export default class ReasonDialog {
  readonly data = input.required<ReasonDialogData>();
  readonly closeModal = output<void>();

  protected readonly words = computed(() => this.data().words?.() ?? financeEs.reasonDialog);
  protected readonly message = computed(() => read(this.data().message));
  protected readonly confirmText = computed(() => read(this.data().confirmText));

  private toast = inject(Toast);
  protected readonly reason = signal('');
  protected readonly saving = signal(false);

  async confirm(event: Event) {
    event.preventDefault();
    const reason = this.reason().trim();
    if (!reason || this.saving()) return;
    this.saving.set(true);
    try {
      await this.data().submit(reason);
      this.closeModal.emit();
    } catch (err) {
      this.toast.showError(apiError(err, this.words().failed));
    } finally {
      this.saving.set(false);
    }
  }
}
