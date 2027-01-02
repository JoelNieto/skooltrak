/**
 * The points, comment and reason of one answer as a teacher writes them (ACA-004 FR .14, .16, BR .12): what
 * the grading page and the dialog of an attempt share. `quiz-score-fields` draws it.
 */
import { Formats } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Signal, signal } from '@angular/core';
import { form, maxLength, validate } from '@angular/forms/signals';
import type { GradeQuizAnswerInput, QuizGradedAnswer } from '@/api-client-dashboard';
import { isQuizAnswerPoints, QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { ShownError, shownError } from '../core/api-error-message';
import { refusalText } from '../gradebook/refusal-text';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

/** An answer's grade as the server has it. */
export interface SavedScore {
  id: string;
  /** Null while it waits to be graded. */
  points: number | null;
  comment: string | null;
  version: string;
}

/** What was typed as points, with a comma or a point; null when it isn't a number. */
export function parsePoints(text: string): number | null {
  const value = text.trim().replace(',', '.');
  return /^(\d+(\.\d*)?|\.\d+)$/.test(value) ? Number(value) : null;
}

const samePoints = (text: string, points: number | null) =>
  text.trim() ? points !== null && parsePoints(text) === points : points === null;

const sameComment = (text: string, comment: string | null) => text.trim() === (comment ?? '');

export type ScoreEditor = ReturnType<typeof scoreEditor>;

/** Call it in an injection context. `reset` gives it the answer to work on. */
export function scoreEditor({ max, reasonRequired }: { max: Signal<number>; reasonRequired: Signal<boolean> }) {
  const http = inject(HttpClient);
  const formats = inject(Formats);
  const i18n = inject(I18n);
  const t = i18n.area(QUIZZES_TEXTS);
  const number = (value: number) => formats.current().number(value);

  const saved = signal<SavedScore | null>(null);
  const model = signal({ points: '', comment: '', reason: '' });
  const busy = signal(false);
  /** The server asked for a reason that the page didn't think was needed: it was published meanwhile. */
  const insisted = signal(false);
  const failure = signal<ShownError<'score.failed'> | null>(null);
  /** What the answer has now, after someone else changed it. */
  const conflict = signal<SavedScore | null>(null);

  const askReason = computed(() => {
    const answer = saved();
    const points = parsePoints(model().points);
    return (reasonRequired() || insisted()) && !!answer && points !== null && points !== answer.points;
  });

  const fields = form(model, (path) => {
    validate(path.points, ({ value }) => {
      if (!value().trim()) return { kind: 'required', message: t('score.pointsRequired') };
      return isQuizAnswerPoints(parsePoints(value()), max())
        ? undefined
        : { kind: 'points', message: t('score.pointsInvalid', { max: number(max()) }) };
    });
    maxLength(path.comment, QUIZ_LIMITS.commentLength);
    validate(path.reason, ({ value }) => {
      const length = value().trim().length;
      const { minReasonLength: min, maxReasonLength } = QUIZ_LIMITS;
      return !askReason() || (length >= min && length <= maxReasonLength)
        ? undefined
        : { kind: 'reason', message: t('score.reasonInvalid', { min, max: maxReasonLength }) };
    });
  });

  const draftOf = (answer: SavedScore | null) => ({
    points: answer?.points === null || !answer ? '' : number(answer.points),
    comment: answer?.comment ?? '',
    reason: '',
  });

  const reset = (answer: SavedScore | null) => {
    saved.set(answer);
    insisted.set(false);
    failure.set(null);
    conflict.set(null);
    fields().reset(draftOf(answer));
  };

  const dirty = computed(() => {
    const answer = saved();
    if (!answer) return false;
    const { points, comment, reason } = model();
    return (
      !samePoints(points, answer.points) || !sameComment(comment, answer.comment) || (askReason() && !!reason.trim())
    );
  });

  /** Takes what the other person saved, keeping what was typed here. */
  const merge = (now: SavedScore) => {
    const before = saved() as SavedScore;
    const typed = model();
    const fresh = draftOf(now);
    saved.set(now);
    model.set({
      points: samePoints(typed.points, before.points) ? fresh.points : typed.points,
      comment: sameComment(typed.comment, before.comment) ? fresh.comment : typed.comment,
      reason: typed.reason,
    });
  };

  return {
    fields,
    saved: saved.asReadonly(),
    max,
    busy: busy.asReadonly(),
    dirty,
    askReason,
    error: computed(() => {
      const shown = failure();
      return shown ? shownError(shown, i18n, t) : '';
    }),
    changed: computed(() => {
      const now = conflict();
      if (!now) return '';
      const points =
        now.points === null
          ? t('score.changedWaiting')
          : t('score.changedPoints', {
              points: t(now.points === 1 ? 'count.onePoint' : 'count.manyPoints', { count: number(now.points) }),
            });
      return now.comment ? `${points}. ${t('score.changedComment', { comment: now.comment })}` : points;
    }),
    reset,
    giveAll: () => model.update((draft) => ({ ...draft, points: number(max()) })),
    /**
     * Saves it. `'invalid'` when a field stops it; null when it wasn't saved, with the reason on screen.
     * `reload` reads the answer again, for when someone else changed it first.
     */
    async submit(reload: () => Promise<SavedScore | null>): Promise<QuizGradedAnswer | 'invalid' | null> {
      const answer = saved();
      if (busy() || !answer) return null;
      fields().markAsTouched();
      if (fields().invalid()) return 'invalid';
      const { points, comment, reason } = model();
      const body: GradeQuizAnswerInput = {
        points: parsePoints(points) as number,
        comment: comment.trim(),
        version: answer.version,
        ...(askReason() && { reason: reason.trim() }),
      };
      busy.set(true);
      failure.set(null);
      conflict.set(null);
      try {
        const graded = await firstValueFrom(http.patch<QuizGradedAnswer>(`/api/v1/quiz-answers/${answer.id}`, body));
        if (saved()?.id === answer.id) reset(graded);
        return graded;
      } catch (error) {
        if (saved()?.id !== answer.id) return null;
        const response = error as HttpErrorResponse;
        const code = response.error?.code;
        if (code === 'QUIZ_ANSWER_CHANGED') {
          const now = await reload().catch(() => null);
          if (now && saved()?.id === answer.id) {
            merge(now);
            conflict.set(now);
            return null;
          }
        }
        if (code === 'QUIZ_REASON_REQUIRED') insisted.set(true);
        failure.set({ key: 'score.failed', apiText: refusalText(response, ''), language: i18n.language() });
        return null;
      } finally {
        busy.set(false);
      }
    },
  };
}
