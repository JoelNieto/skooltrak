import { Button, ModalFooter, UiField, UiInput } from '#/ui';
import { Component, computed, input, output, signal } from '@angular/core';

export type CancelOrderData = {
  numberLabel: string;
  buyer: string;
  /** STO-001-S20: a delivered ticket order: its codes stop working, and `refund` says how the money comes back. */
  tickets?: boolean;
  refund?: string;
};

export const CANCEL_REASON_MIN = 3;
export const CANCEL_REASON_MAX = 300;

/**
 * The cancel dialog of an order (STO-001-S04, BR .10): a required *Motivo*, and what happens next.
 * Closes with the trimmed reason, or `undefined` when dismissed.
 */
@Component({
  selector: 'app-cancel-order-dialog',
  imports: [Button, ModalFooter, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-4 pt-2" (submit)="submit($event)">
      <p class="text-base font-semibold text-ink-strong" data-testid="cancel-title">
        ¿Cancelar el pedido {{ data()?.numberLabel }}?
      </p>
      <ui-field label="Motivo" [hint]="reason().length + ' / ' + max">
        <textarea
          uiInput
          rows="3"
          [attr.maxlength]="max"
          data-testid="cancel-reason"
          [value]="reason()"
          (input)="reason.set($any($event.target).value)"
        ></textarea>
      </ui-field>
      @if (data()?.tickets) {
        <p class="text-sm text-ink-muted" data-testid="cancel-effect">
          Los códigos dejan de valer, las entradas vuelven a la venta y avisamos a {{ data()?.buyer }}.
          @if (data()?.refund) {
            <span data-testid="cancel-refund">{{ data()?.refund }}</span>
          }
        </p>
      } @else {
        <p class="text-sm text-ink-muted" data-testid="cancel-effect">
          El inventario vuelve a la tienda y avisamos a {{ data()?.buyer }}.
        </p>
      }
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(undefined)">Volver</button>
        <button uiButton variant="danger" type="submit" data-testid="cancel-confirm" [disabled]="!valid()">
          Cancelar pedido
        </button>
      </div>
    </form>
  `,
})
export class CancelOrderDialog {
  readonly data = input<CancelOrderData>();
  readonly closeModal = output<string | undefined>();

  protected readonly max = CANCEL_REASON_MAX;
  protected readonly reason = signal('');
  protected readonly valid = computed(() => {
    const n = this.reason().trim().length;
    return n >= CANCEL_REASON_MIN && n <= CANCEL_REASON_MAX;
  });

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.valid()) this.closeModal.emit(this.reason().trim());
  }
}
