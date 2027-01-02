import { Breadcrumbs, Button, Card, CardBody, EditorViewer, Icon, Skeleton } from '#/ui';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SharedQuizDetail } from '@/api-client-dashboard';
import { cleanRichText } from '@/shared';
import Auth from '../auth/auth';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { loaded } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { quizCopier } from './quiz-copy';
import { quizCounts } from './quiz-counts';
import { optionLabel, RICH_TEXT_CLASS } from './quiz-paper';

/** FR-ACA-004.24: a quiz another teacher shared, to read and to copy. */
@Component({
  selector: 'app-quiz-shared',
  imports: [Breadcrumbs, Button, Card, CardBody, EditorViewer, Icon, RouterLink, Skeleton],
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-4' },
  template: `
    <ui-breadcrumbs [items]="breadcrumbs()" />
    <a
      class="link link-primary inline-flex min-h-11 items-center gap-1 self-start"
      data-testid="shared-back"
      routerLink="/quizzes"
      [queryParams]="backParams()"
    >
      <ui-icon name="arrow-left" class="text-sm" /> {{ t(isAdmin() ? 'editor.back' : 'shared.back') }}
    </a>
    @if (ready(); as quiz) {
      <div class="flex min-w-0 flex-col gap-1">
        <h1 class="text-2xl font-semibold [overflow-wrap:anywhere]">{{ quiz.title }}</h1>
        <p class="text-ink-muted [overflow-wrap:anywhere]">{{ quiz.course.name }}</p>
        @if (quiz.teacher) {
          <p class="text-ink-muted [overflow-wrap:anywhere]">{{ t('shared.by', { teacher: quiz.teacher }) }}</p>
        }
      </div>
      <button uiButton variant="primary" type="button" class="min-h-11 self-start max-sm:self-stretch" (click)="copy(quiz)">
        <ui-icon name="copy" /> {{ t('shared.copy') }}
      </button>
      <div class="flex flex-col gap-1" data-testid="shared-facts">
        <p class="font-medium">{{ totals() }}</p>
        @if (timeLimit()) {
          <p>{{ t('schedule.timeLimit') }}: {{ timeLimit() }}</p>
        }
        <p>{{ t('schedule.layout') }}: {{ t(quiz.oneAtATime ? 'schedule.oneAtATime' : 'schedule.allAtOnce') }}</p>
      </div>
      @if (instructions()) {
        <section class="flex flex-col gap-2" data-testid="shared-instructions">
          <h2 class="text-lg font-semibold">{{ t('editor.instructions') }}</h2>
          <lib-editor-viewer [class]="richText" [innerHTML]="instructions()" />
        </section>
      }
      <section class="flex flex-col gap-3">
        <h2 class="text-lg font-semibold">{{ t('editor.questions') }}</h2>
        @for (question of questions(); track question.id) {
          <article uiCard data-testid="shared-question">
            <div uiCardBody class="flex min-w-0 flex-col gap-3">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 class="font-semibold">{{ t('question.number', { number: question.number }) }}</h3>
                <span class="text-sm text-ink-muted">{{ question.meta }}</span>
              </div>
              @if (question.text) {
                <lib-editor-viewer [class]="richText" [innerHTML]="question.text" />
              } @else {
                <p class="text-ink-muted">{{ t('paper.noText') }}</p>
              }
              @if (question.written) {
                <p class="text-sm text-ink-muted">{{ t('shared.written') }}</p>
              } @else {
                <ul class="flex flex-col gap-2">
                  @for (option of question.options; track option.id) {
                    <li
                      class="flex flex-col gap-0.5 rounded-lg border px-3 py-2"
                      data-testid="shared-option"
                      [class]="option.isCorrect ? 'border-action bg-action-subtle' : 'border-line'"
                    >
                      <span class="[overflow-wrap:anywhere]">{{ option.label }}</span>
                      @if (option.isCorrect) {
                        <span class="inline-flex items-center gap-1 text-sm font-medium">
                          <ui-icon name="check" class="text-sm text-success" /> {{ t('graded.rightAnswer') }}
                        </span>
                      }
                    </li>
                  }
                </ul>
              }
            </div>
          </article>
        } @empty {
          <p class="text-sm text-ink-muted">{{ t('editor.noQuestions') }}</p>
        }
      </section>
    } @else if (quiz.error()) {
      <div class="flex flex-col items-start gap-3 py-6" role="alert">
        <p class="text-lg font-semibold">{{ notFound() ? t('shared.notFound') : errorText() }}</p>
        @if (!notFound()) {
          <button uiButton type="button" class="min-h-11" (click)="quiz.reload()">
            <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
          </button>
        }
      </div>
    } @else {
      <div class="flex flex-col gap-3 py-4" role="status">
        <span class="sr-only">{{ t('editor.loading') }}</span>
        <span uiSkeleton class="h-8 w-1/2"></span>
        <span uiSkeleton class="h-40 w-full"></span>
      </div>
    }
  `,
})
export default class QuizShared {
  readonly id = input.required<string>();

  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  readonly #auth = inject(Auth);
  readonly #copy = quizCopier();
  readonly #counts = quizCounts();
  protected readonly richText = RICH_TEXT_CLASS;

  protected readonly quiz = httpResource<SharedQuizDetail>(() => `/api/v1/quizzes/shared/${this.id()}`);
  protected readonly ready = computed(() => loaded(this.quiz));
  protected readonly notFound = computed(() => (this.quiz.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly errorText = loadErrorText(
    () => this.quiz.error(),
    this.#i18n.language,
    () => this.t('editor.loadFailed'),
  );
  /** An administrator has no second tab to return to. */
  protected readonly isAdmin = computed(() => this.#auth.isAdmin());
  protected readonly backParams = computed(() => (this.isAdmin() ? {} : { tab: 'shared' }));

  /** The quiz's own step only once there is a title. */
  protected readonly breadcrumbs = computed(() => {
    const trail = [
      { label: this.t('home'), link: '/' },
      { label: this.t('title'), link: '/quizzes' },
    ];
    const title = this.ready()?.title;
    return title ? [...trail, { label: title }] : trail;
  });

  protected readonly instructions = computed(() => cleanRichText(this.ready()?.details ?? ''));
  protected readonly totals = computed(() => {
    const questions = this.ready()?.questions ?? [];
    const points = questions.reduce((sum, q) => sum + (q.points ?? 0), 0);
    return `${this.#counts.questions(questions.length)} · ${this.#counts.points(points)}`;
  });
  protected readonly timeLimit = computed(() => {
    const minutes = this.ready()?.timeLimitMinutes;
    if (!minutes) return '';
    const key = minutes === 1 ? 'student.oneMinute' : 'student.manyMinutes';
    return this.t(key, { count: this.#counts.number(minutes) });
  });
  protected readonly questions = computed(() =>
    (this.ready()?.questions ?? []).map((q, i) => ({
      id: q.id,
      number: i + 1,
      meta: `${this.t(`type.${q.type}`)} · ${q.points === null ? this.t('count.noPoints') : this.#counts.points(q.points)}`,
      text: cleanRichText(q.question),
      written: q.type === 'TEXT',
      options: q.options.map((o) => ({
        id: o.id,
        label: optionLabel(q.type, o.option, this.t),
        isCorrect: o.isCorrect,
      })),
    })),
  );

  protected copy({ id, title }: SharedQuizDetail): void {
    // The source's course isn't the caller's: the dialog starts without one.
    this.#copy.open({ id, title, courseId: '', course: null });
  }
}
