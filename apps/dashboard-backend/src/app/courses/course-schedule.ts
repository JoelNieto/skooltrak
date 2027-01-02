import type { Language } from '@/auth';
import { WeekDay } from '@generated/prisma';

/**
 * ACA-001 BR .9: the schedule text of a course for one class group, from its non-recess weekly slots.
 * - Days abbreviated in week order: "Lun, Mié, Vie". Monday to Friday (with or without the weekend)
 *   is "Todos los días".
 * - The place is the most frequent non-empty location; "Virtual" when every slot is remote.
 * - `times` is the shared "7:00–7:45" when every slot has the same range (course page header).
 */

const ORDER: WeekDay[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const WORDS: Record<Language, { short: Record<WeekDay, string>; everyDay: string; online: string }> = {
  es: {
    short: {
      MONDAY: 'Lun',
      TUESDAY: 'Mar',
      WEDNESDAY: 'Mié',
      THURSDAY: 'Jue',
      FRIDAY: 'Vie',
      SATURDAY: 'Sáb',
      SUNDAY: 'Dom',
    },
    everyDay: 'Todos los días',
    online: 'Virtual',
  },
  en: {
    short: {
      MONDAY: 'Mon',
      TUESDAY: 'Tue',
      WEDNESDAY: 'Wed',
      THURSDAY: 'Thu',
      FRIDAY: 'Fri',
      SATURDAY: 'Sat',
      SUNDAY: 'Sun',
    },
    everyDay: 'Every day',
    online: 'Online',
  },
};
const WEEKDAYS: WeekDay[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];

export interface ScheduleSlot {
  weekday: WeekDay;
  startTime: string;
  endTime: string;
  location: string;
  remote: boolean;
  recess: boolean;
}

export interface CourseSchedule {
  days: string;
  place: string | null;
  times: string | null;
}

/** The same days and remoteness as codes, for a screen that writes them in its reader's language. */
export function scheduleDayCodes(slots: ScheduleSlot[]) {
  const classes = slots.filter((s) => !s.recess);
  const weekdays = ORDER.filter((d) => classes.some((s) => s.weekday === d));
  return {
    weekdays,
    everyDay: WEEKDAYS.every((d) => weekdays.includes(d)),
    online: classes.length > 0 && classes.every((s) => s.remote),
  };
}

const clock = (hhmm: string) => hhmm.replace(/^0(\d)/, '$1');

export function courseSchedule(slots: ScheduleSlot[], language: Language = 'es'): CourseSchedule | null {
  const words = WORDS[language];
  const classes = slots.filter((s) => !s.recess);
  if (!classes.length) return null;

  const days = ORDER.filter((d) => classes.some((s) => s.weekday === d));
  const everyWeekday = WEEKDAYS.every((d) => days.includes(d));
  const dayText = everyWeekday ? words.everyDay : days.map((d) => words.short[d]).join(', ');

  let place: string | null = null;
  if (classes.every((s) => s.remote)) {
    place = words.online;
  } else {
    const counts = new Map<string, number>();
    for (const s of classes) {
      const location = s.location.trim();
      if (location) counts.set(location, (counts.get(location) ?? 0) + 1);
    }
    // Most frequent; ties go to the first in week order.
    for (const [location, count] of counts) if (!place || count > (counts.get(place) ?? 0)) place = location;
  }

  const ranges = new Set(classes.map((s) => `${clock(s.startTime)}–${clock(s.endTime)}`));
  const times = ranges.size === 1 ? [...ranges][0] : null;

  return { days: dayText, place, times };
}

/** The card's line: "Lun, Mié, Vie · Aula 7". */
export function scheduleText(schedule: CourseSchedule | null): string | null {
  if (!schedule) return null;
  return schedule.place ? `${schedule.days} · ${schedule.place}` : schedule.days;
}
