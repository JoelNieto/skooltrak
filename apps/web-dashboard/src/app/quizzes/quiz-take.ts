import { Alert, Button, EditorViewer, Formats, Icon, Skeleton } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MeSchool, StudentQuizDetail } from '@/api-client-dashboard';
import { cleanRichText } from '@/shared';
import { firstValueFrom, Observable } from 'rxjs';
import Auth from '../auth/auth';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { SchoolThemeService } from '../core/school-theme.service';
import Store from '../core/store';
import { ThemeService } from '../core/theme.service';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizClock } from './quiz-clock';
import { GradedQuestion, QuizGradedQuestion } from './quiz-graded-question';
import type { QuizLeaveGuarded } from './quiz-editor-leave';
import { RICH_TEXT_CLASS } from './quiz-paper';
import { differsFromReader } from './quiz-schedule-state';
import { scorePercent, scoreText } from './quiz-score';
import { QuizFinished, QuizTakeRunning } from './quiz-take-running';
import { keepFresh } from './student-quiz-state';

const MINUTE = 60_000;

/**
 * FR-ACA-004.9 to .12: a student's page of one quiz, without the menu: before starting, taking it and
 * handed in. It is outside the dashboard shell, so it brings what the shell gives every page.
 */
@Component({
  selector: 'app-quiz-take',
  imports: [Alert, Button, EditorViewer, Icon, QuizGradedQuestion, QuizTakeRunning, RouterLink, Skeleton],
  host: { class: 'block min-h-dvh bg-surface-0' },
  template: `
    <main class="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pt-2 pb-16">
      @if (detail(); as quiz) {
        @switch (quiz.status) {
          @case ('IN_PROGRESS') {
            <!-- A page of its own for each attempt. -->
            @for (attempt of [quiz.attempt?.id]; track attempt) {
              <app-quiz-take-running [quiz]="quiz" (finished)="finish($event)" />
            }
          }
          @case ('HANDED_IN') {
            <div class="flex flex-col gap-1 pt-4">
              <h1 tabindex="-1" class="flex items-center gap-2 text-2xl font-semibold">
                <ui-icon name="circle-check" class="text-success" /> {{ t('take.handedTitle') }}
              </h1>
              <p class="font-medium [overflow-wrap:anywhere]">{{ quiz.title }}</p>
              <p class="text-ink-muted [overflow-wrap:anywhere]">{{ quiz.course.name }}</p>
            </div>
            @if (quiz.result; as result) {
              @if (score(); as score) {
                <div class="flex flex-col rounded-xl border border-line bg-surface-1 p-4" data-testid="take-score">
                  <p class="text-sm text-ink-muted">{{ t('take.yourScore') }}</p>
                  <p class="flex flex-wrap items-baseline gap-x-3">
                    <span class="text-4xl font-semibold tabular-nums">{{ score.points }}</span>
                    <span class="text-xl text-ink-muted">{{ score.percent }}</span>
                  </p>
                </div>
                @if (result.answers === 'LATER') {
                  <p>{{ t('take.answersLater') }}</p>
                }
              } @else {
                <div uiAlert tone="info" data-testid="take-waiting">{{ t('student.waiting') }}</div>
              }
            }
            <div class="flex flex-col gap-1">
              <p>{{ t('student.handedIn', { when: date(quiz.attempt?.submittedAt ?? quiz.closesAt) }) }}</p>
              <p>{{ answeredText() }}</p>
              @if (elsewhere()) {
                <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: quiz.timezone }) }}</p>
              }
            </div>
            @if (quiz.attempt?.autoSubmitted) {
              <div uiAlert tone="info">{{ t('take.timeRanOut') }}</div>
            }
            @if (lost()) {
              <div uiAlert tone="warning" data-testid="take-lost">
                {{ t(quiz.attempt?.autoSubmitted ? 'take.lost' : 'take.elsewhere') }}
              </div>
            }
            @if (!quiz.review && !written().length) {
              <p>{{ t('take.teacherSees') }}</p>
            }
            @for (question of review(); track question.id) {
              <app-quiz-graded-question [question]="question" own />
            }
            <!-- With the right answers turned off, only what their teacher graded by hand comes back. -->
            @if (written().length) {
              <section class="flex flex-col gap-3" data-testid="take-written">
                <h2 class="text-lg font-semibold">{{ t('take.written') }}</h2>
                @for (question of written(); track question.id) {
                  <app-quiz-graded-question [question]="question" own />
                }
              </section>
            }
            <a uiButton variant="primary" class="min-h-11 self-start" routerLink="/quizzes">{{ t('editor.back') }}</a>
          }
          @default {
            <a class="link link-primary inline-flex min-h-11 items-center gap-1 self-start" routerLink="/quizzes">
              <ui-icon name="arrow-left" /> {{ t('editor.back') }}
            </a>
            <div class="flex flex-col gap-1">
              <h1 tabindex="-1" class="text-2xl font-semibold [overflow-wrap:anywhere]">{{ quiz.title }}</h1>
              <p class="text-ink-muted [overflow-wrap:anywhere]">{{ quiz.course.name }}</p>
            </div>
            @if (quiz.status === 'MISSED') {
              <div uiAlert tone="warning">{{ t('student.missed') }}</div>
            }
            @if (instructions()) {
              <lib-editor-viewer [class]="richText" data-testid="take-instructions" [innerHTML]="instructions()" />
            }
            <ul class="flex flex-col gap-1" data-testid="take-facts">
              @for (fact of facts(); track $index) {
                <li>{{ fact }}</li>
              }
            </ul>
            @if (quiz.extended && !quiz.newChance && quiz.status !== 'MISSED') {
              <p class="flex items-center gap-2 font-medium" data-testid="take-extended">
                <ui-icon name="clock" class="shrink-0 text-base" /> {{ t('take.extended') }}
              </p>
            }
            @if (elsewhere()) {
              <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: quiz.timezone }) }}</p>
            }
            @if (quiz.status !== 'MISSED') {
              <div uiAlert tone="info" class="flex flex-col items-start gap-1" data-testid="take-rules">
                @if (quiz.newChance) {
                  <p class="font-semibold">{{ t('take.newChance') }}</p>
                  @if (previousScore(); as score) {
                    <p>{{ score }}</p>
                  }
                } @else {
                  <p class="font-semibold">{{ t('take.oneAttempt') }}</p>
                }
                @if (quiz.status === 'UPCOMING') {
                  <p>{{ t('take.notYet') }}</p>
                } @else {
                  @if (quiz.timeLimitMinutes !== null) {
                    <p>{{ t('take.clockStarts') }}</p>
                  }
                  @if (shorter(); as minutes) {
                    <p>{{ t(minutes === 1 ? 'take.shorterOne' : 'take.shorterMany', { count: minutes }) }}</p>
                  }
                }
              </div>
            }
            @if (quiz.status === 'OPEN') {
              <button
                uiButton
                variant="primary"
                type="button"
                class="min-h-11 w-full sm:w-auto sm:self-start"
                [loading]="starting()"
                (click)="start()"
              >
                {{ t('student.start') }}
              </button>
            }
            @if (startError()) {
              <p class="text-sm font-medium text-error" role="alert">{{ startError() }}</p>
            }
          }
        }
      } @else if (failure(); as error) {
        <div class="flex flex-col items-start gap-3 py-6" role="alert">
          <p class="text-lg font-semibold">{{ errorText() }}</p>
          <div class="flex flex-wrap gap-2">
            @if (error.status !== 404) {
              <button uiButton type="button" class="min-h-11" (click)="load()">
                <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
              </button>
            }
            <a uiButton variant="ghost" routerLink="/quizzes" class="min-h-11">{{ t('editor.back') }}</a>
          </div>
        </div>
      } @else {
        <div class="flex flex-col gap-3 py-4" role="status">
          <span class="sr-only">{{ t('editor.loading') }}</span>
          <span uiSkeleton class="h-8 w-1/2"></span>
          <span uiSkeleton class="h-40 w-full"></span>
        </div>
      }
    </main>
  `,
})
export default class QuizTake implements QuizLeaveGuarded {
  readonly id = input.required<string>();

