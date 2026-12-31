/** The state of a quiz (BR .1): worked out from its schedules when it is read, never stored. */
import { Prisma } from '@generated/prisma';

export const QUIZ_STATES = ['DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED'] as const;
export type QuizState = (typeof QUIZ_STATES)[number];
/** The state of one group's schedule. */
export type QuizScheduleState = Exclude<QuizState, 'DRAFT'>;

export interface ScheduleTimes {
  opensAt: Date;
  closesAt: Date;
}

/** Open from its opening until, not including, its closing. */
export function scheduleState({ opensAt, closesAt }: ScheduleTimes, now: Date): QuizScheduleState {
  if (opensAt <= now && now < closesAt) return 'OPEN';
  return closesAt <= now ? 'CLOSED' : 'SCHEDULED';
}

export function quizState(schedules: readonly ScheduleTimes[], now: Date): QuizState {
  if (!schedules.length) return 'DRAFT';
  const states = schedules.map((schedule) => scheduleState(schedule, now));
  if (states.includes('OPEN')) return 'OPEN';
  return states.every((state) => state === 'CLOSED') ? 'CLOSED' : 'SCHEDULED';
}

/** The quizzes that `quizState` puts in `state` at `now`, as a filter. */
export function quizStateWhere(state: QuizState, now: Date): Prisma.QuizWhereInput {
  const open = { opensAt: { lte: now }, closesAt: { gt: now } };
  switch (state) {
    case 'DRAFT':
      return { schedules: { none: {} } };
    case 'OPEN':
      return { schedules: { some: open } };
    case 'CLOSED':
      return { schedules: { some: {}, every: { closesAt: { lte: now } } } };
    case 'SCHEDULED':
      return { AND: [{ schedules: { some: { closesAt: { gt: now } } } }, { schedules: { none: open } }] };
  }
}
