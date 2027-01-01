import { BadgeTone, UiIconName } from '#/ui';
import { AssignmentType, WORK_ICONS, workType } from '../courses/course-work';
import { LanguageFormats } from '@/shared';
import { isoDayIn } from '../core/formatting';
import type { AreaT } from '../core/i18n/i18n';
import { assignmentsEs } from './i18n/assignments.es';

/** The assignments area's `t`: its `type.*` and `due.*` are the only words for the kinds of work and their dates. */
type Words = AreaT<typeof assignmentsEs>;

export type { AssignmentType };

const option = (value: AssignmentType, icon: UiIconName, hint: string) => ({
  value,
  // The form is still in Spanish (LOC-001-S16 part 2).
  label: value === 'NEW' ? 'Otra' : assignmentsEs.type[value],
  icon,
  hint,
});

/** Order and copy of the type picker in the assignment form. */
export const ASSIGNMENT_TYPE_OPTIONS: { value: AssignmentType; label: string; icon: UiIconName; hint: string }[] = [
  option('HOMEWORK', WORK_ICONS.HOMEWORK, 'Práctica para la casa'),
  option('EXAM', WORK_ICONS.EXAM, 'Evaluación formal'),
  option('QUIZ', 'list-checks', 'Evaluación corta'),
  option('PROJECT', 'layers', 'Trabajo de varias semanas'),
  option('PAPER', WORK_ICONS.PAPER, 'Ensayo o escrito'),
  option('NEW', WORK_ICONS.NEW, 'Cualquier otra actividad'),
];

export function assignmentTypeInfo(
  type: AssignmentType | string | null | undefined,
  t: Words,
): { label: string; icon: UiIconName } {
  const known = workType(type ?? 'NEW');
  const icon = known === 'NEW' ? WORK_ICONS.NEW : (ASSIGNMENT_TYPE_OPTIONS.find((o) => o.value === known)?.icon ?? WORK_ICONS.NEW);
  return { label: t(`type.${known}`), icon };
}

const DAY = 24 * 60 * 60 * 1000;

/** Calendar-day difference in the school's timezone: 0 today, 1 tomorrow, -1 yesterday. */
function dayDiff(date: Date, now: Date, timeZone: string): number {
  return Math.round((Date.parse(isoDayIn(date, timeZone)) - Date.parse(isoDayIn(now, timeZone))) / DAY);
}

/** "Vence mañana", "Venció hace 3 días"… with a tone for the badge. */
export function dueState(
  iso: string,
  timeZone: string,
  formats: LanguageFormats,
  t: Words,
  now = new Date(),
): { label: string; tone: BadgeTone; past: boolean } {
  const date = new Date(iso);
  const past = date.getTime() < now.getTime();
  const days = dayDiff(date, now, timeZone);
  if (past) {
    if (days === 0) return { label: t('due.wasToday'), tone: 'danger', past };
    if (days === -1) return { label: t('due.wasYesterday'), tone: 'danger', past };
    // The calendar days gone by, in the reader's words.
    const ago = formats.ago(new Date(now.getTime() + days * DAY), now);
    return { label: t('due.wasAgo', { ago }), tone: 'neutral', past };
  }
  if (days === 0) return { label: t('due.today'), tone: 'danger', past };
  if (days === 1) return { label: t('due.tomorrow'), tone: 'warning', past };
  const label = t('due.inDays', { days });
  return { label, tone: days <= 7 ? 'warning' : 'info', past };
}

/** "jueves, 4 de diciembre" and "8:00 a. m." in school time. */
export function dueParts(iso: string, timeZone: string, formats: LanguageFormats): { day: string; time: string } {
  return { day: formats.fullDay(iso, { timeZone }), time: formats.time(iso, { timeZone }) };
}
