import { Alert, Button, Icon, ModalFooter, UiField, UiInput } from '#/ui';
import { Component, computed, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

export type PauseStoreResult = { pauseMessage: string; reopensAt?: string };

/** The pause dialog (STO-001-S02, FR .6): a message for families, an optional return day, and the open-orders note. */
@Component({
  selector: 'app-pause-store-dialog',
  imports: [Alert, Button, FormsModule, Icon, ModalFooter, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-4 pt-2" (submit)="submit($event)">
      <ui-field label="Mensaje para las familias" [hint]="message().length + ' / 280'">
        <textarea
          uiInput
          rows="3"
          maxlength="280"
          data-testid="pause-message"
          [ngModel]="message()"
          (ngModelChange)="message.set($event)"
          name="pauseMessage"
        ></textarea>
      </ui-field>
      <ui-field label="Fecha de regreso" optional>
        <input
          uiInput
          type="date"
          data-testid="pause-date"
          [min]="tomorrow()"
          [ngModel]="reopensAt()"
          (ngModelChange)="reopensAt.set($event)"
          name="reopensAt"
        />
      </ui-field>
      <div uiAlert tone="info">
        <ui-icon name="info" />
        <span>Los pedidos abiertos se siguen entregando.</span>
      </div>
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(undefined)">Cancelar</button>
        <button uiButton variant="primary" type="submit" [disabled]="!message().trim()">Pausar tienda</button>
      </div>
    </form>
  `,
})
export class PauseStoreDialog {
  readonly closeModal = output<PauseStoreResult | undefined>();

  protected readonly message = signal('');
  protected readonly reopensAt = signal('');
  /** `YYYY-MM-DD` of tomorrow on this device: the earliest day a store can come back. */
  protected readonly tomorrow = computed(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  });

  protected submit(event: Event): void {
    event.preventDefault();
    const pauseMessage = this.message().trim();
    if (!pauseMessage) return;
    this.closeModal.emit({ pauseMessage, ...(this.reopensAt() ? { reopensAt: this.reopensAt() } : {}) });
  }
}
