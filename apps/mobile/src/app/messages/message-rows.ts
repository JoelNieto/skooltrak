import { ChannelSummary, DirectConversationSummary, PARENT_INBOX_STATUS_LABELS } from '@/shared';
import { SchoolChoice } from '../core/my-schools';

/** Where a row belongs (BR-MOB-003.6): its school, or its organization when no school applies. */
export interface RowSchool {
  id: string | null;
  name: string;
  logoUrl: string | null;
  primaryColor: string | null;
}

/** One row of the combined Mensajes list (FR-MOB-003.4). */
export interface MessageRow {
  kind: 'channel' | 'direct';
  id: string;
  title: string;
  /** Who or what it's about: the channel's target, the child, the inbox category. */
  context: string | null;
  preview: string | null;
  /** ISO instant of the latest activity, for ordering. */
  at: string | null;
  unread: number;
  school: RowSchool;
  /** What the round avatar shows: a person's initials, or an icon for the school's staff or a channel. */
  avatar: RowAvatar;
  link: string[];
  /** Query parameters for `link`: a course's channel opens on the course's *Canal* tab. */
  query: Record<string, string> | null;
}

export type RowAvatar = { initials: string } | { icon: 'school' | 'users' | 'book-open' };

/**
 * The row's school: the channel's or conversation's own school; else the school of the child the
 * conversation is about; else the organization's only school; else the organization itself.
 */
export function rowSchool(
  schools: SchoolChoice[],
  ref: { organizationId: string; schoolId?: string | null; studentId?: string | null },
): RowSchool {
  const pick = (s: SchoolChoice): RowSchool => ({ id: s.id, name: s.name, logoUrl: s.logoUrl, primaryColor: s.primaryColor });
  const own = ref.schoolId ? schools.find((s) => s.id === ref.schoolId) : undefined;
  if (own) return pick(own);
  const childs = ref.studentId ? schools.find((s) => s.children.some((c) => c.id === ref.studentId)) : undefined;
  if (childs) return pick(childs);
  const inOrg = schools.filter((s) => s.organizationId === ref.organizationId);
  if (inOrg.length === 1) return pick(inOrg[0]);
  return { id: null, name: inOrg[0]?.organizationName ?? 'Organización', logoUrl: null, primaryColor: null };
}

/** "Ana", "Ana y Beto", "Ana, Beto y Caro". */
function namesText(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : (names[0] ?? '');
}

/**
 * A channel's row: what it is about (the course or the group) and, BR-MOB-003.6, the children that
 * put the guardian in it, only when the guardian has more than one child (FR-MOB-003.18). A course's
 * channel lives in the course (the child's *Canal* tab), so its row opens it there.
 */
export function channelRow(c: ChannelSummary, schools: SchoolChoice[]): MessageRow {
  const children = c.children ?? [];
  const inCourse = c.scope === 'COURSE' && !!c.courseId && children.length > 0;
  const manyChildren = new Set(schools.flatMap((s) => s.children.map((k) => k.id))).size > 1;
  const who = manyChildren ? namesText(children.map((k) => k.name).sort((a, b) => a.localeCompare(b, 'es'))) : '';
  return {
    kind: 'channel',
    id: c.id,
    title: c.name,
    context: [c.targetName, who].filter(Boolean).join(' · ') || null,
    preview: c.lastPostPreview,
    at: c.lastPostAt,
    unread: c.unread,
    school: rowSchool(schools, { organizationId: c.organizationId, schoolId: c.schoolId }),
    avatar: inCourse ? { icon: 'book-open' } : { icon: 'users' },
    link: inCourse ? ['/courses', children[0].id, c.courseId as string] : ['/messages/channels', c.id],
    query: inCourse ? { tab: 'channel', channel: c.id } : null,
  };
}

export function directRow(d: DirectConversationSummary, schools: SchoolChoice[]): MessageRow {
  const about = [d.subject, d.student ? `Sobre ${d.student.name}` : null, d.inboxStatus ? PARENT_INBOX_STATUS_LABELS[d.inboxStatus] : null]
    .filter(Boolean)
    .join(' · ');
  return {
    kind: 'direct',
    id: d.id,
    title: d.counterpart.name,
    context: about || null,
    preview: d.lastMessagePreview,
    at: d.lastMessageAt,
    unread: d.unread,
    school: rowSchool(schools, { organizationId: d.organizationId, schoolId: d.school?.id, studentId: d.student?.id }),
    avatar: d.kind === 'SCHOOL_INBOX' ? { icon: 'school' } : { initials: personInitials(d.counterpart.name) },
    link: ['/messages/direct', d.id],
    query: null,
  };
}

/**
 * The row's second line: what or whom it is about, then its school only when the guardian has
 * children at more than one school (the crest on the avatar says it otherwise, FR-MOB-003.18).
 */
export function rowCaption(row: Pick<MessageRow, 'context' | 'school'>, schoolCount: number): string {
  return [row.context, schoolCount > 1 ? row.school.name : null].filter(Boolean).join(' · ');
}

/** Latest activity first; rows without activity last. */
export function byLatest(a: MessageRow, b: MessageRow): number {
  return (b.at ?? '').localeCompare(a.at ?? '');
}

/** A teacher's avatar on a course or assignment card: initials, or the school icon without a teacher (FR-MOB-003.18). */
export function teacherAvatar(name: string | null): RowAvatar {
  const initials = name ? personInitials(name) : '';
  return initials ? { initials } : { icon: 'school' };
}

/** Up to two initials of a person's name: "Tomás Docente" → "TD". */
export function personInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w[0] ?? ''))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

const time = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('es', { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const dayMonthYear = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const longDay = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const clean = (s: string) => s.replace('.', '');

/** A row's time, as short as it can be: "10:24" today, "lun" this week, "12 nov", "12 nov 2025". */
export function shortWhen(iso: string, now: Date): string {
  const at = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return time.format(at);
  if (days < 7) return clean(weekday.format(at));
  if (at.getFullYear() === now.getFullYear()) return clean(dayMonth.format(at));
  return clean(dayMonthYear.format(at));
}

/** The label between days of a conversation: "Hoy", "Ayer", "lunes, 1 de diciembre". */
export function dayLabel(iso: string, now: Date): string {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  const label = longDay.format(new Date(iso));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** A message's time within its day. */
export function clockTime(iso: string): string {
  return time.format(new Date(iso));
}

/** Messages split by the day they were sent, oldest first, as a conversation shows them. */
export function byDay<T extends { createdAt: string }>(items: T[], now: Date): { key: string; label: string; items: T[] }[] {
  const days: { key: string; label: string; items: T[] }[] = [];
  for (const item of items) {
    const key = new Date(startOfDay(new Date(item.createdAt))).toISOString();
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(item);
    else days.push({ key, label: dayLabel(item.createdAt, now), items: [item] });
  }
  return days;
}
