import { Alert, Button, Formats, ModalFooter, UiField, UiInput } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { form, FormField, validate } from '@angular/forms/signals';
import type { QuizExtensionInput, QuizResults } from '@/api-client-dashboard';
import { QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage, ShownError, shownError } from '../core/api-error-message';
import { sentence, wallClockIn } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { extensionAction, ExtensionKind, groupOf, pendingOf } from './quiz-extension';
import { differsFromReader } from './quiz-schedule-state';

export type QuizExtensionData = {
  quizId: string;
  studentId: string;
  /** The results the teacher is seeing; they only change when read again from here. */
  seen: Signal<QuizResults>;
  /** The quiz shows the right answers once it may. */
  showAnswers: boolean;
  reread: () => Promise<void>;
  /** Saved or taken back: the results as they are now, and what to say. */
  done: (results: QuizResults, message: string) => void;
};

/** FR-ACA-004.22: more time or another chance for one student. */
@Component({
  selector: 'app-quiz-extension-dialog',
  imports: [Alert, Button, FormField, ModalFooter, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-4" novalidate (submit)="$event.preventDefault(); save()">
      @if (newAttempt()) {
        <div uiAlert tone="info" data-testid="extension-new-attempt">{{ t('extension.newAttempt') }}</div>
      }
      @if (seen().rightAnswersOut) {
        <div uiAlert tone="warning" data-testid="extension-answers">{{ t('extension.answersOut') }}</div>
      } @else if (data().showAnswers) {
        <p class="text-sm text-ink-muted" data-testid="extension-answers">{{ t('extension.answersWait') }}</p>
      }
      <div class="flex flex-col gap-1">
        <ui-field
          [label]="t('extension.closes')"
          [field]="extensionForm.closesAt"
          [hint]="closesHint()"
          [required]="groupClosed()"
        >
          <input
            uiInput
            type="datetime-local"
            class="w-full max-sm:h-11"
            data-field="closes"
            [formField]="extensionForm.closesAt"
          />
        </ui-field>
        @if (elsewhere()) {
          <p class="text-xs text-ink-muted">{{ t('schedule.timezone', { zone: seen().timezone }) }}</p>
        }
      </div>
      @if (seen().timeLimitMinutes !== null) {
        <ui-field [label]="t('extension.minutes')" [field]="extensionForm.minutes" [hint]="minutesHint()">
          <input
            uiInput
            inputmode="numeric"
            autocomplete="off"
            class="w-full max-sm:h-11"
            data-field="minutes"
            [formField]="extensionForm.minutes"
          />
        </ui-field>
      }
      <ui-field
        [label]="t('extension.reason')"
        [field]="extensionForm.reason"
        [hint]="t('extension.reasonHint')"
        required
      >
        <textarea uiInput rows="3" class="w-full" data-field="reason" [formField]="extensionForm.reason"></textarea>
      </ui-field>
      @if (given()) {
        <p class="text-sm text-ink-muted [overflow-wrap:anywhere]" data-testid="extension-given">{{ given() }}</p>
      }
      @if (empty()) {
        <p class="text-sm font-medium text-error" role="alert">{{ t('extension.empty') }}</p>
      }
      @if (error()) {
        <div uiAlert tone="danger">{{ error() }}</div>
      }
      <!-- In the dialog itself: there is one modal at a time, so a confirmation would take its place. -->
      @if (asking()) {
        <div uiAlert tone="warning" role="alert" data-testid="extension-ask">
          {{ t(kind() === 'chance' ? 'extension.removeChance' : 'extension.removeTime') }}
        </div>
      }
      <div uiModalFooter class="flex flex-wrap justify-end gap-2">
        @if (asking()) {
          <button
            #keep
            uiButton
            variant="ghost"
            type="button"
            class="max-sm:min-h-11"
            [disabled]="busy()"
            (click)="ask(false)"
          >
            {{ t('extension.keep') }}
          </button>
          <button
            uiButton
            variant="danger"
            type="button"
            class="max-sm:min-h-11"
            [loading]="busy()"
            (click)="takeBack()"
          >
            {{ t('extension.remove') }}
          </button>
        } @else {
          @if (removable()) {
            <button
              #remove
              uiButton
              variant="danger"
              type="button"
              class="mr-auto max-sm:min-h-11"
              [disabled]="busy()"
              (click)="ask(true)"
            >
              {{ t('extension.remove') }}
            </button>
          }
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
            {{ t('editor.save') }}
          </button>
        }
      </div>
    </form>
  `,
})
export class QuizExtensionDialog implements OnInit {
  readonly data = input.required<QuizExtensionData>();
  readonly closeModal = output<boolean>();

  readonly #http = inject(HttpClient);
  readonly #formats = inject(Formats);
  readonly #injector = inject(Injector);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  private readonly keep = viewChild<string, ElementRef<HTMLButtonElement>>('keep', { read: ElementRef });
  private readonly remove = viewChild<string, ElementRef<HTMLButtonElement>>('remove', { read: ElementRef });
  #destroyed = false;

  protected readonly busy = signal(false);
  readonly #failure = signal<ShownError<'extension.failed' | 'extension.removeFailed'> | null>(null);
  protected readonly error = computed(() => {
    const failure = this.#failure();
    return failure ? shownError(failure, this.#i18n, this.t) : '';
  });
  protected readonly asking = signal(false);
  readonly #tried = signal(false);
  protected readonly model = signal({ closesAt: '', minutes: '', reason: '' });

  protected readonly seen = computed(() => this.data().seen());
  readonly #student = computed(() => this.seen().students.find((s) => s.studentId === this.data().studentId)!);
  readonly #group = computed(() => groupOf(this.seen())!);
  protected readonly elsewhere = computed(() => differsFromReader(this.seen().timezone));
  protected readonly kind = computed<ExtensionKind>(
    () => extensionAction(this.#student(), this.#group().closesAt)?.kind ?? 'time',
  );
  protected readonly newAttempt = computed(
    () => this.#student().nextNumber > 1 && this.#student().status !== 'IN_PROGRESS',
  );
  protected readonly groupClosed = computed(() => Date.parse(this.#group().closesAt) <= Date.now());
  protected readonly removable = computed(() => {
    const current = pendingOf(this.#student());
    return !!current && !current.used;
  });

  protected readonly closesHint = computed(() => {
    const when = this.#when(this.#group().closesAt);
    if (this.groupClosed()) return sentence(this.t('extension.groupClosed', { when }));
    return `${sentence(this.t('extension.groupCloses', { when }))} ${this.t('extension.leaveEmpty')}`;
  });
  protected readonly minutesHint = computed(() => {
    const limit = this.seen().timeLimitMinutes ?? 0;
    const formats = this.#formats.current();
    return this.t(limit === 1 ? 'extension.limitOne' : 'extension.limitMany', {
      limit: formats.number(limit),
      total: formats.number(limit + (this.#extra() ?? 0)),
    });
  });
  protected readonly given = computed(() => {
    const current = pendingOf(this.#student());
    if (!current) return '';
    const when = this.#when(current.updatedAt);
    return sentence(
      current.author
        ? this.t('extension.given', { name: current.author, when })
        : this.t('extension.givenWhen', { when }),
    );
  });

  protected readonly extensionForm = form(this.model, (path) => {
    validate(path.closesAt, ({ value }) => {
      const closes = value();
      if (!closes) {
        return this.groupClosed() ? { kind: 'required', message: this.t('extension.closesRequired') } : undefined;
      }
      // Texts of the same clock and shape: they sort as the times they stand for.
      if (closes <= this.#wall(new Date())) return { kind: 'past', message: this.t('dialog.closesPast') };
      return closes < this.#wall(new Date(this.#group().closesAt))
        ? { kind: 'order', message: this.t('extension.closesBeforeGroup') }
        : undefined;
    });
    validate(path.minutes, () =>
      this.seen().timeLimitMinutes === null || this.#extra() !== null
        ? undefined
        : { kind: 'range', message: this.t('extension.minutesInvalid', { max: QUIZ_LIMITS.maxExtraMinutes }) },
    );
    validate(path.reason, ({ value }) => {
      const { length } = value().trim();
      const { minReasonLength: min, maxReasonLength: max } = QUIZ_LIMITS;
      return length >= min && length <= max
        ? undefined
        : { kind: 'length', message: this.t('extension.reasonInvalid', { min, max }) };
    });
  });

  /** More time has to give some; a new attempt is something in itself. */
  protected readonly empty = computed(() => {
    if (!this.#tried() || this.#student().nextNumber > 1 || this.extensionForm().invalid()) return false;
    const { closesAt } = this.model();
    const later = !!closesAt && closesAt > this.#wall(new Date(this.#group().closesAt));
    return !later && !(this.seen().timeLimitMinutes !== null && this.#extra());
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.#destroyed = true));
  }

  ngOnInit(): void {
    const current = pendingOf(this.#student());
    if (!current) return;
    const { closesAt, extraMinutes, reason } = current;
    // One that wouldn't be accepted again isn't offered.
    const holds =
      closesAt && Date.parse(closesAt) > Date.now() && Date.parse(closesAt) > Date.parse(this.#group().closesAt);
    this.model.set({
      closesAt: holds ? this.#wall(new Date(closesAt)) : '',
      minutes: extraMinutes ? String(extraMinutes) : '',
      reason,
    });
  }

  protected ask(asking: boolean): void {
    this.#failure.set(null);
    this.asking.set(asking);
    afterNextRender(() => (asking ? this.keep() : this.remove())?.nativeElement.focus(), {
      injector: this.#injector,
    });
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.asking()) return;
    this.#tried.set(true);
    this.extensionForm().markAsTouched();
    if (this.extensionForm().invalid() || this.empty()) return;
    const { closesAt, reason } = this.model();
    const body: QuizExtensionInput = {
      classGroupId: this.#group().id,
      studentId: this.data().studentId,
      number: this.#student().nextNumber,
      closesAt: closesAt || null,
      extraMinutes: this.seen().timeLimitMinutes === null ? 0 : (this.#extra() ?? 0),
      reason: reason.trim(),
    };
    const message = this.t(this.kind() === 'chance' ? 'extension.savedChance' : 'extension.savedTime');
    await this.#write(
      () => firstValueFrom(this.#http.post<QuizResults>(`${this.#url()}/extensions`, body)),
      message,
      'extension.failed',
    );
  }

  protected async takeBack(): Promise<void> {
    const current = pendingOf(this.#student());
    if (this.busy() || !current) return;
    const message = this.t(this.kind() === 'chance' ? 'extension.removedChance' : 'extension.removedTime');
    await this.#write(
      () => firstValueFrom(this.#http.delete<QuizResults>(`${this.#url()}/extensions/${current.id}`)),
      message,
      'extension.removeFailed',
    );
  }

  async #write(
    request: () => Promise<QuizResults>,
    message: string,
    fallback: 'extension.failed' | 'extension.removeFailed',
  ): Promise<void> {
    this.busy.set(true);
    this.#failure.set(null);
    try {
      const results = await request();
      this.data().done(results, message);
      // Closed meanwhile with the X: another dialog may be the open one now.
      if (!this.#destroyed) this.closeModal.emit(true);
    } catch (error) {
      this.#failure.set({ key: fallback, apiText: apiErrorMessage(error, ''), language: this.#i18n.language() });
      const { status, error: body } = error as HttpErrorResponse;
      // The student started or handed in meanwhile: the form goes on with how they are now.
      if (body?.code === 'QUIZ_EXTENSION_CHANGED' || (this.asking() && (status === 409 || status === 404))) {
        this.asking.set(false);
        await this.data()
          .reread()
          .catch(() => undefined);
      }
      this.busy.set(false);
    }
  }

  #url(): string {
    return `/api/v1/quizzes/${this.data().quizId}`;
  }

  /** The extra minutes written, none being 0; null if they aren't a number that is accepted. */
  #extra(): number | null {
    const written = this.model().minutes.trim();
    if (!/^\d*$/.test(written)) return null;
    return Number(written) <= QUIZ_LIMITS.maxExtraMinutes ? Number(written) : null;
  }

  #wall(date: Date): string {
    return wallClockIn(date, this.seen().timezone);
  }

  #when(instant: string): string {
    return this.#formats.current().weekdayDateTime(instant, { timeZone: this.seen().timezone });
  }
}
