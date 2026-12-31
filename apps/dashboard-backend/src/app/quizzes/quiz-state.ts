/** The state of a quiz (BR .1): worked out from its schedules when it is read, never stored. */
import { Prisma } from '@generated/prisma';

export const QUIZ_STATES = ['DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED', 'PUBLISHED'] as const;
export type QuizState = (typeof QUIZ_STATES)[number];
/** The state of one group's schedule. */
export type QuizScheduleState = Exclude<QuizState, 'DRAFT'>;

export interface ScheduleTimes {
  opensAt: Date;
  closesAt: Date;
}

export interface ScheduleResults extends ScheduleTimes {
  resultsPublishedAt?: Date | null;
}

/** Open from its opening until, not including, its closing. */
const timeState = ({ opensAt, closesAt }: ScheduleTimes, now: Date) => {
  if (opensAt <= now && now < closesAt) return 'OPEN' as const;
  return closesAt <= now ? ('CLOSED' as const) : ('SCHEDULED' as const);
};

/**
 * Whether the group's results are out (BR .13): with written questions, when the teacher publishes them;
 * without, once the group has closed.
 */
export const resultsArePublished = (schedule: ScheduleResults, hasWritten: boolean, now: Date) =>
  hasWritten ? !!schedule.resultsPublishedAt : schedule.closesAt <= now;

/** Whether a group's scores are out to those who handed in: with written questions, once published. */
export const scoresAreOut = (hasWritten: boolean, { resultsPublishedAt }: { resultsPublishedAt?: Date | null }) =>
  !hasWritten || !!resultsPublishedAt;

/**
 * Whether the student of an attempt can see its score (FR .17): handed in, and the group's scores out. From
 * then on a change of score needs a reason (BR .12).
 */
export const studentSeesScore = (
  hasWritten: boolean,
  { submittedAt }: { submittedAt: Date | null },
  schedule: { resultsPublishedAt?: Date | null },
) => submittedAt !== null && scoresAreOut(hasWritten, schedule);

/** The attempts that `studentSeesScore` is true of, as a filter. */
export const scoreSeenWhere = (hasWritten: boolean): Prisma.QuizAttemptWhereInput => ({
  submittedAt: { not: null },
  ...(hasWritten && { schedule: { resultsPublishedAt: { not: null } } }),
});

export function scheduleState(schedule: ScheduleResults, hasWritten: boolean, now: Date): QuizScheduleState {
  const state = timeState(schedule, now);
  return state === 'CLOSED' && resultsArePublished(schedule, hasWritten, now) ? 'PUBLISHED' : state;
}

export function quizState(schedules: readonly ScheduleResults[], hasWritten: boolean, now: Date): QuizState {
  if (!schedules.length) return 'DRAFT';
  const states = schedules.map((schedule) => scheduleState(schedule, hasWritten, now));
  if (states.includes('OPEN')) return 'OPEN';
  if (states.includes('SCHEDULED')) return 'SCHEDULED';
  return states.includes('CLOSED') ? 'CLOSED' : 'PUBLISHED';
}

/** The quizzes that `quizState` puts in `state` at `now`, as a filter. */
export function quizStateWhere(state: QuizState, now: Date): Prisma.QuizWhereInput {
  const open = { opensAt: { lte: now }, closesAt: { gt: now } };
  const allClosed = { some: {}, every: { closesAt: { lte: now } } };
  const written = { some: { type: 'TEXT' as const } };
  switch (state) {
    case 'DRAFT':
      return { schedules: { none: {} } };
    case 'OPEN':
      return { schedules: { some: open } };
    case 'CLOSED':
      // Something is left to publish.
      return { AND: [{ schedules: allClosed }, { schedules: { some: { resultsPublishedAt: null } } }, { questions: written }] };
    case 'PUBLISHED':
      return {
        AND: [
          { schedules: allClosed },
          { OR: [{ questions: { none: { type: 'TEXT' } } }, { schedules: { every: { resultsPublishedAt: { not: null } } } }] },
        ],
      };
    case 'SCHEDULED':
      return { AND: [{ schedules: { some: { closesAt: { gt: now } } } }, { schedules: { none: open } }] };
  }
}
