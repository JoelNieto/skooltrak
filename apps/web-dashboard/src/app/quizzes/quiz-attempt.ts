import { Alert, Breadcrumbs, Button, Formats, Icon, Modal, Skeleton, Toast } from '#/ui';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, Injector, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  QuizAttemptDetail,
  QuizAttemptQuestion,
  QuizDetail,
  QuizGradedAnswer,
  QuizScoreChange,
} from '@/api-client-dashboard';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { loaded } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { GradedQuestion, QuizGradedQuestion } from './quiz-graded-question';
import { differsFromReader } from './quiz-schedule-state';
import { scorePercent, scoreText } from './quiz-score';
import { QuizScoreData, QuizScoreDialog } from './quiz-score-dialog';
import type { SavedScore } from './quiz-score-editor';

/** FR-ACA-004.15, .16: one handed-in attempt, as the teacher reads it and changes its points. */
@Component({
  selector: 'app-quiz-attempt',
  imports: [Alert, Breadcrumbs, Button, Icon, QuizGradedQuestion, RouterLink, Skeleton],
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-4' },
  template: `
    <ui-breadcrumbs
      [items]="[
        { label: t('home'), link: '/' },
        { label: t('title'), link: '/quizzes' },
        { label: quizTitle() || t('tabs.results') },
      ]"
    />
    <a
      class="link link-primary inline-flex min-h-11 items-center gap-1 self-start"
      data-testid="attempt-back"
      [routerLink]="['/quizzes', id()]"
      [queryParams]="backParams()"
    >
      <ui-icon name="arrow-left" class="text-sm" /> {{ t('attempt.back') }}
    </a>
    @if (ready(); as attempt) {
      <div class="flex min-w-0 flex-col gap-1">
        <h1 class="text-2xl font-semibold [overflow-wrap:anywhere]">
          {{ attempt.student.firstName }} {{ attempt.student.fatherName }}
        </h1>
        <p class="text-ink-muted [overflow-wrap:anywhere]">
          {{ attempt.classGroup.name }}
          @if (attempt.number > 1 || attempt.superseded) {
            · <span class="whitespace-nowrap">{{ attemptName() }}</span>
          }
        </p>
      </div>
      @if (attempt.superseded) {
        <div uiAlert tone="info" data-testid="attempt-superseded">{{ t('attempt.superseded') }}</div>
      }
      <div class="flex flex-col gap-1" data-testid="attempt-facts">
        <p>{{ t('student.handedIn', { when: submitted() }) }}</p>
        <p class="font-semibold" data-testid="attempt-score">{{ score() }}</p>
        @if (elsewhere()) {
          <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: timeZone() ?? '' }) }}</p>
        }
      </div>
      @if (attempt.autoSubmitted) {
        <div uiAlert tone="info">{{ t('attempt.timeRanOut') }}</div>
      }
      @for (row of questions(); track row.view.id) {
        <app-quiz-graded-question [question]="row.view">
          @if (row.byHand) {
            <p class="text-sm text-ink-muted" data-testid="graded-by-hand">{{ row.byHand }}</p>
          }
          @if (row.history.length) {
            <details data-testid="graded-history">
              <summary class="min-h-11 cursor-pointer py-2.5 text-sm font-semibold">{{ t('change.history') }}</summary>
              <ol class="flex flex-col gap-2">
                @for (change of row.history; track $index) {
                  <li class="flex flex-col rounded-lg border border-line px-3 py-2 text-sm [overflow-wrap:anywhere]">
                    <span class="font-medium">{{ change.points }}</span>
                    <span class="text-ink-muted">{{ change.who }}</span>
                    @if (change.reason) {
                      <span>{{ t('change.reason', { reason: change.reason }) }}</span>
                    }
                  </li>
                }
              </ol>
            </details>
          }
          @if (row.action) {
            <button
              uiButton
              type="button"
              class="min-h-11 self-start"
              [attr.aria-label]="row.actionLabel"
              [attr.data-change]="row.view.number"
              (click)="change(row.source)"
            >
              <ui-icon name="pencil" class="text-sm" /> {{ row.action }}
            </button>
          }
        </app-quiz-graded-question>
      }
    } @else if (attempt.error()) {
      <div class="flex flex-col items-start gap-3 py-6" role="alert">
        <p class="text-lg font-semibold">{{ errorText() }}</p>
        @if (!notFound()) {
          <button uiButton type="button" class="min-h-11" (click)="attempt.reload()">
            <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
          </button>
        }
      </div>
    } @else {
      <div class="flex flex-col gap-3 py-4" role="status">
        <span class="sr-only">{{ t('attempt.loading') }}</span>
        <span uiSkeleton class="h-8 w-1/2"></span>
        <span uiSkeleton class="h-40 w-full"></span>
      </div>
    }
  `,
})
export default class QuizAttempt {
  readonly id = input.required<string>();
  readonly attemptId = input.required<string>();

  readonly #formats = inject(Formats);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);

  readonly #http = inject(HttpClient);
  readonly #modal = inject(Modal);
  readonly #toast = inject(Toast);
  readonly #injector = inject(Injector);
  /** Closes the dialog that is open with the page. */
  #dismiss: (() => void) | null = null;

