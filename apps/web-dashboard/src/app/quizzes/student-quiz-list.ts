import { Formats } from '#/ui';
import { httpResource } from '@angular/common/http';
import { computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import type { StudentQuizItem, StudentQuizList } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizClock } from './quiz-clock';
import { keepFresh } from './student-quiz-state';

/** When each quiz of the list changes by itself: it opens, it closes or its time runs out (and the grace). */
const borderOf = (quiz: StudentQuizItem): string | undefined => {
  if (quiz.status === 'UPCOMING') return quiz.opensAt;
  if (quiz.status === 'OPEN') return quiz.closesAt;
  return quiz.status === 'IN_PROGRESS' ? quiz.attempt?.deadlineAt : undefined;
};

const MINUTE = 60_000;

/**
 * A student's quizzes, kept true while on screen: what *Quizzes* and the home share (FR-ACA-004.8, .21).
 * Call it in an injection context.
 */
export function studentQuizList(url: string) {
  const t = inject(I18n).area(QUIZZES_TEXTS);
  const formats = inject(Formats);
  const clock = new QuizClock();
  const quizzes = httpResource<StudentQuizList>(() => url);
  /** A reading again that fails leaves what there was. */
  const list = linkedSignal<StudentQuizList | undefined, StudentQuizList | undefined>({
    source: () => {
      const list = loaded(quizzes);
      if (list) clock.sync(list.now);
      return list;
    },
    computation: (list, previous) => list ?? previous?.value,
  });
  const tick = signal(Date.now());

  keepFresh(
    () => {
      const waits = (list()?.data ?? []).flatMap((quiz) => {
        const border = borderOf(quiz);
        const wait = border ? clock.until(border) : 0;
        return wait > 0 ? [wait] : [];
      });
      return waits.length ? Math.min(...waits) : null;
    },
    () => quizzes.reload(),
  );
  const timer = setInterval(() => tick.set(Date.now()), 15_000);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));

  /** In the school's zone. */
  const when = (quiz: StudentQuizItem): string => {
    const timeZone = list()?.timezone;
    const date = (instant: string) => formats.current().weekdayDateTime(instant, { timeZone });
    if (quiz.status === 'UPCOMING') return t('schedule.opens', { when: date(quiz.opensAt) });
    if (quiz.status === 'MISSED') return t('student.missed');
    if (quiz.status !== 'HANDED_IN') return t('schedule.closes', { when: date(quiz.closesAt) });
    const handedIn = t('student.handedIn', { when: date(quiz.attempt?.submittedAt ?? quiz.closesAt) });
    return quiz.attempt?.autoSubmitted ? `${handedIn} · ${t('student.byTime')}` : handedIn;
  };

  /** Of an attempt in progress: always with a time limit, else in the last hour. */
  const timeLeft = computed(() => {
    tick();
    return (quiz: StudentQuizItem): string | null => {
      if (quiz.status !== 'IN_PROGRESS' || !quiz.attempt) return null;
      const remaining = clock.until(quiz.attempt.deadlineAt);
      if (remaining <= 0 || (quiz.timeLimitMinutes === null && remaining > 60 * MINUTE)) return null;
      return t('student.minutesLeft', { count: Math.ceil(remaining / MINUTE) });
    };
  });

  return { quizzes, list, when, timeLeft: (quiz: StudentQuizItem) => timeLeft()(quiz) };
}
