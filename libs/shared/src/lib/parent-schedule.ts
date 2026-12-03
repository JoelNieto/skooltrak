import { clockText, ParentWeekday } from './parent-courses';

/**
 * A child's week as `GET /api/v1/groups-schedules/mine?studentId=` returns it to a guardian
 * (MOB-003-S07, FR-MOB-003.8): the child's group's classes and the school's local day and time.
 */
export interface ParentScheduleSlot {
  id: string;
  weekday: ParentWeekday;
  startTime: string;
  endTime: string;
  location: string;
  remote: boolean;
  remoteLink: string;
  /** A break, not a class: shown as *Recreo*. */
  recess: boolean;
  course: {
    id: string;
    name: string;
    shortName: string;
    code: string;
    color: string | null;
    icon: string;
    subject: { name: string; code: string } | null;
  };
  teacherName: string | null;
  group: { id: string; name: string };
}

export interface ParentScheduleResponse {
  kind: 'STUDENT' | 'TEACHER';
  name: string;
  /** Null while the child has no group. */
  group: { id: string; name: string } | null;
  /** The school's local day and time ("HH:MM"), not the phone's. */
  now: { weekday: ParentWeekday; time: string };
  slots: ParentScheduleSlot[];
}

export const WEEKDAYS: readonly ParentWeekday[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

export const WEEKDAY_LONG: Record<ParentWeekday, string> = {
  MONDAY: 'Lunes',
  TUESDAY: 'Martes',
  WEDNESDAY: 'Miércoles',
  THURSDAY: 'Jueves',
  FRIDAY: 'Viernes',
  SATURDAY: 'Sábado',
  SUNDAY: 'Domingo',
};

/** Monday to Friday, plus Saturday or Sunday only when the school has classes then. */
export function scheduleDays(slots: Pick<ParentScheduleSlot, 'weekday'>[]): ParentWeekday[] {
  const used = new Set(slots.map((s) => s.weekday));
  return WEEKDAYS.filter((d, i) => i < 5 || used.has(d));
}

/** The day Horario opens on: today when it is a school day, else Monday. */
export function startDay(days: ParentWeekday[], today: ParentWeekday): ParentWeekday {
  return days.includes(today) ? today : days[0];
}

/** Whether the slot is under way at the school's `now` ("HH:MM" strings compare in order). */
export function isCurrentSlot(
  slot: Pick<ParentScheduleSlot, 'weekday' | 'startTime' | 'endTime'>,
  now: { weekday: ParentWeekday; time: string },
): boolean {
  return slot.weekday === now.weekday && slot.startTime <= now.time && now.time < slot.endTime;
}

/** "7:00 a. m. – 7:45 a. m." */
export function timeRangeText(slot: Pick<ParentScheduleSlot, 'startTime' | 'endTime'>): string {
  return `${clockText(slot.startTime)} – ${clockText(slot.endTime)}`;
}