  protected readonly attempt = httpResource<QuizAttemptDetail>(
    () => `/api/v1/quizzes/${this.id()}/attempts/${this.attemptId()}`,
  );
  /** For the quiz's title and the school's clock. */
  readonly #quiz = httpResource<QuizDetail>(() => `/api/v1/quizzes/${this.id()}`);
  protected readonly ready = computed(() => (this.#quiz.isLoading() ? undefined : loaded(this.attempt)));
  protected readonly quizTitle = computed(() => loaded(this.#quiz)?.title ?? '');
  protected readonly timeZone = computed(() => loaded(this.#quiz)?.timezone);
  protected readonly elsewhere = computed(() => {
    const zone = this.timeZone();
    return !!zone && differsFromReader(zone);
  });
  protected readonly notFound = computed(() => (this.attempt.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly errorText = loadErrorText(
    () => this.attempt.error(),
    this.#i18n.language,
    () => this.t('attempt.loadFailed'),
  );
  protected readonly backParams = computed(() => {
    const group = loaded(this.attempt)?.classGroup.id;
    return { tab: 'results', ...(group && { group }) };
  });
  protected readonly submitted = computed(() => {
    const attempt = loaded(this.attempt);
    if (!attempt) return '';
    return this.#formats.current().weekdayDateTime(attempt.submittedAt, { timeZone: this.timeZone() });
  });
  protected readonly attemptName = computed(() => {
    const number = this.#formats.current().number(loaded(this.attempt)?.number ?? 1);
    return this.t('extension.attempt', { number });
  });
  protected readonly score = computed(() => {
    const attempt = loaded(this.attempt);
    if (!attempt) return '';
    const { score, totalPoints, leftToGrade } = attempt;
    if (score === null) {
      // One that was replaced isn't waiting for anything.
      if (attempt.superseded) return this.t('attempt.noScore');
      if (!leftToGrade) return this.t('results.waiting');
      return this.t(leftToGrade === 1 ? 'results.oneWaiting' : 'results.manyWaiting', { count: leftToGrade });
    }
    const formats = this.#formats.current();
    return `${this.t('results.score')}: ${scoreText(formats, score, totalPoints)} · ${scorePercent(formats, score, totalPoints)}`;
  });
  protected readonly questions = computed(() => {
    const superseded = loaded(this.attempt)?.superseded ?? false;
    return (loaded(this.attempt)?.questions ?? []).map((question) => {
      const { number, type, earned } = question;
      const grading = type === 'TEXT' && earned === null;
      return {
        source: question,
        view: {
          ...question,
          options: question.options.map(({ id, option, isCorrect }) => ({ id, text: option, isCorrect })),
          ungradable: superseded,
        } satisfies GradedQuestion,
        byHand: this.#byHand(question),
        history: question.history.map((change) => this.#change(change)),
        // Without an answer there is nothing to grade.
        action: question.answerId && !superseded ? this.t(grading ? 'change.grade' : 'change.action') : '',
        actionLabel: this.t(grading ? 'change.gradeFor' : 'change.actionFor', { number }),
      };
    });
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.#dismiss?.());
  }

  #when(instant: string): string {
    return this.#formats.current().weekdayDateTime(instant, { timeZone: this.timeZone() });
  }

  #byHand({ gradedByHand, gradedAt, gradedBy }: QuizAttemptQuestion): string {
    if (!gradedByHand || !gradedAt) return '';
    const when = this.#when(gradedAt);
    return gradedBy ? this.t('change.byHand', { name: gradedBy, when }) : this.t('change.byHandWhen', { when });
  }

  #change({ previous, points, reason, author, createdAt }: QuizScoreChange) {
    const number = (value: number) => this.#formats.current().number(value);
    const before = previous === null ? this.t('graded.waiting') : number(previous);
    const after = this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count: number(points) });
    return {
      points: `${before} → ${after}`,
      who: [author, this.#when(createdAt)].filter(Boolean).join(' · '),
      reason,
    };
  }

  /** The answer's grade, as the attempt has it. */
  #scoreOf({ answerId, version, earned, comment }: QuizAttemptQuestion): SavedScore {
    return { id: answerId as string, version: version as string, points: earned, comment };
  }

  protected change(question: QuizAttemptQuestion): void {
    const attempt = loaded(this.attempt);
    const quiz = loaded(this.#quiz);
    if (!attempt || !quiz) return;
    const written = quiz.questions.some((q) => q.type === 'TEXT');
    // A written answer is read with the right answers turned off too.
    let commentHint: QuizScoreData['commentHint'] = written ? 'score.whenPublished' : 'score.whenClosed';
    if (question.type !== 'TEXT' && !quiz.showAnswers) commentHint = 'score.never';
    const data: QuizScoreData = {
      answer: this.#scoreOf(question),
      max: question.points,
      reasonRequired: attempt.reasonRequired,
      commentHint,
      reload: async () => {
        const fresh = await this.#refresh();
        const now = fresh.questions.find((q) => q.id === question.id);
        return now?.answerId ? this.#scoreOf(now) : null;
      },
    };
    const ref = this.#modal.open<QuizGradedAnswer | false, QuizScoreDialog>(QuizScoreDialog, {
      title: () => this.t('change.title', { number: question.number }),
      size: 'small',
      data,
      injector: this.#injector,
    });
    this.#dismiss = () => ref.close(false);
    ref.closed.subscribe((graded) => {
      this.#dismiss = null;
      if (!graded) return;
      this.#toast.showSuccess(this.t('grade.saved'));
      // In place: the page keeps what is on it, and so the scroll.
      void this.#refresh().catch(() => this.attempt.reload());
    });
  }

  async #refresh(): Promise<QuizAttemptDetail> {
    const id = this.attemptId();
    const fresh = await firstValueFrom(
      this.#http.get<QuizAttemptDetail>(`/api/v1/quizzes/${this.id()}/attempts/${id}`),
    );
    if (id === this.attemptId()) this.attempt.set(fresh);
    return fresh;
  }
}
