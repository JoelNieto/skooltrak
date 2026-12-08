import { ChannelSummary, CommPerson, DirectConversationSummary, PARENT_INBOX_STATUS_LABELS } from '@/shared';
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
  /** What the round avatar shows: a person's initials, the school's crest, or an icon for a channel. */
  avatar: RowAvatar;
  /** A person's photo over their initials (COM-006 FR .1); null for channels, the inbox and without one. */
  imageUrl: string | null;
  /** COM-006 FR .2: the student a direct conversation is about, small on the avatar's corner. */
  student: RowStudent | null;
  link: string[];
  /** Query parameters for `link`: a course's channel opens on the course's *Canal* tab. */
  query: Record<string, string> | null;
}

/** The student on the corner of a row (COM-006 FR .2). */
export interface RowStudent {
  id: string;
  name: string;
  imageUrl: string | null;
  color: string | null;
}

/**
 * A person's initials (on their colour when `id` or `color` is given, COM-006 BR .8), the school's
 * crest (COM-006 FR .3), or an icon for a channel.
 */
export type RowAvatar =
  | { initials: string; id?: string; color?: string | null }
  | { icon: 'school' | 'users' | 'book-open' }
  | { crest: RowSchool };

/** What a `mob-row-avatar` is given for someone: the avatar and its photo. */
export interface Face {
  avatar: RowAvatar;
  imageUrl: string | null;
}

/** COM-006 FR .1: a person's photo, else their initials on their colour. */
export function personFace(p: CommPerson): Face {
  return { avatar: { initials: personInitials(p.name), id: p.id, color: p.color ?? null }, imageUrl: p.imageUrl ?? null };
}

/**
 * COM-006 FR .1, .3: who a conversation is with. A parent's inbox conversation is with the school, so
 * it shows the school's crest (its logo, else its initials on its colour), never a handler.
 */
export function counterpartFace(c: Pick<DirectConversationSummary, 'kind' | 'counterpart' | 'school'>): Face {
  if (c.kind !== 'SCHOOL_INBOX') return personFace(c.counterpart);
  const s = c.school;
  return { avatar: s ? { crest: { id: s.id, name: s.name, logoUrl: s.logoUrl, primaryColor: s.primaryColor } } : { icon: 'school' }, imageUrl: null };
}

/** The student of a conversation, for the corner avatar. */
export function rowStudent(s: DirectConversationSummary['student']): RowStudent | null {
  return s ? { id: s.id, name: s.name, imageUrl: s.imageUrl ?? null, color: s.color ?? null } : null;
}

/**
 * COM-006 FR .1: the first message of each run from the other side carries their avatar; the caller's
 * own messages never do. Call it per day so a run starts again after a day separator.
 */
export function threadRuns<T extends { mine: boolean }>(items: readonly T[]): { message: T; firstOfRun: boolean }[] {
  return items.map((message, i) => ({ message, firstOfRun: !message.mine && (i === 0 || items[i - 1].mine) }));
}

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
    imageUrl: null,
    student: null,
    link: inCourse ? ['/courses', children[0].id, c.courseId as string] : ['/messages/channels', c.id],
    query: inCourse ? { tab: 'channel', channel: c.id } : null,
  };
}

export function directRow(d: DirectConversationSummary, schools: SchoolChoice[]): MessageRow {
  const about = [d.subject, d.student ? `Sobre ${d.student.name}` : null, d.inboxStatus ? PARENT_INBOX_STATUS_LABELS[d.inboxStatus] : null]
    .filter(Boolean)
    .join(' · ');
  const face = counterpartFace(d);
  return {
    kind: 'direct',
    id: d.id,
    title: d.counterpart.name,
    context: about || null,
    preview: d.lastMessagePreview,
    at: d.lastMessageAt,
    unread: d.unread,
    school: rowSchool(schools, { organizationId: d.organizationId, schoolId: d.school?.id, studentId: d.student?.id }),
    avatar: face.avatar,
    imageUrl: face.imageUrl,
    student: rowStudent(d.student),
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
