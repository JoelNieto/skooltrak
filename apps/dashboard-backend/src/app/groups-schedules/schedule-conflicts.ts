import type { Language } from '@/auth';
import { formatsFor } from '@/shared';
import { WeekDay } from '@generated/prisma';

/**
 * Clash rules for a class group's weekly schedule:
 * - a group can't have two classes at the same time;
 * - a teacher can't be in two groups at the same time.
 * Ranges are half-open ("07:00–07:45" and "07:45–08:30" don't clash). Recess slots never clash.
 */

export interface SlotTime {
  id?: string;
  weekday: WeekDay;
  startTime: string;
  endTime: string;
  recess?: boolean;
}

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function overlaps(a: SlotTime, b: SlotTime): boolean {
  if (a.weekday !== b.weekday || a.recess || b.recess) return false;
  return toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);
}

/** The first slot of `others` (other than the candidate itself) that clashes with it. */
export function firstClash<T extends SlotTime>(candidate: SlotTime, others: T[]): T | undefined {
  return others.find((o) => o.id !== candidate.id && overlaps(candidate, o));
}

/** The order of the week, to name a day in the reader's language. */
const WEEK: readonly WeekDay[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/** The `day`, `start` and `end` of a clash message: "jueves de 12:30 p. m." / "Thursday from 12:30 PM". */
export function timeParams(slot: SlotTime) {
  return {
    // Any week that starts on a Monday: 1 January 2024.
    day: (language: Language) =>
      formatsFor(language).weekdayName(`2024-01-0${WEEK.indexOf(slot.weekday) + 1}`, { width: 'long' }),
    start: (language: Language) => formatsFor(language).clock(slot.startTime),
    end: (language: Language) => formatsFor(language).clock(slot.endTime),
  };
}

export function isValidRange(startTime: string, endTime: string): boolean {
  const re = /^([01]\d|2[0-3]):[0-5]\d$/;
  return re.test(startTime) && re.test(endTime) && toMinutes(startTime) < toMinutes(endTime);
}
