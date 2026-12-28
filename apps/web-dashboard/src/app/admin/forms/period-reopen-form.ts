import { Button, ModalFooter, UiField, UiInput } from '#/ui';
import { Component, computed, input, output, signal } from '@angular/core';
import { isValidReopenReason } from '../../shared/period-state';

/**
 * Asks why a closed period is being reopened (FR-ASM-002.8, BR-ASM-002.8). Closes with the trimmed
 * reason, or `false` when cancelled.
 */
@Component({
  selector: 'app-period-reopen-form',
  imports: [Button, UiField, UiInput, ModalFooter],
  template: `
    <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); confirm()">
      <p class="text-sm text-ink">
        Al reabrir {{ data().name }}, los docentes y la administración podrán volver a modificar sus calificaciones
        según las fechas del periodo. El motivo queda en el historial.
      </p>
      <ui-field label="Motivo" hint="Entre 3 y 300 caracteres." [error]="touched() && !valid() ? 'Indica el motivo (entre 3 y 300 caracteres)' : null">
        <textarea
          uiInput
          name="reason"
          rows="3"
          maxlength="300"
          [value]="reason()"
          (input)="reason.set($any($event.target).value)"
          (blur)="touched.set(true)"
        ></textarea>
      </ui-field>
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(false)">Cancelar</button>
        <button uiButton variant="primary" type="submit" [disabled]="!valid()">Reabrir periodo</button>
      </div>
    </form>
  `,
})
export default class PeriodReopenForm {
  public readonly data = input.required<{ name: string }>();
  public readonly closeModal = output<string | false>();
  protected readonly reason = signal('');
  protected readonly touched = signal(false);
  protected readonly valid = computed(() => isValidReopenReason(this.reason()));

  protected confirm(): void {
    this.touched.set(true);
    if (this.valid()) this.closeModal.emit(this.reason().trim());
  }
}
