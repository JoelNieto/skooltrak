import { Alert, Button, Confirmation, EditorViewer, Formats, Icon, Modal } from '#/ui';
import { HttpClient } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { StudentQuizAnswerSaved, StudentQuizDetail } from '@/api-client-dashboard';
import { cleanRichText } from '@/shared';
import { firstValueFrom, from, map, Observable, timeout } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { AnswerSaver } from './quiz-answer-saver';
import { countdown, QuizClock, warningFor } from './quiz-clock';
import { PaperAnswers, QuizPaper, RICH_TEXT_CLASS } from './quiz-paper';
import { differsFromReader } from './quiz-schedule-state';
import { QuizSubmitChoice, QuizSubmitDialog } from './quiz-submit-dialog';
import { isAnswered, mergeAnswers, paperOf } from './student-quiz-state';

/** A request that neither arrives nor fails is taken for a lost connection. */
export const REQUEST_TIMEOUT_MS = 15_000;
const TICK_MS = 500;
const HOUR = 3_600_000;
const AGAIN_MS = 3_000;

export interface QuizFinished {
  quiz: StudentQuizDetail;
  /** Something written on this page didn't reach the server. */
  lost: boolean;
}

/** FR-ACA-004.10 to .12: a quiz being taken. */
@Component({
  selector: 'app-quiz-take-running',
  imports: [Alert, Button, EditorViewer, Icon, QuizPaper],
  host: {
    class: 'flex flex-col gap-4',
    '(window:beforeunload)': 'onBeforeUnload($event)',
    '(window:online)': 'onOnline()',
    '(window:pagehide)': 'sendPending()',
    '(document:visibilitychange)': 'onVisibility()',
  },
  template: `
    <div
      class="sticky top-0 z-30 -mx-4 flex flex-col gap-1 border-b border-line bg-surface-0 px-4 py-2"
      data-testid="take-bar"
    >
      <div class="flex items-center gap-3">
        <h1 tabindex="-1" class="min-w-0 flex-1 truncate text-lg font-semibold">{{ quiz().title }}</h1>
        <button
          uiButton
          variant="primary"
          type="button"
          class="min-h-11 shrink-0"
          data-testid="take-hand-in"
          [loading]="submitting()"
          [disabled]="ending()"
          (click)="openSummary()"
        >
          {{ t('take.handIn') }}
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        @if (quiz().timeLimitMinutes === null) {
          <p class="text-ink-muted">{{ closesText() }}</p>
        }
        @if (showCountdown()) {
          <p
            role="timer"
            class="flex items-center gap-1.5 text-base font-semibold tabular-nums"
            data-testid="take-clock"
            [class.text-warning]="urgency() === 5"
            [class.text-error]="urgency() === 1"
          >
            <ui-icon [name]="urgency() === 1 ? 'triangle-alert' : urgency() === 5 ? 'circle-alert' : 'timer'" />
            <span class="sr-only">{{ t('take.timeLeft') }}</span>
            {{ clockText() }}
          </p>
          @if (urgency(); as minutes) {
            <p class="font-medium" [class.text-warning]="minutes === 5" [class.text-error]="minutes === 1">
              {{ t(minutes === 1 ? 'take.oneLeft' : 'take.fiveLeft') }}
            </p>
          }
        }
        <p class="flex items-center gap-1 text-ink-muted" data-testid="take-save-state">
          @switch (saver.state()) {
            @case ('saving') {
              {{ t('take.saving') }}
            }
            @case ('saved') {
              <ui-icon name="check" /> {{ t('take.saved') }}
            }
            @case ('offline') {
              <ui-icon name="wifi-off" /> {{ t('take.offline') }}
            }
            @case ('session') {
              <ui-icon name="circle-alert" /> {{ t('take.session') }}
            }
          }
        </p>
        @if (saver.state() === 'session') {
          <a class="link link-primary inline-flex min-h-11 items-center" href="/login" target="_blank">
            {{ t('take.signIn') }}
          </a>
        }
      </div>
      @if (handInError()) {
        <p class="text-sm font-medium text-error" role="alert">{{ t('take.handInFailed') }}</p>
      }
    </div>
    <p class="sr-only" aria-live="polite" data-testid="take-time-announcement">{{ announcement() }}</p>
    <p class="sr-only" aria-live="polite">{{ connectionNotice() }}</p>

    @if (ending()) {
      <div uiAlert tone="warning" role="alert" data-testid="take-time-up">
        {{ t(unreachable() ? 'take.timeUpOffline' : 'take.timeUp') }}
      </div>
    }
    @if (elsewhere()) {
      <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: quiz().timezone }) }}</p>
    }
    @if (instructions()) {
      <lib-editor-viewer [class]="richText" [innerHTML]="instructions()" />
    }
    <app-quiz-paper
      [questions]="paper()"
      [oneAtATime]="quiz().oneAtATime ?? false"
      [disabled]="ending() || closed()"
      [markUnanswered]="summarized()"
      [errors]="errors()"
      [(answers)]="answers"
      [(current)]="current"
      (edited)="save($event)"
      (left)="sendPending()"
      (currentChange)="sendPending()"
    />
  `,
})
export class QuizTakeRunning implements OnInit {
  /** The quiz with its attempt in progress, as just received. */
  readonly quiz = input.required<StudentQuizDetail>();
  readonly finished = output<QuizFinished>();

