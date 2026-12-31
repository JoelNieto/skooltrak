/** What the student's screens of a quiz share, apart from the components (ACA-004). */
import { DestroyRef, effect, inject, untracked } from '@angular/core';
import type { StudentQuizAnswer, StudentQuizQuestion } from '@/api-client-dashboard';
import { cleanRichText } from '@/shared';
import type { PaperAnswer, PaperAnswers, PaperQuestion } from './quiz-paper';

export function paperOf(questions: readonly StudentQuizQuestion[]): PaperQuestion[] {
  return questions.map((question, i) => ({
    key: question.id,
    number: i + 1,
    type: question.type,
    text: cleanRichText(question.text),
    points: question.points,
    options: question.options.map((option) => ({ key: option.id, text: option.text })),
  }));
}

const fromServer = (answer: StudentQuizAnswer): PaperAnswer => ({
  chosen: answer.optionIds,
  written: answer.text ?? '',
});

/** The server's answers, except where what is on the page is newer. */
export function mergeAnswers(
  local: PaperAnswers,
  server: readonly StudentQuizAnswer[],
  keepsLocal: (question: string) => boolean = () => false,
): PaperAnswers {
  const merged: Record<string, PaperAnswer> = {};
  for (const answer of server) merged[answer.questionId] = fromServer(answer);
  for (const [question, answer] of Object.entries(local)) {
    if (keepsLocal(question)) merged[question] = answer;
  }
  return merged;
}

export const isAnswered = (answer: PaperAnswer | undefined): boolean =>
  !!answer && (answer.chosen.length > 0 || answer.written.trim() !== '');

const EVERY_MS = 60_000;

/**
 * Keeps a page that shows times true: `refresh` at the next moment something changes, and at least every
 * minute; nothing while the page is hidden, and at once when it is back. Call it in an injection context.
 * `untilNext` gives the milliseconds to that moment, or null.
 */
export function keepFresh(untilNext: () => number | null, refresh: () => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    if (document.hidden) return;
    const next = untracked(untilNext);
    timer = setTimeout(
      () => {
        refresh();
        schedule();
      },
      Math.min(EVERY_MS, Math.max(500, next ?? EVERY_MS)),
    );
  };
  const onVisibility = () => {
    if (!document.hidden) refresh();
    schedule();
  };
  document.addEventListener('visibilitychange', onVisibility);
  effect(() => {
    // Again when what is shown changes.
    untilNext();
    schedule();
  });
  inject(DestroyRef).onDestroy(() => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  });
}
