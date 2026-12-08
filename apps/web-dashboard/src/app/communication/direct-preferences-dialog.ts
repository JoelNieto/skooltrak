import { Alert, Button, Sheet, SheetFooter, Spinner, Toast, UiChoice, UiField, UiInput, UiToggle } from '#/ui';
import { Component, effect, inject, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from './channel-form';
import { CommunicationApi } from './communication-api';

/** COM-004 FR .6: the horario de atención is at most this long. */
export const OFFICE_HOURS_MAX = 120;

/**
 * COM-006 FR .9: a teacher's *Preferencias* as a dialog (`ui-sheet`): the parent-messages switch and the
 * horario de atención. Reads `GET direct/preferences` each time it opens and saves with `PUT`, the same
 * stored values the teacher's profile form edits (Q5).
 */
@Component({
  selector: 'app-direct-preferences',
  imports: [Alert, Button, FormsModule, Sheet, SheetFooter, Spinner, UiChoice, UiField, UiInput, UiToggle],
  template: `
    <ui-sheet title="Preferencias" size="fit" [(open)]="open">
      <div class="grid gap-4 px-4 pb-4">
        @if (loading()) {
          <div class="flex justify-center py-6"><span uiSpinner size="sm"></span></div>
        } @else if (loadError(); as message) {
          <div uiAlert tone="warning" role="alert" data-testid="preferences-load-error">
            {{ message }}
            <button uiButton variant="ghost" size="sm" type="button" (click)="load()">Reintentar</button>
          </div>
        } @else {
          <form id="direct-preferences-form" class="grid gap-4" (submit)="save($event)">
            <ui-choice
              label="Recibir mensajes de acudientes"
              hint="Si lo apagas, solo podrán responder a mensajes tuyos. Las conversaciones abiertas siguen."
            >
              <input type="checkbox" uiToggle name="accepts" [ngModel]="accepts()" (ngModelChange)="accepts.set($event)" />
            </ui-choice>
            <ui-field
              label="Horario de atención"
              optional
              hint="Máximo 120 caracteres. Solo informativo."
              [error]="hoursError()"
            >
              <input
                uiInput
                type="text"
                name="officeHours"
                placeholder="Ej: Lunes y miércoles 3:00 pm"
                [attr.maxlength]="hoursMax"
                [ngModel]="officeHours()"
                (ngModelChange)="officeHours.set($event); hoursError.set(null)"
              />
            </ui-field>
            @if (saveError(); as message) {
              <div uiAlert tone="danger" role="alert" data-testid="preferences-error">{{ message }}</div>
            }
          </form>
        }
      </div>
      <div uiSheetFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="open.set(false)">Cancelar</button>
        <button
          uiButton
          variant="primary"
          type="submit"
          form="direct-preferences-form"
          data-testid="preferences-save"
          [disabled]="loading() || !!loadError() || saving()"
        >
          Guardar
        </button>
      </div>
    </ui-sheet>
  `,
})
export class DirectPreferencesDialog {
  readonly #api = inject(CommunicationApi);
  readonly #toast = inject(Toast);

  readonly open = model(false);
  protected readonly hoursMax = OFFICE_HOURS_MAX;
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly accepts = signal(true);
  readonly officeHours = signal('');
  /** A server validation error on the horario de atención, shown under the field. */
  readonly hoursError = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);

  constructor() {
    // Each time the dialog opens, read the stored values again (the profile form may have changed them).
    effect(() => {
      if (this.open()) untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    this.hoursError.set(null);
    this.saveError.set(null);
    try {
      const p = await this.#api.directPreferences();
      this.accepts.set(p.acceptsParentMessages);
      this.officeHours.set(p.officeHours ?? '');
    } catch (e) {
      this.loadError.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving() || this.loading() || this.loadError()) return;
    this.saving.set(true);
    this.hoursError.set(null);
    this.saveError.set(null);
    try {
      await this.#api.updateDirectPreferences({ acceptsParentMessages: this.accepts(), officeHours: this.officeHours().trim() });
      this.#toast.showSuccess('Preferencias guardadas');
      this.open.set(false);
    } catch (e) {
      const message = errorMessage(e);
      // The only free-text field is the horario de atención: its error goes under it.
      if (/horario|caracteres/i.test(message)) this.hoursError.set(message);
      else this.saveError.set(message);
    } finally {
      this.saving.set(false);
    }
  }
}
