import { FormatLanguage, formatsFor } from './formats';
import { clockText } from './parent-courses';

/**
 * `GET /api/v1/notifications` (ASM-001-S08), with what MOB-003-S05 added for guardians
 * (FR-MOB-003.10, BR-MOB-003.6): the school and child each one is about, and where it leads.
 */
export type AppNotificationType =
  | 'DIRECT_MESSAGE'
  | 'CHANNEL_CONFIRMATION'
  | 'ATTENDANCE_RECORDED'
  | 'GRADE_PUBLISHED'
  | (string & {});

export interface AppNotification {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  read: boolean;
  relatedId: string | null;
  createdAt: string;
  school: { organizationId: string; name: string } | null;
  student: { id: string; name: string } | null;
  /** A web path with `?org=`; the app opens its own screen for it when it has one. */
  link: string | null;
}

export interface AppNotificationList {
  /** Newest first, at most 50. */
  notifications: AppNotification[];
  unread: number;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

/** "8:40 a. m." today, "Ayer", "3 dic" this year, else "3 dic 2025", in the phone's time zone. */
export function whenText(iso: string, now: Date = new Date(), language?: FormatLanguage): string {
  if (language) return formatsFor(language).whenText(iso, now);
  const at = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) {
    return clockText(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`);
  }
  if (days === 1) return 'Ayer';
  const date = `${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return at.getFullYear() === now.getFullYear() ? date : `${date} ${at.getFullYear()}`;
}

/** "hace un momento", "hace 5 min", "hace 3 h", "hace 2 días" (MOB-003-S06's offline banner). */
export function agoText(iso: string, now: Date = new Date(), language?: FormatLanguage): string {
  if (language) return formatsFor(language).ago(iso, now);
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}