  readonly #http = inject(HttpClient);
  readonly #formats = inject(Formats);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly richText = RICH_TEXT_CLASS;
  private readonly running = viewChild(QuizTakeRunning);
  readonly #clock = new QuizClock();

  protected readonly detail = signal<StudentQuizDetail | null>(null);
  protected readonly failure = signal<HttpErrorResponse | null>(null);
  protected readonly starting = signal(false);
  protected readonly startError = signal('');
  protected readonly lost = signal(false);
  /** Of what is on screen: the state and the attempt. */
  #shown: string | undefined;

  protected readonly errorText = computed(() => {
    const error = this.failure();
    const fallback = this.t(error?.status === 404 ? 'editor.notFound' : 'editor.loadFailed');
    return apiErrorMessage(error, fallback);
  });
  protected readonly elsewhere = computed(() => {
    const zone = this.detail()?.timezone;
    return !!zone && differsFromReader(zone);
  });
  protected readonly instructions = computed(() => cleanRichText(this.detail()?.details ?? ''));
  protected readonly facts = computed(() => {
    const quiz = this.detail();
    if (!quiz) return [];
    const { questionCount, totalPoints, timeLimitMinutes } = quiz;
    const number = (value: number) => this.#formats.current().number(value);
    const limit =
      timeLimitMinutes === null
        ? this.t('student.noLimit')
        : `${this.t('schedule.timeLimit')}: ${this.t(timeLimitMinutes === 1 ? 'student.oneMinute' : 'student.manyMinutes', { count: number(timeLimitMinutes) })}`;
    return [
      this.t(questionCount === 1 ? 'count.oneQuestion' : 'count.manyQuestions', { count: number(questionCount) }),
      this.t(totalPoints === 1 ? 'count.onePoint' : 'count.manyPoints', { count: number(totalPoints) }),
      limit,
      ...(quiz.status === 'UPCOMING' ? [this.t('schedule.opens', { when: this.date(quiz.opensAt) })] : []),
      this.t('schedule.closes', { when: this.date(quiz.closesAt) }),
    ];
  });
  /** The minutes there are when the quiz closes before the time limit would end. */
  protected readonly shorter = computed(() => {
    const quiz = this.detail();
    if (quiz?.status !== 'OPEN' || quiz.timeLimitMinutes === null) return null;
    const left = this.#clock.until(quiz.closesAt);
    if (left >= quiz.timeLimitMinutes * MINUTE) return null;
    return Math.max(1, Math.floor(left / MINUTE));
  });
  /** Null without one to read: not handed in, or waiting for the teacher. */
  protected readonly score = computed(() => {
    const quiz = this.detail();
    const score = quiz?.result?.status === 'SCORED' ? quiz.result.score : undefined;
    if (!quiz || score === undefined) return null;
    const formats = this.#formats.current();
    return {
      points: scoreText(formats, score, quiz.totalPoints),
      percent: scorePercent(formats, score, quiz.totalPoints),
    };
  });
  /** The score that counts until a new attempt starts; '' while it can't be seen. */
  protected readonly previousScore = computed(() => {
    const quiz = this.detail();
    if (typeof quiz?.previousScore !== 'number') return '';
    const score = scoreText(this.#formats.current(), quiz.previousScore, quiz.totalPoints);
    return this.t('student.previousScore', { score });
  });
  /** Sent only once the right answers may be read (BR .14). */
  protected readonly review = computed((): GradedQuestion[] =>
    (this.detail()?.review ?? []).map((question, i) => ({ ...question, number: i + 1 })),
  );
  protected readonly written = computed((): GradedQuestion[] =>
    (this.detail()?.written ?? []).map((question) => ({ ...question, type: 'TEXT', optionIds: [], options: [] })),
  );
  protected readonly answeredText = computed(() => {
    const quiz = this.detail();
    if (!quiz) return '';
    return this.t(quiz.questionCount === 1 ? 'take.answeredOne' : 'take.answeredMany', {
      count: quiz.attempt?.answeredCount ?? 0,
      total: quiz.questionCount,
    });
  });

  constructor() {
    const auth = inject(Auth);
    const store = inject(Store);
    const theme = inject(ThemeService);
    inject(SchoolThemeService);
    afterRenderEffect(() => {
      const preference = auth.themePreference();
      if (preference) theme.applyTheme(preference);
    });
    // The sidebar chooses the school whose colours the app wears; without it, the page does.
    if (!store.currentSchool()) {
      void firstValueFrom(this.#http.get<MeSchool[]>('/api/v1/me/schools'))
        .then(([school]) => {
          if (school && !store.currentSchool()) store.currentSchool.set(school);
        })
        .catch(() => undefined);
    }
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
    // Waiting for it to open or close.
    keepFresh(
      () => {
        const quiz = this.detail();
        const border = quiz?.status === 'UPCOMING' ? quiz.opensAt : quiz?.status === 'OPEN' ? quiz.closesAt : null;
        const wait = border ? this.#clock.until(border) : 0;
        return wait > 0 ? wait : null;
      },
      () => {
        const status = this.detail()?.status;
        if (status === 'UPCOMING' || status === 'OPEN') void this.load();
      },
    );
  }

  /** A reading again that fails leaves what there was. */
  protected async load(): Promise<void> {
    const id = this.id();
    this.failure.set(null);
    try {
      const quiz = await firstValueFrom(this.#http.get<StudentQuizDetail>(`/api/v1/me/quizzes/${id}`));
      // One being taken is kept by its own page.
      if (id === this.id() && this.detail()?.status !== 'IN_PROGRESS') this.#show(quiz);
    } catch (error) {
      if (!this.detail()) this.failure.set(error as HttpErrorResponse);
    }
  }

  protected async start(): Promise<void> {
    if (this.starting()) return;
    this.starting.set(true);
    this.startError.set('');
    try {
      this.#show(
        await firstValueFrom(this.#http.post<StudentQuizDetail>(`/api/v1/me/quizzes/${this.id()}/attempt`, {})),
      );
    } catch (error) {
      this.startError.set(apiErrorMessage(error, this.t('take.startFailed')));
      // It may have closed, or been handed in from another device.
      if ((error as HttpErrorResponse).status === 409) await this.load();
    } finally {
      this.starting.set(false);
    }
  }

  protected finish({ quiz, lost }: QuizFinished): void {
    this.lost.set(lost);
    this.#show(quiz);
  }

  protected date(instant: string): string {
    return this.#formats.current().weekdayDateTime(instant, { timeZone: this.detail()?.timezone });
  }

  canLeave(): boolean | Observable<boolean> {
    return this.running()?.canLeave() ?? true;
  }

  /** Another moment takes the focus to its heading; the first one leaves it where it is. */
  #show(quiz: StudentQuizDetail): void {
    this.#clock.sync(quiz.now);
    this.detail.set(quiz);
    const before = this.#shown;
    this.#shown = `${quiz.status} ${quiz.attempt?.id ?? ''}`;
    if (before && before !== this.#shown) {
      afterNextRender(() => this.#host.nativeElement.querySelector<HTMLElement>('h1')?.focus(), {
        injector: this.#injector,
      });
    }
  }
}
