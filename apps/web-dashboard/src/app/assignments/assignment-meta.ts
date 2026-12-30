import { BadgeTone, UiIconName } from '#/ui';
import { AssignmentType, WORK_TYPES } from '../courses/course-work';
import { LanguageFormats } from '@/shared';
import { isoDayIn } from '../core/formatting';
import type { AreaT } from '../core/i18n/i18n';
import type { assignmentsEs } from './i18n/assignments.es';

/**
 * The assignments area's `t`, for the screens that follow the reader's language. Without it everything reads in
 * Spanish, as the course page and the form do until LOC-001-S16.
 */
type Words = AreaT<typeof assignmentsEs>;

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

export function assignmentTypeInfo(
  type: AssignmentType | string | null | undefined,
  t?: Words,
): { label: string; icon: UiIconName } {
  const option = ASSIGNMENT_TYPE_OPTIONS.find((o) => o.value === type);
  const known = !option || option.value === 'NEW' ? 'NEW' : option.value;
  const { label, icon } = known === 'NEW' || !option ? WORK_TYPES.NEW : option;
  return { label: t ? t(`type.${known}`) : label, icon };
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
  now = new Date(),
  t?: Words,
): { label: string; tone: BadgeTone; past: boolean } {
  const date = new Date(iso);
  const past = date.getTime() < now.getTime();
  const days = dayDiff(date, now, timeZone);
  if (past) {
    if (days === 0) return { label: t ? t('due.wasToday') : 'Venció hoy', tone: 'danger', past };
    if (days === -1) return { label: t ? t('due.wasYesterday') : 'Venció ayer', tone: 'danger', past };
    // The calendar days gone by, in the reader's words.
    const ago = formats.ago(new Date(now.getTime() + days * DAY), now);
    return { label: t ? t('due.wasAgo', { ago }) : `Venció ${ago}`, tone: 'neutral', past };
  }
  if (days === 0) return { label: t ? t('due.today') : 'Vence hoy', tone: 'danger', past };
  if (days === 1) return { label: t ? t('due.tomorrow') : 'Vence mañana', tone: 'warning', past };
  const label = t ? t('due.inDays', { days }) : `Vence en ${days} días`;
  return { label, tone: days <= 7 ? 'warning' : 'info', past };
}

/** "jueves, 4 de diciembre" and "8:00 a. m." in school time. */
export function dueParts(iso: string, timeZone: string, formats: LanguageFormats): { day: string; time: string } {
  return { day: formats.fullDay(iso, { timeZone }), time: formats.time(iso, { timeZone }) };
}
