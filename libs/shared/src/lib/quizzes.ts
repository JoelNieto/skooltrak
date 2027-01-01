/** Quizzes (ACA-004): the types of question, the limits and what a quiz still needs (BR .2, .3). */
import { hasRichText } from './rich-text';

export const QUIZ_QUESTION_TYPES = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT'] as const;
export type QuizQuestionKind = (typeof QUIZ_QUESTION_TYPES)[number];

/** The stored options of a true or false question, in order. Each screen writes them in the reader's language. */
export const TRUE_FALSE_OPTIONS = ['TRUE', 'FALSE'] as const;

export const QUIZ_LIMITS = {
  questions: 100,
  options: 10,
  /** Options a closed question needs before it can be scheduled. */
  minOptions: 2,
  minPoints: 0.5,
  maxPoints: 100,
  pointsStep: 0.5,
  titleLength: 200,
  optionLength: 500,
  minTimeLimit: 1,
  /** Minutes. */
  maxTimeLimit: 600,
  /** Class groups scheduled at once. */
  scheduleGroups: 100,
  /** A student’s written answer. */
  answerLength: 10_000,
  /** A teacher’s comment on an answer. */
  commentLength: 1000,
  /** Added to the time limit for one student (FR .22). */
  maxExtraMinutes: 600,
  /** Why a score that a student can see is changed (BR .12), or a student is given their own times. */
  minReasonLength: 3,
  maxReasonLength: 300,
} as const;

/** The points a teacher gives an answer: 0 to what the question is worth, with one decimal at most (BR .12). */
export function isQuizAnswerPoints(points: unknown, max: number): points is number {
  return typeof points === 'number' && points >= 0 && points <= max && Math.round(points * 10) / 10 === points;
}

/** Where a student of a group is with a quiz, in the group's results (FR .15). */
export const QUIZ_STUDENT_PROGRESS = ['NOT_STARTED', 'IN_PROGRESS', 'HANDED_IN', 'MISSED'] as const;
export type QuizStudentProgress = (typeof QUIZ_STUDENT_PROGRESS)[number];

/** Why a group's results can't be published (BR .13). */
export const QUIZ_PUBLISH_REASONS = ['NO_WRITTEN', 'NOT_CLOSED', 'IN_PROGRESS', 'LEFT_TO_GRADE'] as const;
export type QuizPublishReason = (typeof QUIZ_PUBLISH_REASONS)[number];

/** Why the scores of a quiz can't be sent to the gradebook (ACA-004 FR .18, BR .16). */
export const QUIZ_GRADEBOOK_REASONS = [
  'NOT_COUNTING',
  'NO_CATEGORY',
  'NO_PERIOD',
  'NO_SCALE',
  'PERIOD_CLOSED',
  'PERIOD_LOCKED',
  'NOTHING_PUBLISHED',
  'NO_SCORES',
] as const;
export type QuizGradebookReason = (typeof QUIZ_GRADEBOOK_REASONS)[number];

/** How a score to be sent compares with what its cell has (BR .17). */
export const QUIZ_CELL_CHANGES = ['NEW', 'REPLACES', 'SAME'] as const;
export type QuizCellChange = (typeof QUIZ_CELL_CHANGES)[number];

/** The most cells one sending takes. */
export const QUIZ_MAX_SENT_CELLS = 1000;

/** Whether a student reads their score yet (FR .17). */
export const QUIZ_RESULT_STATUSES = ['SCORED', 'WAITING'] as const;
export type QuizResultStatus = (typeof QUIZ_RESULT_STATUSES)[number];

/** Whether a student reads the right answers (BR .14): now, not yet, or never for this quiz. */
export const QUIZ_ANSWERS_VISIBILITY = ['SHOWN', 'LATER', 'NEVER'] as const;
export type QuizAnswersVisibility = (typeof QUIZ_ANSWERS_VISIBILITY)[number];

/** A quiz with a written question waits for the teacher to publish its results (BR .13). */
export const hasWrittenQuestion = (questions: readonly { type: string }[]) => questions.some((q) => q.type === 'TEXT');

/** A whole number of minutes, 1 to 600 (FR .6). */
export function isQuizTimeLimit(minutes: unknown): minutes is number {
  return (
    typeof minutes === 'number' &&
    Number.isInteger(minutes) &&
    minutes >= QUIZ_LIMITS.minTimeLimit &&
    minutes <= QUIZ_LIMITS.maxTimeLimit
  );
}

/** 0.5 to 100, in steps of 0.5 (BR .3). */
export function isQuizPoints(points: unknown): points is number {
  return (
    typeof points === 'number' &&
    points >= QUIZ_LIMITS.minPoints &&
    points <= QUIZ_LIMITS.maxPoints &&
    Number.isInteger(points / QUIZ_LIMITS.pointsStep)
  );
}

export type QuizQuestionIssue =
  | 'NO_TEXT'
  | 'NO_POINTS'
  | 'TOO_FEW_OPTIONS'
  | 'EMPTY_OPTION'
  | 'NO_CORRECT_OPTION'
  | 'MANY_CORRECT_OPTIONS'
  | 'REPEATED_OPTIONS';

export type QuizIssueCode = 'NO_TITLE' | 'NO_QUESTIONS' | QuizQuestionIssue;

export interface QuizIssue {
  code: QuizIssueCode;
  /** The index of the question, when the issue is one of a question. */
  question?: number;
}

export interface QuizQuestionDraft {
  type: QuizQuestionKind;
  question?: string | null;
  points?: number | null;
  options?: readonly { option?: string | null; isCorrect?: boolean | null }[] | null;
}

export interface QuizDraft {
  title?: string | null;
  questions?: readonly QuizQuestionDraft[] | null;
}

export function quizQuestionIssues(question: QuizQuestionDraft): QuizQuestionIssue[] {
  const issues: QuizQuestionIssue[] = [];
  if (!hasRichText(question.question)) issues.push('NO_TEXT');
  if (!isQuizPoints(question.points)) issues.push('NO_POINTS');
  if (question.type === 'TEXT') return issues;

  const options = question.options ?? [];
  const texts = options.map((o) => (o.option ?? '').trim().toLocaleLowerCase('es'));
  const written = texts.filter(Boolean);
  const correct = options.filter((o) => o.isCorrect).length;
  if (options.length < QUIZ_LIMITS.minOptions) issues.push('TOO_FEW_OPTIONS');
  if (written.length < texts.length) issues.push('EMPTY_OPTION');
  if (!correct) issues.push('NO_CORRECT_OPTION');
  if (correct > 1 && question.type !== 'MULTIPLE_CHOICE') issues.push('MANY_CORRECT_OPTIONS');
  if (new Set(written).size < written.length) issues.push('REPEATED_OPTIONS');
  return issues;
}

/** Everything a quiz still needs before it can be scheduled; empty when it is complete. */
export function quizIssues(quiz: QuizDraft): QuizIssue[] {
  const issues: QuizIssue[] = [];
  const questions = quiz.questions ?? [];
  if (!quiz.title?.trim()) issues.push({ code: 'NO_TITLE' });
  if (!questions.length) issues.push({ code: 'NO_QUESTIONS' });
  questions.forEach((question, index) => {
    for (const code of quizQuestionIssues(question)) issues.push({ code, question: index });
  });
  return issues;
}
