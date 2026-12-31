import { Alert, Button, Sheet, SheetFooter, Spinner, Toast, UiChoice, UiField, UiInput, UiToggle } from '#/ui';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { actionError } from './action-error';
import { CommunicationApi } from './communication-api';
import { DIRECT_TEXTS } from './i18n/direct.texts';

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
    <ui-sheet [title]="t('preferences')" size="fit" [(open)]="open">
      <div class="grid gap-4 px-4 pb-4">
        @if (loading()) {
          <div class="flex justify-center py-6"><span uiSpinner size="sm"></span></div>
        } @else if (loadError(); as message) {
          <div uiAlert tone="warning" role="alert" data-testid="preferences-load-error">
            {{ message }}
            <button uiButton variant="ghost" size="sm" type="button" (click)="load()">{{ t('retry') }}</button>
          </div>
        } @else {
          <form id="direct-preferences-form" class="grid gap-4" (submit)="save($event)">
            <ui-choice
              [label]="t('preferencesForm.receive')"
              [hint]="t('preferencesForm.receiveHint')"
            >
              <input type="checkbox" uiToggle name="accepts" [ngModel]="accepts()" (ngModelChange)="accepts.set($event)" />
            </ui-choice>
            <ui-field
              [label]="t('officeHours')"
              optional
              [hint]="t('preferencesForm.hoursHint', { max: hoursMax })"
              [error]="hoursError()"
            >
              <input
                uiInput
                type="text"
                name="officeHours"
                [placeholder]="t('preferencesForm.hoursPlaceholder')"
                [attr.maxlength]="hoursMax"
                [ngModel]="officeHours()"
                (ngModelChange)="setOfficeHours($event)"
              />
            </ui-field>
            @if (saveError(); as message) {
              <div uiAlert tone="danger" role="alert" data-testid="preferences-error">{{ message }}</div>
            }
          </form>
        }
      </div>
      <div uiSheetFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="open.set(false)">{{ t('cancel') }}</button>
        <button
          uiButton
          variant="primary"
          type="submit"
          form="direct-preferences-form"
          data-testid="preferences-save"
          [disabled]="loading() || !!loadError() || saving()"
        >
          {{ t('preferencesForm.save') }}
        </button>
      </div>
    </ui-sheet>
  `,
})
export class DirectPreferencesDialog {
  readonly #api = inject(CommunicationApi);
  readonly #toast = inject(Toast);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(DIRECT_TEXTS);

  readonly open = model(false);
  protected readonly hoursMax = OFFICE_HOURS_MAX;
  readonly loading = signal(false);
  readonly #loadFailure = signal<ShownError | null>(null);
  readonly loadError = computed(() => this.#text(this.#loadFailure()));
  readonly saving = signal(false);
  readonly accepts = signal(true);
  readonly officeHours = signal('');
  /** A server validation error on the horario de atención, shown under the field. */
  readonly #hoursFailure = signal<ShownError | null>(null);
  readonly hoursError = computed(() => this.#text(this.#hoursFailure()));
  readonly #saveFailure = signal<ShownError | null>(null);
  readonly saveError = computed(() => this.#text(this.#saveFailure()));

  constructor() {
    // Each time the dialog opens, read the stored values again (the profile form may have changed them).
    effect(() => {
      if (this.open()) untracked(() => void this.load());
    });
  }

  #text(failure: ShownError | null): string | null {
    return failure ? shownError(failure, this.#i18n) : null;
  }

  protected setOfficeHours(value: string): void {
    this.officeHours.set(value);
    this.#hoursFailure.set(null);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.#loadFailure.set(null);
    this.#hoursFailure.set(null);
    this.#saveFailure.set(null);
    // Untracked: called from the effect, which a language switch must not run again.
    const language = untracked(this.#i18n.language);
    try {
      const p = await this.#api.directPreferences();
      this.accepts.set(p.acceptsParentMessages);
      this.officeHours.set(p.officeHours ?? '');
    } catch (e) {
      this.#loadFailure.set(actionError(e, language));
    } finally {
      this.loading.set(false);
    }
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving() || this.loading() || this.loadError()) return;
    this.saving.set(true);
    this.#hoursFailure.set(null);
    this.#saveFailure.set(null);
    const language = this.#i18n.language();
    try {
      await this.#api.updateDirectPreferences({ acceptsParentMessages: this.accepts(), officeHours: this.officeHours().trim() });
      this.#toast.showSuccess(this.t('preferencesForm.saved'));
      this.open.set(false);
    } catch (e) {
      // The only free-text field is the horario de atención: a validation error (400) goes under it.
      const invalid = e instanceof HttpErrorResponse && e.status === 400;
      (invalid ? this.#hoursFailure : this.#saveFailure).set(actionError(e, language));
    } finally {
      this.saving.set(false);
    }
  }
}
