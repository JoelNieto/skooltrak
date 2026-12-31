import { NgClass } from '@angular/common';
import { Component, computed, ElementRef, input, output, viewChild, ViewContainerRef, inject } from '@angular/core';
import { Button } from './button';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';

/**
 * Dialog shell used by the `Modal` service. The box never grows past the viewport: the header stays
 * fixed, the body scrolls, and a content row marked with `uiModalFooter` sticks to the bottom.
 */
@Component({
  selector: 'lib-modal',
  imports: [Button, NgClass, Icon],
  template: `<dialog #dialog class="modal">
    <div
      class="modal-content modal-box flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-0"
      [ngClass]="{
        'sm:w-1/3 sm:max-w-sm w-[90vw]': size() === 'small',
        'sm:w-2/3 sm:max-w-2xl w-[90vw]': size() === 'medium',
        'sm:w-11/12 sm:max-w-6xl w-[90vw]': size() === 'large',
        'sm:w-full sm:max-w-[90vw] w-[90vw]': size() === 'full',
      }"
    >
      <header class="flex shrink-0 items-start gap-4 px-6 pt-6 pb-4">
        <h3 class="min-w-0 flex-1 text-lg font-bold">{{ titleText() }}</h3>
        @if (showCloseButton()) {
          <form method="dialog" class="-mt-1 -mr-2 shrink-0">
            <button uiButton variant="ghost" size="sm" iconOnly [attr.aria-label]="t('common.close')">
              <ui-icon name="x" class="text-xl" />
            </button>
          </form>
        }
      </header>
      <div
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 has-[[data-modal-footer]]:pb-0 [&>*]:block"
      >
        <ng-container #content></ng-container>
      </div>
    </div>
  </dialog>`,
})
export class Modal {
  protected readonly t = inject(UI_TEXT);
  /** A function (a signal, say) is read again when what it reads changes, as on a language switch. */
  public title = input<string | (() => string)>();
  protected readonly titleText = computed(() => {
    const title = this.title();
    return typeof title === 'function' ? title() : title;
  });
  public size = input<'small' | 'medium' | 'large' | 'full'>();
  public showCloseButton = input<boolean>();
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  contentContainer = viewChild.required('content', { read: ViewContainerRef });
  contentInputs = input<Record<string, unknown>>({});
  closed = output<any>();

  open() {
    this.dialog().nativeElement.showModal();
  }

  close(result?: any) {
    this.dialog().nativeElement.close();
    this.closed.emit(result);
  }
}
