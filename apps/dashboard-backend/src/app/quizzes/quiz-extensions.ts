/**
 * ACA-004 FR .22: what more time or another chance changes of a student's times. The only place that works
 * it out; `moveDeadlines` (`quiz-attempts.sql.ts`) says `deadlineOf` again in SQL.
 */
import { Prisma } from '@generated/prisma';
import { isOutOfTime } from './quiz-attempts.sql';

export interface ExtensionTimes {
  closesAt: Date | null;
  extraMinutes: number;
}

type Extension = ExtensionTimes | null | undefined;

/** The later of the group's closing and the student's own: a group moved past it holds. */
export const ownClosing = (groupClosesAt: Date, extension?: Pick<ExtensionTimes, 'closesAt'> | null): Date =>
  extension?.closesAt && extension.closesAt > groupClosesAt ? extension.closesAt : groupClosesAt;

/** The quiz's limit with the extra minutes; without a limit there is nothing to add to. */
export const ownLimit = (limit: number | null, extension?: Extension): number | null =>
  limit === null ? null : limit + (extension?.extraMinutes ?? 0);

/** When an attempt ends (BR .8): at the earliest of its limit and the student's closing. */
export function deadlineOf(startedAt: Date, limit: number | null, groupClosesAt: Date, extension?: Extension): Date {
  const closesAt = ownClosing(groupClosesAt, extension);
  const minutes = ownLimit(limit, extension);
  return minutes === null ? closesAt : new Date(Math.min(startedAt.getTime() + minutes * 60_000, closesAt.getTime()));
}

/** Whether the student's times aren't those of everyone. */
export const isExtended = (limit: number | null, groupClosesAt: Date, extension?: Extension): boolean =>
  ownClosing(groupClosesAt, extension) > groupClosesAt || ownLimit(limit, extension) !== limit;

/** The attempt an extension given now would be for: the one in progress, or else the next. */
export function nextNumber(latest: { number: number; submittedAt: Date | null } | null | undefined): number {
  if (!latest) return 1;
  return latest.submittedAt ? latest.number + 1 : latest.number;
}

/**
 * The extension of an attempt not started, while its closing is ahead. One that closed unused leaves
 * everything as before.
 */
export function pendingExtension<T extends { number: number; closesAt: Date | null; schedule: { closesAt: Date } }>(
  extensions: T[],
  number: number,
  now: Date,
): T | undefined {
  return extensions.find((x) => x.number === number && now < ownClosing(x.schedule.closesAt, x));
}

/** The extensions whose closing is ahead, as a filter. */
export const openExtension = (now: Date) =>
  ({
    OR: [{ closesAt: { gt: now } }, { schedule: { closesAt: { gt: now } } }],
  }) satisfies Prisma.QuizExtensionWhereInput;

/**
 * BR .14: nobody can answer any more, neither by a group's closing nor by a student's own, the seconds of
 * grace included.
 */
export const isClosedForEveryone = (
  schedules: readonly { closesAt: Date }[],
  extensions: readonly { closesAt: Date | null }[],
  now: Date,
): boolean => [...schedules, ...extensions].every(({ closesAt }) => closesAt === null || isOutOfTime(closesAt, now));
