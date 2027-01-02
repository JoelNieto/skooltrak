import { Formats } from '#/ui';
import { inject } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

/** How many questions and points a quiz has, in the reader's words. Call it in an injection context. */
export function quizCounts() {
  const formats = inject(Formats);
  const t = inject(I18n).area(QUIZZES_TEXTS);
  const number = (value: number) => formats.current().number(value);
  return {
    number,
    questions: (count: number) =>
      t(count === 1 ? 'count.oneQuestion' : 'count.manyQuestions', { count: number(count) }),
    points: (points: number) => t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count: number(points) }),
  };
}
