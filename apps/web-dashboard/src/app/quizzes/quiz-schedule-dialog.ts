import { Alert, Button, ModalFooter, UiCheckbox, UiField, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, OnInit, output, Signal, signal } from '@angular/core';
import { form, FormField, readonly, validate } from '@angular/forms/signals';
import type { QuizDetail } from '@/api-client-dashboard';
import { QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { wallClockIn } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

export type QuizScheduleData = {
  quizId: string;
  /** The course's groups. */
  groups: { id: string; name: string }[];
  /** The groups chosen at first. */
  selected: string[];
  /** Opened from one group's row: the choice is that group. */
  fixed: boolean;
  /** As `datetime-local` holds them, on the school's clock. */
  opensAt: string;
  closesAt: string;
  timezone: string;
  /** A student of the group has started, so its opening stays. */
  openingLocked: boolean;
  dirty: Signal<boolean>;
  save: () => Promise<void>;
};

/** FR-ACA-004.6: one opening and closing time for the groups chosen. Closes with the quiz, or `false`. */
@Component({
  selector: 'app-quiz-schedule-dialog',
  imports: [Alert, Button, FormField, ModalFooter, UiCheckbox, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-4" novalidate (submit)="$event.preventDefault(); schedule()">
      <fieldset class="flex flex-col" [attr.aria-describedby]="groupsError() ? 'quiz-schedule-groups-error' : null">
        <legend class="mb-1 text-sm font-semibold text-ink-strong">{{ t('schedule.groups') }}</legend>
        @for (group of shown(); track group.id) {
          <label class="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              uiCheckbox
              [checked]="model().classGroupIds.includes(group.id)"
              [disabled]="data().fixed"
              (change)="choose(group.id, $event)"
            />
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ group.name }}</span>
          </label>
        }
        @if (groupsError(); as message) {
          <p class="text-xs text-error" id="quiz-schedule-groups-error" aria-live="polite">{{ message }}</p>
        }
      </fieldset>
      <ui-field
        [label]="t('dialog.opens')"
        [field]="scheduleForm.opensAt"
        [hint]="data().openingLocked ? t('dialog.openingLocked') : undefined"
        required
      >
        <input
          uiInput
          type="datetime-local"
          class="w-full max-sm:h-11"
          data-field="opens"
          [formField]="scheduleForm.opensAt"
        />
      </ui-field>
      <ui-field [label]="t('dialog.closes')" [field]="scheduleForm.closesAt" required>
        <input
          uiInput
          type="datetime-local"
          class="w-full max-sm:h-11"
          data-field="closes"
          [formField]="scheduleForm.closesAt"
        />
      </ui-field>
      @if (error()) {
        <div uiAlert tone="danger">{{ error() }}</div>
      }
      <div uiModalFooter class="flex flex-wrap justify-end gap-2">
        <button
          uiButton
          variant="ghost"
          type="button"
          class="max-sm:min-h-11"
          [disabled]="busy()"
          (click)="closeModal.emit(false)"
        >
          {{ t('dialog.cancel') }}
        </button>
        <button uiButton variant="primary" type="submit" class="max-sm:min-h-11" [loading]="busy()">
          {{ data().dirty() ? t('dialog.saveAndSubmit') : t('dialog.submit') }}
        </button>
      </div>
    </form>
  `,
})
export class QuizScheduleDialog implements OnInit {
  readonly data = input.required<QuizScheduleData>();
  readonly closeModal = output<QuizDetail | false>();

  readonly #http = inject(HttpClient);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly model = signal({ classGroupIds: [] as string[], opensAt: '', closesAt: '' });
  readonly #tried = signal(false);

  protected readonly scheduleForm = form(this.model, (path) => {
    readonly(path.opensAt, () => this.data().openingLocked);
    validate(path.opensAt, ({ value }) =>
      value() ? undefined : { kind: 'required', message: this.t('dialog.opensRequired') },
    );
    validate(path.closesAt, ({ value, valueOf }) => {
      const closes = value();
      if (!closes) return { kind: 'required', message: this.t('dialog.closesRequired') };
      // Texts of the same clock and shape: they sort as the times they stand for.
      const opens = valueOf(path.opensAt);
      if (opens && closes <= opens) return { kind: 'order', message: this.t('dialog.closesBeforeOpens') };
      return closes <= wallClockIn(new Date(), this.data().timezone)
        ? { kind: 'past', message: this.t('dialog.closesPast') }
        : undefined;
    });
  });

  ngOnInit(): void {
    const { selected, opensAt, closesAt } = this.data();
    this.model.set({ classGroupIds: selected, opensAt, closesAt });
  }

  protected shown() {
    const { groups, selected, fixed } = this.data();
    return fixed ? groups.filter((group) => selected.includes(group.id)) : groups;
  }

  protected groupsError(): string {
    const count = this.model().classGroupIds.length;
    if (!this.#tried()) return '';
    if (!count) return this.t('dialog.chooseGroup');
    return count > QUIZ_LIMITS.scheduleGroups
      ? this.t('dialog.tooManyGroups', { max: QUIZ_LIMITS.scheduleGroups })
      : '';
  }

  protected choose(id: string, event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    this.model.update((m) => ({
      ...m,
      classGroupIds: checked ? [...m.classGroupIds, id] : m.classGroupIds.filter((each) => each !== id),
    }));
  }

  protected async schedule(): Promise<void> {
    if (this.busy()) return;
    this.#tried.set(true);
    this.scheduleForm().markAsTouched();
    if (this.groupsError() || this.scheduleForm().invalid()) return;
    const data = this.data();
    const body = this.model();
    this.busy.set(true);
    this.error.set('');
    let fallback = this.t('editor.saveFailed');
    try {
      if (data.dirty()) await data.save();
      fallback = this.t('dialog.failed');
      const quiz = await firstValueFrom(this.#http.put<QuizDetail>(`/api/v1/quizzes/${data.quizId}/schedules`, body));
      this.closeModal.emit(quiz);
    } catch (error) {
      this.error.set(apiErrorMessage(error, fallback));
      this.busy.set(false);
    }
  }
}
