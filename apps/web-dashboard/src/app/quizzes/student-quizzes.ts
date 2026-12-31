import { Button, Card, CardBody, EmptyState, Formats, Icon, Skeleton } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { StudentQuizItem, StudentQuizList } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizClock } from './quiz-clock';
import { differsFromReader } from './quiz-schedule-state';
import { scoreText } from './quiz-score';
import { keepFresh } from './student-quiz-state';

/** When each quiz of the list changes by itself: it opens, it closes or its time runs out (and the grace). */
const borderOf = (quiz: StudentQuizItem): string | undefined => {
  if (quiz.status === 'UPCOMING') return quiz.opensAt;
  if (quiz.status === 'OPEN') return quiz.closesAt;
  return quiz.status === 'IN_PROGRESS' ? quiz.attempt?.deadlineAt : undefined;
};

const MINUTE = 60_000;

/** FR-ACA-004.8: the quizzes a student has, open, upcoming and past. */
@Component({
  selector: 'app-student-quizzes',
  imports: [Button, Card, CardBody, EmptyState, Icon, RouterLink, Skeleton],
  host: { class: 'flex flex-col gap-6' },
  template: `
    @if (list(); as list) {
      @if (elsewhere()) {
        <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: list.timezone }) }}</p>
      }
      @for (section of sections(); track section.id) {
        <section class="flex flex-col gap-3" [attr.data-testid]="'student-quizzes-' + section.id">
          <h2 class="text-lg font-semibold">{{ t(section.title) }}</h2>
          <ul class="flex flex-col gap-3">
            @for (quiz of section.quizzes; track quiz.id) {
              <li uiCard data-testid="student-quiz">
                <div uiCardBody class="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <h3 class="font-semibold [overflow-wrap:anywhere]">
                      <a
                        class="link link-hover inline-flex min-h-11 items-center"
                        [routerLink]="['/quizzes', quiz.id, 'take']"
                      >
                        {{ quiz.title }}
                      </a>
                    </h3>
                    <p class="text-sm text-ink-muted [overflow-wrap:anywhere]">{{ quiz.course.name }}</p>
                    <p class="text-sm text-ink-muted">{{ facts(quiz) }}</p>
                    <p class="text-sm font-medium">{{ when(quiz) }}</p>
                    @if (result(quiz); as result) {
                      <p class="text-sm font-semibold" data-testid="student-quiz-result">{{ result }}</p>
                    }
                    @if (timeLeft(quiz); as left) {
                      <p class="flex items-center gap-1 text-sm font-medium"><ui-icon name="timer" /> {{ left }}</p>
                    }
                  </div>
                  @if (quiz.status === 'OPEN' || quiz.status === 'IN_PROGRESS') {
                    <a
                      uiButton
                      variant="primary"
                      class="min-h-11"
                      [routerLink]="['/quizzes', quiz.id, 'take']"
                      [attr.aria-label]="
                        t(quiz.status === 'OPEN' ? 'student.startFor' : 'student.continueFor', { title: quiz.title })
                      "
                    >
                      {{ t(quiz.status === 'OPEN' ? 'student.start' : 'student.continue') }}
                    </a>
                  }
                </div>
              </li>
            }
          </ul>
        </section>
      } @empty {
        <lib-empty-state icon="list-checks" [title]="t('list.empty')" [description]="t('student.emptyHint')" />
      }
    } @else if (quizzes.error()) {
      <div class="flex flex-col items-start gap-3" role="alert">
        <p class="font-semibold">{{ t('student.loadFailed') }}</p>
        <button uiButton type="button" class="min-h-11" (click)="quizzes.reload()">
          <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
        </button>
      </div>
    } @else {
      <div class="flex flex-col gap-3" role="status">
        <span class="sr-only">{{ t('student.loading') }}</span>
        <span uiSkeleton class="h-28 w-full"></span>
        <span uiSkeleton class="h-28 w-full"></span>
      </div>
    }
  `,
})
export class StudentQuizzes {
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #formats = inject(Formats);
  readonly #clock = new QuizClock();

