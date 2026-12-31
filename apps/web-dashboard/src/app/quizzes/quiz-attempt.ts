import { Alert, Breadcrumbs, Button, Formats, Icon, Skeleton } from '#/ui';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { QuizAttemptDetail, QuizDetail } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { loaded } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { GradedQuestion, QuizGradedQuestion } from './quiz-graded-question';
import { differsFromReader } from './quiz-schedule-state';
import { scorePercent, scoreText } from './quiz-score';

/** FR-ACA-004.15: one handed-in attempt, as the teacher reads it. */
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
        <p class="text-ink-muted [overflow-wrap:anywhere]">{{ attempt.classGroup.name }}</p>
      </div>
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
      @for (question of questions(); track question.id) {
        <app-quiz-graded-question [question]="question" />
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
  protected readonly notFound = computed(
    () => (this.attempt.error() as HttpErrorResponse | undefined)?.status === 404,
  );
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
  protected readonly score = computed(() => {
    const attempt = loaded(this.attempt);
    if (!attempt) return '';
    const { score, totalPoints, leftToGrade } = attempt;
    if (score === null) {
      if (!leftToGrade) return this.t('results.waiting');
      return this.t(leftToGrade === 1 ? 'results.oneWaiting' : 'results.manyWaiting', { count: leftToGrade });
    }
    const formats = this.#formats.current();
    return `${this.t('results.score')}: ${scoreText(formats, score, totalPoints)} · ${scorePercent(formats, score, totalPoints)}`;
  });
  protected readonly questions = computed((): GradedQuestion[] =>
    (loaded(this.attempt)?.questions ?? []).map((question) => ({
      ...question,
      options: question.options.map(({ id, option, isCorrect }) => ({ id, text: option, isCorrect })),
    })),
  );
}
