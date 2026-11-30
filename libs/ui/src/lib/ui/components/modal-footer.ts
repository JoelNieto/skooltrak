import { Directive } from '@angular/core';

/**
 * Marks the action row of a component opened with the `Modal` service. Inside `lib-modal` the row
 * sticks to the bottom of the scrollable body, so the actions stay visible however long the content
 * gets; the modal header stays fixed above it.
 *
 *   <form (submit)="onSubmit($event)">
 *     …fields…
 *     <div uiModalFooter class="flex justify-end gap-2">
 *       <button uiButton variant="ghost" type="button" (click)="closeModal.emit()">Cancelar</button>
 *       <button uiButton variant="primary" type="submit">Guardar</button>
 *     </div>
 *   </form>
 *
 * Put it on the last element of the content, as a direct child of its root (or of the root `<form>`).
 * The negative inline margin matches the modal body's `px-6`, so the row's background spans the
 * full width and covers the content scrolling beneath it.
 */
@Directive({
  selector: '[uiModalFooter]',
  host: {
    'data-modal-footer': '',
    class: 'sticky bottom-0 z-10 -mx-6 border-t border-line bg-base-100 px-6 py-4',
  },
})
export class ModalFooter {}