  protected readonly quizzes = httpResource<StudentQuizList>(() => '/api/v1/me/quizzes');
  /** A reading again that fails leaves what there was. */
  protected readonly list = linkedSignal<StudentQuizList | undefined, StudentQuizList | undefined>({
    source: () => {
      const list = loaded(this.quizzes);
      if (list) this.#clock.sync(list.now);
      return list;
    },
    computation: (list, previous) => list ?? previous?.value,
  });
  readonly #tick = signal(Date.now());

  protected readonly sections = computed(() => {
    const data = this.list()?.data ?? [];
    return (
      [
        { id: 'open', title: 'student.open', statuses: ['OPEN', 'IN_PROGRESS'] },
        { id: 'upcoming', title: 'student.upcoming', statuses: ['UPCOMING'] },
        { id: 'past', title: 'student.past', statuses: ['HANDED_IN', 'MISSED'] },
      ] as const
    )
      .map(({ id, title, statuses }) => ({
        id,
        title,
        quizzes: data.filter((quiz) => (statuses as readonly string[]).includes(quiz.status)),
      }))
      .filter((section) => section.quizzes.length);
  });

  protected readonly elsewhere = computed(() => {
    const zone = this.list()?.timezone;
    return !!zone && differsFromReader(zone);
  });

  constructor() {
    keepFresh(
      () => {
        const waits = (this.list()?.data ?? []).flatMap((quiz) => {
          const border = borderOf(quiz);
          const wait = border ? this.#clock.until(border) : 0;
          return wait > 0 ? [wait] : [];
        });
        return waits.length ? Math.min(...waits) : null;
      },
      () => this.quizzes.reload(),
    );
    const timer = setInterval(() => this.#tick.set(Date.now()), 15_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected facts(quiz: StudentQuizItem): string {
    const number = (value: number) => this.#formats.current().number(value);
    const { questionCount, totalPoints, timeLimitMinutes } = quiz;
    return [
      this.t(questionCount === 1 ? 'count.oneQuestion' : 'count.manyQuestions', { count: number(questionCount) }),
      this.t(totalPoints === 1 ? 'count.onePoint' : 'count.manyPoints', { count: number(totalPoints) }),
      timeLimitMinutes === null
        ? this.t('student.noLimit')
        : this.t(timeLimitMinutes === 1 ? 'student.oneMinute' : 'student.manyMinutes', {
            count: number(timeLimitMinutes),
          }),
    ].join(' · ');
  }

  protected when(quiz: StudentQuizItem): string {
    const timeZone = this.list()?.timezone;
    const date = (instant: string) => this.#formats.current().weekdayDateTime(instant, { timeZone });
    if (quiz.status === 'UPCOMING') return this.t('schedule.opens', { when: date(quiz.opensAt) });
    if (quiz.status === 'MISSED') return this.t('student.missed');
    if (quiz.status !== 'HANDED_IN') return this.t('schedule.closes', { when: date(quiz.closesAt) });
    const handedIn = this.t('student.handedIn', { when: date(quiz.attempt?.submittedAt ?? quiz.closesAt) });
    return quiz.attempt?.autoSubmitted ? `${handedIn} · ${this.t('student.byTime')}` : handedIn;
  }

  /** The score of a handed-in quiz, or that it waits for the teacher (FR .17). */
  protected result({ result, totalPoints }: StudentQuizItem): string {
    if (!result) return '';
    if (result.status === 'WAITING' || result.score === undefined) return this.t('student.waiting');
    return this.t('student.score', { score: scoreText(this.#formats.current(), result.score, totalPoints) });
  }

  /** Of an attempt in progress: always with a time limit, else in the last hour. */
  protected timeLeft(quiz: StudentQuizItem): string | null {
    this.#tick();
    if (quiz.status !== 'IN_PROGRESS' || !quiz.attempt) return null;
    const remaining = this.#clock.until(quiz.attempt.deadlineAt);
    if (remaining <= 0 || (quiz.timeLimitMinutes === null && remaining > 60 * MINUTE)) return null;
    return this.t('student.minutesLeft', { count: Math.ceil(remaining / MINUTE) });
  }
}
