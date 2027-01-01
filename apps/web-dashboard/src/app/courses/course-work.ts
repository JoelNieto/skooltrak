import { BadgeTone } from '#/ui';
import { LanguageFormats } from '@/shared';
import { oneDecimal } from '../core/formatting';
import type { CourseT } from './i18n/course.texts';

/** `GET /api/v1/courses/:id/work` (ACA-001-S06, FR .12 .13). */
export type WorkStatus = 'CALIFICADA' | 'EXENTA' | 'PENDIENTE' | 'ENTREGADO' | 'VENCIDA' | 'PRESENCIAL';
export type AssignmentType = 'HOMEWORK' | 'EXAM' | 'QUIZ' | 'PROJECT' | 'PAPER' | 'NEW';

export interface CourseWorkItem {
  assignmentId: string;
  key: string;
  title: string;
  type: AssignmentType;
  dueAt: string;
  status: WorkStatus;
  score: number | null;
}

export interface CourseWork {
  timezone: string;
  pending: number;
  upcoming: CourseWorkItem[];
  past: CourseWorkItem[];
}

/** Each kind's icon; its name is `type.<kind>` of the assignments texts. */
export const WORK_ICONS: Record<AssignmentType, 'clipboard-list' | 'file-text' | 'notebook-pen' | 'book-open'> = {
  NEW: 'clipboard-list',
  HOMEWORK: 'notebook-pen',
  EXAM: 'file-text',
  PROJECT: 'clipboard-list',
  QUIZ: 'file-text',
  PAPER: 'book-open',
};

/** The kind to show; one the screen doesn't know reads as a plain assignment. */
export const workType = (type: string): AssignmentType => (type in WORK_ICONS ? (type as AssignmentType) : 'NEW');

const PILL_TONES: Record<WorkStatus, BadgeTone> = {
  CALIFICADA: 'success',
  EXENTA: 'neutral',
  ENTREGADO: 'success',
  VENCIDA: 'danger',
  PRESENCIAL: 'neutral',
  PENDIENTE: 'warning',
};

/** BR-ACA-001.6 pills. */
export function workPill(item: CourseWorkItem, formats: LanguageFormats, t: CourseT): { label: string; tone: BadgeTone } {
  const status = item.status in PILL_TONES ? item.status : 'PENDIENTE';
  const label =
    status === 'CALIFICADA' && item.score !== null
      ? t('status.gradedScore', { score: oneDecimal(formats, item.score) })
      : t(`status.${status}`);
  return { label, tone: PILL_TONES[status] };
}

/** "jue, 16 abr, 12:00 p. m." / "Thu, Apr 16, 12:00 PM" in school time. */
export function workDate(item: { dueAt: string }, timezone: string, formats: LanguageFormats): string {
  return formats.weekdayDateTime(item.dueAt, { timeZone: timezone });
}
