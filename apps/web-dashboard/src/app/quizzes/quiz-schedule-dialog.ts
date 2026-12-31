import { Alert, Button, Formats, ModalFooter, UiCheckbox, UiField, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, OnInit, output, Signal, signal } from '@angular/core';
import { form, FormField, readonly, validate } from '@angular/forms/signals';
import type { QuizDetail, QuizGroup } from '@/api-client-dashboard';
import { QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { listOf, wallClockIn } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { differsFromReader } from './quiz-schedule-state';
import { QuizStateBadge } from './quiz-state-badge';
import { QuizWindow } from './quiz-window';

export type QuizScheduleData = {
  quizId: string;
  /** The course's groups, each with the schedule it has. */
  groups: Pick<QuizGroup, 'id' | 'name' | 'schedule'>[];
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
  /** Groups whose published results keep their times. */
  published: string[];
  /** Students are shown the right answers once they may. */
  answersShown: boolean;
  /** The latest closing of the quiz's schedules, or null without one. */
  lastClosing: string | null;
  dirty: Signal<boolean>;
  save: () => Promise<void>;
};

/** FR-ACA-004.6: one opening and closing time for the groups chosen. Closes with the quiz, or `false`. */
@Component({
  selector: 'app-quiz-schedule-dialog',
  imports: [Alert, Button, FormField, ModalFooter, QuizStateBadge, QuizWindow, UiCheckbox, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-4" novalidate (submit)="$event.preventDefault(); schedule()">
      <fieldset class="flex flex-col" [attr.aria-describedby]="groupsError() ? 'quiz-schedule-groups-error' : null">
        <legend class="mb-1 text-sm font-semibold text-ink-strong">{{ t('schedule.groups') }}</legend>
        @if (elsewhere()) {
          <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: data().timezone }) }}</p>
        }
        @for (group of shown(); track group.id) {
          <!-- From a group's row the fields hold its times: only the main button's list shows them. -->
          @let current = data().fixed ? null : group.schedule;
          <label
            class="flex min-h-11 gap-3 py-1"
            [class.items-center]="!current"
            [class.cursor-pointer]="!data().fixed && !current?.started && !data().published.includes(group.id)"
          >
            <input
              type="checkbox"
              uiCheckbox
              [checked]="model().classGroupIds.includes(group.id)"
              [disabled]="data().fixed || !!current?.started || data().published.includes(group.id)"
              (change)="choose(group.id, $event)"
            />
            <span class="flex min-w-0 flex-col gap-1">
              <span class="[overflow-wrap:anywhere]">{{ group.name }}</span>
              @if (current) {
                <span class="flex flex-col items-start gap-1 text-sm text-ink-muted">
                  <app-quiz-state-badge size="sm" [state]="current.state" />
                  <app-quiz-window
                    [opensAt]="current.opensAt"
                    [closesAt]="current.closesAt"
                    [timeZone]="data().timezone"
                  />
                  @if (data().published.includes(group.id)) {
                    <span>{{ t('dialog.publishedGroup') }}</span>
                  } @else if (current.started) {
                    <span>{{ t('dialog.startedGroup') }}</span>
                  }
                </span>
              }
            </span>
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
      <!-- In the dialog itself: there is one modal at a time, so a confirmation would take its place. -->
      @if (reopening()) {
        <div uiAlert tone="warning" role="alert" class="flex flex-col items-start gap-1" data-testid="schedule-reopens">
          <p class="font-semibold">{{ t('dialog.reopenTitle') }}</p>
          <p>{{ t('dialog.reopenMessage') }}</p>
        </div>
      }
      @if (error()) {
        <div uiAlert tone="danger">{{ error() }}</div>
      }
      <p class="text-sm" [class.sr-only]="!replaced()" aria-live="polite" data-testid="schedule-replaces">
        {{ replaced() }}
      </p>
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
          {{
            reopening()
              ? t('dialog.reopenConfirm')
              : data().dirty()
                ? t('dialog.saveAndSubmit')
                : t('dialog.submit')
          }}
        </button>
      </div>
    </form>
  `,
})
export class QuizScheduleDialog implements OnInit {
  readonly data = input.required<QuizScheduleData>();
  readonly closeModal = output<QuizDetail | false>();

  readonly #http = inject(HttpClient);
  readonly #formats = inject(Formats);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** The warning is on screen: saving now is the confirmation. */
  protected readonly reopening = signal(false);
  protected readonly model = signal({ classGroupIds: [] as string[], opensAt: '', closesAt: '' });
  readonly #tried = signal(false);
  protected readonly elsewhere = computed(() => differsFromReader(this.data().timezone));
  /** Ticking a scheduled group replaces its times: says whose. */
  protected readonly replaced = computed(() => {
    const { groups, fixed } = this.data();
    const chosen = this.model().classGroupIds;
    const names = fixed ? [] : groups.filter((g) => g.schedule && chosen.includes(g.id)).map((g) => g.name);
    if (!names.length) return '';
    return this.t('dialog.replaces', { groups: listOf(names, this.#formats.current().locale) });
  });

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
    let fallback = this.t('dialog.failed');
    try {
      if (!this.reopening() && (await this.#mayHaveSeenAnswers())) {
        this.reopening.set(true);
        this.busy.set(false);
        return;
      }
      fallback = this.t('editor.saveFailed');
      if (data.dirty()) await data.save();
      fallback = this.t('dialog.failed');
      const quiz = await firstValueFrom(this.#http.put<QuizDetail>(`/api/v1/quizzes/${data.quizId}/schedules`, body));
      this.closeModal.emit(quiz);
    } catch (error) {
      this.error.set(apiErrorMessage(error, fallback));
      this.busy.set(false);
    }
  }

  /**
   * Whether the times being saved open again a quiz whose right answers students could already read
   * (BR .14). Read again from the server: they may have answered since the page was.
   */
  async #mayHaveSeenAnswers(): Promise<boolean> {
    const { quizId, answersShown, lastClosing } = this.data();
    // Any closing that is accepted is in the future: it reopens a quiz that had closed for every group.
    if (!answersShown || !lastClosing || Date.parse(lastClosing) > Date.now()) return false;
    const quiz = await firstValueFrom(this.#http.get<QuizDetail>(`/api/v1/quizzes/${quizId}`));
    if (!quiz.started || !quiz.showAnswers) return false;
    const written = quiz.questions.some((q) => q.type === 'TEXT');
    return !written || quiz.groups.some((group) => group.schedule?.published);
  }

}
