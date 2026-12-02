/**
 * Date helpers for the simulated school year. Panama has no daylight saving, so school-local time
 * is always UTC-05:00. Calendar dates are `YYYY-MM-DD` strings until they are written.
 */
import { HOLIDAYS, TERMS } from './fixtures';

export const TZ_OFFSET = '-05:00';

export type Day = string; // YYYY-MM-DD

/** A school-local wall-clock time as an instant. */
export function at(day: Day, time = '00:00'): Date {
  const d = new Date(`${day}T${time.padStart(5, '0')}:00${TZ_OFFSET}`);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid school time ${day} ${time}`);
  return d;
}

/** The UTC-midnight instant Prisma uses for `@db.Date` columns. */
export function dateOnly(day: Day): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function addDays(day: Day, n: number): Day {
  const d = dateOnly(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}

/** The school-local calendar day of an instant. */
export function localDay(instant: Date): Day {
  return new Date(instant.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}

/** `HH:mm` school-local. */
export function localTime(instant: Date): string {
  return new Date(instant.getTime() - 5 * 3_600_000).toISOString().slice(11, 16);
}

export const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
export type WeekdayName = (typeof WEEKDAYS)[number];

export function weekday(day: Day): WeekdayName {
  return WEEKDAYS[dateOnly(day).getUTCDay()];
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / 86_400_000);
}

const holidaySet = new Set(HOLIDAYS.map((h) => h.day));

export function isSchoolDay(day: Day): boolean {
  const wd = weekday(day);
  if (wd === 'SATURDAY' || wd === 'SUNDAY') return false;
  if (holidaySet.has(day)) return false;
  return TERMS.some((t) => day >= t.start && day <= t.end);
}

export function termOf(day: Day): (typeof TERMS)[number] | undefined {
  return TERMS.find((t) => day >= t.start && day <= t.end);
}

/** School days of a term, in order. */
export function termDays(term: (typeof TERMS)[number]): Day[] {
  const out: Day[] = [];
  for (let d: Day = term.start; d <= term.end; d = addDays(d, 1)) if (isSchoolDay(d)) out.push(d);
  return out;
}

/** Monday of the week containing `day`. */
export function weekStart(day: Day): Day {
  const wd = dateOnly(day).getUTCDay();
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}

export function minDate(a: Date, b: Date): Date {
  return a < b ? a : b;
}
