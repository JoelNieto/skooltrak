/** What the screens of a quiz's schedules (FR-ACA-004.6, .7) share, apart from the components. */
import type { QuizDetailState } from '@/api-client-dashboard';
import type { BadgeTone, UiIconName } from '#/ui';
import { quizIssues, QuizIssueCode } from '@/shared';
import { readerTimeZone, wallClockIn } from '../core/formatting';
import type { QuizDraftState } from './quiz-editor-state';

export const QUIZ_STATES: readonly QuizDetailState[] = ['DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED', 'PUBLISHED'];

/** An icon and a tone per state, next to its name. Never the accent, which is for what waits for the person. */
export const STATE_LOOK: Record<QuizDetailState, { tone: BadgeTone; icon: UiIconName }> = {
  DRAFT: { tone: 'neutral', icon: 'pencil' },
  SCHEDULED: { tone: 'info', icon: 'calendar-clock' },
  OPEN: { tone: 'success', icon: 'circle-check' },
  CLOSED: { tone: 'neutral', icon: 'circle-minus' },
  PUBLISHED: { tone: 'success', icon: 'circle-check-big' },
};

/** The person's computer is set to another timezone than the school's: the screen says whose times these are. */
export const differsFromReader = (timeZone: string): boolean => timeZone !== readerTimeZone();

const HOUR = 3_600_000;

/** The next full hour on the school's clock, for one hour. */
export function nextWindow(now: Date, timeZone: string): { opensAt: string; closesAt: string } {
  const opensAt = `${wallClockIn(new Date(now.getTime() + HOUR), timeZone).slice(0, 14)}00`;
  // Plain arithmetic on the text: no timezone is involved.
  const closesAt = new Date(Date.parse(`${opensAt}Z`) + HOUR).toISOString().slice(0, 16);
  return { opensAt, closesAt };
}

export interface MissingItem {
  /** The question's key; null for what the quiz itself is missing. */
  key: string | null;
  number: number;
  codes: QuizIssueCode[];
}

/** What the draft needs before it can be scheduled (BR .2), one item per question. */
export function missingItems(draft: QuizDraftState): MissingItem[] {
  const items = new Map<number, MissingItem>();
  const quiz: MissingItem[] = [];
  for (const { code, question } of quizIssues(draft)) {
    if (question === undefined) {
      quiz.push({ key: null, number: 0, codes: [code] });
      continue;
    }
    const item = items.get(question) ?? { key: draft.questions[question].key, number: question + 1, codes: [] };
    item.codes.push(code);
    items.set(question, item);
  }
  return [...quiz, ...items.values()];
}
