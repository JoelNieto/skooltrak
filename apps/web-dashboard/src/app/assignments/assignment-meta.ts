import { BadgeTone, UiIconName } from '#/ui';
import { AssignmentType, WORK_TYPES } from '../courses/course-work';

export type { AssignmentType };

/** Order and copy of the type picker in the assignment form. Labels match WORK_TYPES elsewhere. */
export const ASSIGNMENT_TYPE_OPTIONS: { value: AssignmentType; label: string; icon: UiIconName; hint: string }[] = [
  { value: 'HOMEWORK', label: WORK_TYPES.HOMEWORK.label, icon: WORK_TYPES.HOMEWORK.icon, hint: 'Práctica para la casa' },
  { value: 'EXAM', label: WORK_TYPES.EXAM.label, icon: WORK_TYPES.EXAM.icon, hint: 'Evaluación formal' },
  { value: 'QUIZ', label: WORK_TYPES.QUIZ.label, icon: 'list-checks', hint: 'Evaluación corta' },
  { value: 'PROJECT', label: WORK_TYPES.PROJECT.label, icon: 'layers', hint: 'Trabajo de varias semanas' },
  { value: 'PAPER', label: WORK_TYPES.PAPER.label, icon: WORK_TYPES.PAPER.icon, hint: 'Ensayo o escrito' },
  { value: 'NEW', label: 'Otra', icon: WORK_TYPES.NEW.icon, hint: 'Cualquier otra actividad' },
];

export function assignmentTypeInfo(type: AssignmentType | string | null | undefined): { label: string; icon: UiIconName } {
  const option = ASSIGNMENT_TYPE_OPTIONS.find((o) => o.value === type);
  if (!option || option.value === 'NEW') return { label: WORK_TYPES.NEW.label, icon: WORK_TYPES.NEW.icon };
  return { label: option.label, icon: option.icon };
}

const DAY = 24 * 60 * 60 * 1000;

/** Calendar-day difference in the school's timezone: 0 today, 1 tomorrow, -1 yesterday. */
function dayDiff(date: Date, now: Date, timeZone: string): number {
  const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return Math.round((Date.parse(key(date)) - Date.parse(key(now))) / DAY);
}

/** "Vence mañana", "Venció hace 3 días"… with a tone for the badge. */
export function dueState(iso: string, timeZone: string, now = new Date()): { label: string; tone: BadgeTone; past: boolean } {
  const date = new Date(iso);
  const past = date.getTime() < now.getTime();
  const days = dayDiff(date, now, timeZone);
  if (past) {
    if (days === 0) return { label: 'Venció hoy', tone: 'danger', past };
    if (days === -1) return { label: 'Venció ayer', tone: 'danger', past };
    return { label: `Venció hace ${-days} días`, tone: 'neutral', past };
  }
  if (days === 0) return { label: 'Vence hoy', tone: 'danger', past };
  if (days === 1) return { label: 'Vence mañana', tone: 'warning', past };
  if (days <= 7) return { label: `Vence en ${days} días`, tone: 'warning', past };
  return { label: `Vence en ${days} días`, tone: 'info', past };
}

/** "jueves, 4 de diciembre" and "8:00 a. m." in school time. */
export function dueParts(iso: string, timeZone: string): { day: string; time: string } {
  const date = new Date(iso);
  return {
    day: new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(date),
    time: new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit', timeZone }).format(date),
  };
}
