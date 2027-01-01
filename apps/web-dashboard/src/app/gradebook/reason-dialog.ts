import { Button, ModalFooter, UiField, UiInput } from '#/ui';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { isValidReason } from './gradebook-draft';
import { GRADEBOOK_TEXTS } from './i18n/gradebook.texts';

/**
 * Asks once for the reason covering every changed published score of a save (BR-ASM-001.8).
 * Closes with the reason, or `false` when cancelled.
 */
@Component({
  selector: 'app-gradebook-reason-dialog',
  imports: [Button, UiField, UiInput, ModalFooter],
  template: `
    <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); confirm()">
      <p class="text-sm text-ink">
        {{ data().count === 1 ? t('reasonDialog.one') : t('reasonDialog.many', { count: data().count }) }}
        {{ t('reasonDialog.visible') }}
      </p>
      <ui-field [label]="t('reasonDialog.label')" [hint]="t('reasonDialog.hint')" [error]="touched() && !valid() ? t('reasonDialog.required') : null">
        <textarea uiInput rows="3" maxlength="300" [value]="reason()" (input)="reason.set($any($event.target).value)" (blur)="touched.set(true)"></textarea>
      </ui-field>
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(false)">{{ t('cancel') }}</button>
        <button uiButton variant="primary" type="submit" [disabled]="!valid()">{{ t('reasonDialog.confirm') }}</button>
      </div>
    </form>
  `,
})
export default class ReasonDialog {
  protected readonly t = inject(I18n).area(GRADEBOOK_TEXTS);
  public readonly data = input.required<{ count: number }>();
  public readonly closeModal = output<string | false>();
  protected readonly reason = signal('');
  protected readonly touched = signal(false);
  protected readonly valid = computed(() => isValidReason(this.reason()));

  protected confirm(): void {
    this.touched.set(true);
    if (this.valid()) this.closeModal.emit(this.reason().trim());
  }
}
