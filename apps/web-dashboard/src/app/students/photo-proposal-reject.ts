import { Button, ModalFooter, UiInput } from '#/ui';
import { Component, output, signal } from '@angular/core';
import { REASON_MAX, reasonError } from './photo-proposal';

/**
 * Asks for the optional reason of a rejected photo proposal (PPL-001 FR .11). Closes with the reason
 * (empty when none) or `null` when cancelled.
 */
@Component({
  selector: 'app-photo-proposal-reject',
  imports: [Button, ModalFooter, UiInput],
  template: `
    <form class="flex flex-col gap-3" (submit)="submit($event)">
      <label class="flex flex-col gap-1 text-sm">
        <span class="font-medium text-ink-strong">Motivo (opcional)</span>
        <textarea
          uiInput
          rows="3"
          aria-label="Motivo del rechazo"
          [attr.maxlength]="max"
          [value]="reason()"
          (input)="reason.set($any($event.target).value)"
        ></textarea>
        <span class="text-xs text-ink-subtle">El acudiente lo verá junto al aviso. Máximo {{ max }} caracteres.</span>
      </label>
      @if (error(); as message) {
        <p class="text-sm text-error" role="alert">{{ message }}</p>
      }
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(null)">Cancelar</button>
        <button uiButton variant="danger" type="submit">Rechazar</button>
      </div>
    </form>
  `,
})
export class PhotoProposalReject {
  readonly closeModal = output<string | null>();
  protected readonly max = REASON_MAX;
  protected readonly reason = signal('');
  protected readonly error = signal<string | null>(null);

  protected submit(event: Event): void {
    event.preventDefault();
    const problem = reasonError(this.reason());
    this.error.set(problem);
    if (!problem) this.closeModal.emit(this.reason().trim());
  }
}
