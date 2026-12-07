import { Button, ModalFooter, UiField, UiInput } from '#/ui';
import { Component, output, signal } from '@angular/core';
import { REASON_MAX, reasonError } from './change-request';

/**
 * Asks for the reason of a rejected change request (PPL-002 FR .13): required, up to 500 characters, shown to the
 * guardian. Closes with the reason or `null` when cancelled.
 */
@Component({
  selector: 'app-change-request-reject',
  imports: [Button, ModalFooter, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-3" (submit)="submit($event)">
      <ui-field label="Motivo del rechazo" [error]="shown() ? problem() : null" [hint]="'El acudiente lo verá junto al aviso. Máximo ' + max + ' caracteres.'">
        <textarea uiInput rows="3" [attr.maxlength]="max" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea>
      </ui-field>
      <div uiModalFooter class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button uiButton variant="ghost" type="button" class="min-h-11" (click)="closeModal.emit(null)">Cancelar</button>
        <button uiButton variant="danger" type="submit" class="min-h-11">Rechazar</button>
      </div>
    </form>
  `,
})
export class ChangeRequestReject {
  readonly closeModal = output<string | null>();
  protected readonly max = REASON_MAX;
  protected readonly reason = signal('');
  protected readonly shown = signal(false);

  protected problem(): string | null {
    return reasonError(this.reason());
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.shown.set(true);
    if (!this.problem()) this.closeModal.emit(this.reason().trim());
  }
}