  readonly #http = inject(HttpClient);
  readonly #modal = inject(Modal);
  readonly #confirmation = inject(Confirmation);
  readonly #formats = inject(Formats);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly richText = RICH_TEXT_CLASS;
  private readonly paperView = viewChild.required(QuizPaper);

  readonly #clock = new QuizClock();
  protected readonly answers = signal<PaperAnswers>({});
  protected readonly current = signal('');
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly deadline = signal('');
  protected readonly remaining = signal(Number.POSITIVE_INFINITY);
  protected readonly announcement = signal('');
  protected readonly summarized = signal(false);
  protected readonly submitting = signal(false);
  protected readonly handInError = signal(false);
  /** The time ran out: nothing else can be answered. */
  protected readonly ending = signal(false);
  protected readonly unreachable = signal(false);
  /** The server takes no more answers. */
  protected readonly closed = signal(false);

  saver!: AnswerSaver<StudentQuizAnswerSaved>;
  #timer?: ReturnType<typeof setInterval>;
  #again?: ReturnType<typeof setTimeout>;
  #concluding = false;
  #done = false;
  #lost = false;
  #dismiss: (() => void) | null = null;

  protected readonly paper = computed(() => paperOf(this.quiz().questions ?? []));
  protected readonly instructions = computed(() => cleanRichText(this.quiz().details ?? ''));
  protected readonly elsewhere = computed(() => differsFromReader(this.quiz().timezone));
  protected readonly showCountdown = computed(() => this.quiz().timeLimitMinutes !== null || this.remaining() < HOUR);
  protected readonly clockText = computed(() => countdown(this.remaining()));
  protected readonly urgency = computed(() => warningFor(this.remaining()));
  /** Only shown without a time limit, where the attempt ends at the student's closing, moved or not. */
  protected readonly closesText = computed(() =>
    this.t('schedule.closes', {
      when: this.#formats
        .current()
        .weekdayDateTime(this.deadline() || this.quiz().closesAt, { timeZone: this.quiz().timezone }),
    }),
  );
  /** What a screen reader hears of the saving: only when it stops working, and when it works again. */
  protected readonly connectionNotice = linkedSignal<string, string>({
    source: () => this.saver.state(),
    computation: (state, previous) => {
      if (state === 'offline') return this.t('take.offline');
      if (state === 'session') return this.t('take.session');
      const said = previous?.value ?? '';
      if (state === 'saved' && said) return this.t('take.saved');
      return state === 'saving' ? said : '';
    },
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#done = true;
      this.saver?.destroy();
      clearInterval(this.#timer);
      clearTimeout(this.#again);
      this.#dismiss?.();
    });
  }

  ngOnInit(): void {
    const quiz = this.quiz();
    const attempt = quiz.attempt?.id ?? '';
    this.saver = new AnswerSaver<StudentQuizAnswerSaved>(
      {
        send: (question, { chosen, written }) =>
          firstValueFrom(
            this.#http
              .put<StudentQuizAnswerSaved>(
                `/api/v1/me/quiz-attempts/${attempt}/answers/${question}`,
                { optionIds: chosen, text: written },
                // The request outlives a page that is being closed.
                { keepalive: true },
              )
              .pipe(timeout(REQUEST_TIMEOUT_MS)),
          ),
        saved: (response) => {
          this.#clock.sync(response.now);
          this.#moveDeadline(response.deadlineAt);
          this.#tick();
        },
        closed: () => {
          this.#lost = true;
          this.closed.set(true);
          void this.#conclude();
        },
        refused: (question, error) =>
          this.errors.update((all) => ({ ...all, [question]: apiErrorMessage(error, this.t('take.answerFailed')) })),
      },
      { saved: !!quiz.answers?.length },
    );
    this.#clock.sync(quiz.now);
    this.deadline.set(quiz.attempt?.deadlineAt ?? quiz.closesAt);
    this.answers.set(mergeAnswers({}, quiz.answers ?? []));
    this.#tick();
    this.#timer = setInterval(() => this.#tick(), TICK_MS);
  }

  protected save({ key, typed }: { key: string; typed: boolean }): void {
    this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([question]) => question !== key)));
    this.handInError.set(false);
    this.saver.set(key, this.answers()[key], { typed });
  }

  protected sendPending(): void {
    void this.saver.flush();
  }

  protected onOnline(): void {
    this.saver.retryNow();
    if (this.ending() || this.closed()) void this.#conclude();
  }

  protected onVisibility(): void {
    if (document.visibilityState === 'hidden') this.sendPending();
    else void this.refresh();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.#done || !this.saver.hasUnsaved()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  /** Leaving inside the app sends what waits first, and asks when that fails. */
  canLeave(): boolean | Observable<boolean> {
    if (this.#done || !this.saver.hasUnsaved()) return true;
    return from(
      this.saver.flush().then(
        (sent) =>
          sent ||
          firstValueFrom(
            this.#confirmation
              .confirm({
                title: this.t('take.leaveTitle'),
                message: this.t('take.leaveMessage'),
                confirmText: this.t('take.leave'),
                cancelText: this.t('take.stay'),
                severity: 'warning',
              })
              .pipe(map(Boolean)),
          ),
      ),
    );
  }

  /** Reads the attempt again: another device may have answered, and the teacher may have moved the closing. */
  async refresh(): Promise<void> {
    if (this.#done || this.#concluding) return;
    const mark = this.saver.mark();
    const fresh = await this.#read().catch(() => null);
    if (!fresh || this.#done) return;
    if (this.#isOver(fresh)) return this.#finish(fresh);
    this.#apply(fresh, mark);
    this.saver.retryNow();
  }

  protected openSummary(): void {
    const answers = this.answers();
    const unanswered = this.paper().filter((question) => !isAnswered(answers[question.key]));
    this.summarized.set(true);
    this.handInError.set(false);
    const ref = this.#modal.open<QuizSubmitChoice, QuizSubmitDialog>(QuizSubmitDialog, {
      title: this.t('take.confirmTitle'),
      size: 'small',
      data: {
        total: this.paper().length,
        answered: this.paper().length - unanswered.length,
        unanswered: unanswered.map(({ key, number }) => ({ key, number })),
      },
    });
    this.#dismiss = () => ref.close(null);
    ref.closed.subscribe((choice) => {
      this.#dismiss = null;
      if (!choice) return;
      if ('key' in choice) this.paperView().goTo(choice.key);
      else void this.#handIn();
    });
  }

  /** Never before the server has every answer. */
  async #handIn(): Promise<void> {
    if (this.submitting()) return;
    this.submitting.set(true);
    try {
      if (!(await this.saver.flush())) throw new Error('unsaved');
      if (!this.#done) this.#finish(await this.#submit());
    } catch {
      // A server that takes no more answers is handled apart.
      if (!this.closed()) this.handInError.set(true);
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * The time is over, or the server says so. The attempt is read again before handing it in, because the
   * closing may have moved; without a connection it keeps trying.
   */
  async #conclude(): Promise<void> {
    if (this.#done || this.#concluding) return;
    this.#concluding = true;
    clearTimeout(this.#again);
    try {
      await this.saver.flush();
      const mark = this.saver.mark();
      const fresh = await this.#read();
      if (this.#isOver(fresh)) return this.#finish(fresh);
      this.#apply(fresh, mark);
      if (this.#clock.until(this.deadline()) > 0) {
        this.ending.set(false);
        this.unreachable.set(false);
        return;
      }
      this.#finish(await this.#submit());
    } catch {
      this.unreachable.set(true);
      this.#again = setTimeout(() => void this.#conclude(), AGAIN_MS);
    } finally {
      this.#concluding = false;
    }
  }

  /** Handed in, or another attempt is running by now: this page must not read or save over that one. */
  #isOver({ status, attempt }: StudentQuizDetail): boolean {
    return status !== 'IN_PROGRESS' || attempt?.id !== this.quiz().attempt?.id;
  }

  #moveDeadline(deadline: string): void {
    const later = Date.parse(deadline) > Date.parse(this.deadline());
    this.deadline.set(deadline);
    if (later && this.#clock.rearm(this.#clock.until(deadline))) this.announcement.set('');
  }

  #tick(): void {
    const remaining = this.#clock.until(this.deadline());
    this.remaining.set(remaining);
    const warning = this.#clock.warning(remaining);
    if (warning) this.announcement.set(this.t(warning === 1 ? 'take.oneLeft' : 'take.fiveLeft'));
    if (remaining <= 0 && !this.ending() && !this.#done) {
      this.ending.set(true);
      this.#dismiss?.();
      void this.#conclude();
    }
  }

  #apply(fresh: StudentQuizDetail, mark: number): void {
    this.#clock.sync(fresh.now);
    this.#moveDeadline(fresh.attempt?.deadlineAt ?? fresh.closesAt);
    this.answers.update((local) =>
      mergeAnswers(local, fresh.answers ?? [], (question) => this.saver.keepsLocal(question, mark)),
    );
    this.#tick();
  }

  #read(): Promise<StudentQuizDetail> {
    return firstValueFrom(
      this.#http.get<StudentQuizDetail>(`/api/v1/me/quizzes/${this.quiz().id}`).pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  #submit(): Promise<StudentQuizDetail> {
    return firstValueFrom(
      this.#http
        .post<StudentQuizDetail>(`/api/v1/me/quiz-attempts/${this.quiz().attempt?.id}/submit`, {})
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  #finish(quiz: StudentQuizDetail): void {
    if (this.#done) return;
    this.#done = true;
    const lost = this.#lost || this.saver.hasUnsaved();
    this.saver.destroy();
    clearInterval(this.#timer);
    clearTimeout(this.#again);
    this.#dismiss?.();
    this.finished.emit({ quiz, lost });
  }
}
