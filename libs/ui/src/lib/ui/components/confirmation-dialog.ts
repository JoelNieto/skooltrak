import { ChangeDetectionStrategy, Component, computed, input, output, inject } from '@angular/core';
import { DialogData } from '../types/dialog.type';
import { Button, ButtonVariant } from './button';
import { ModalFooter } from './modal-footer';
import { UI_TEXT } from '../i18n/ui-i18n';

@Component({
  selector: 'lib-confirmation',
  imports: [Button, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p class="my-4">{{ data().message }}</p>
    <div uiModalFooter class="flex justify-end gap-2">
      @if (!data().hideCancel) {
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(false)">
          {{ data().cancelText || t('common.cancel') }}
        </button>
      }
      <button uiButton [variant]="confirmVariant()" type="button" (click)="closeModal.emit(true)">
        {{ data().confirmText || t('dialog.confirm') }}
      </button>
    </div>`,
})
export class ConfirmationDialog {
  protected readonly t = inject(UI_TEXT);
  public data = input.required<DialogData>();
  public closeModal = output<boolean>();
  /** Destructive by default (no severity, or `error`); any other severity is a regular confirm. */
  public confirmVariant = computed<ButtonVariant>(() => {
    const severity = this.data().severity;
    return !severity || severity === 'error' ? 'danger' : 'primary';
  });
}
