import type {
  QuizGradebook,
  QuizGradebookCell,
  QuizGradebookCurrent,
  QuizGradebookReasonsItem,
} from '@/api-client-dashboard';
import type { LanguageFormats } from '@/shared';
import { oneDecimal } from '../core/formatting';

/** What the quiz's screens about the gradebook share (ACA-004 FR .18, .19). */

export const gradebookUrl = (quizId: string): string => `/api/v1/quizzes/${quizId}/gradebook`;

/** The query of the gradebook page that shows a quiz's column. */
export const columnParams = (courseId: string, column: NonNullable<QuizGradebook['column']>) => ({
  course: courseId,
  period: column.period.id,
});

export const REASON_TEXT = {
  NOT_COUNTING: 'gradebook.reasonCounting',
  NO_CATEGORY: 'gradebook.reasonCategory',
  NO_PERIOD: 'gradebook.reasonPeriod',
  NO_SCALE: 'gradebook.reasonScale',
  PERIOD_CLOSED: 'gradebook.reasonClosed',
  PERIOD_LOCKED: 'gradebook.reasonLocked',
  NOTHING_PUBLISHED: 'gradebook.reasonNothing',
  NO_SCORES: 'gradebook.reasonScores',
} as const satisfies Record<QuizGradebookReasonsItem, string>;

/** What a sending would write: the cells that aren't as the gradebook has them. */
export const newCells = (book: QuizGradebook): QuizGradebookCell[] => book.cells.filter((c) => c.change === 'NEW');
export const replacingCells = (book: QuizGradebook): QuizGradebookCell[] =>
  book.cells.filter((c) => c.change === 'REPLACES');

/** What a cell has now, as the gradebook would say it. */
export function currentText(
  formats: LanguageFormats,
  current: QuizGradebookCurrent | null,
  words: { noGrade: string; excused: string },
): string {
  if (current?.excused) return words.excused;
  return current?.score === null || !current ? words.noGrade : oneDecimal(formats, current.score);
}
