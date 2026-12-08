import { CHANNEL_SCOPE_LABELS, ChannelPostStats, ChannelReach, ChannelScopeKey, ChannelSummary } from '@/shared';

/** COM-005 BR .5: the list's groups, closest to the classroom first. */
export const CHANNEL_GROUPS: { scope: ChannelScopeKey; title: string }[] = [
  { scope: 'CLASS_GROUP', title: 'Grupos' },
  { scope: 'COURSE', title: 'Cursos' },
  { scope: 'ASSIGNMENT', title: 'Preguntas de asignaciones' },
  { scope: 'STUDY_PLAN', title: 'Planes de estudio' },
  { scope: 'SCHOOL', title: 'Escuela' },
  { scope: 'ORGANIZATION', title: 'Organización' },
];

/** COM-005 FR .11: the segmented filter. `toAnswer` and `unconfirmed` are for managers. */
export const CHANNEL_FILTERS = ['all', 'toAnswer', 'unconfirmed', 'archived'] as const;
export type ChannelFilter = (typeof CHANNEL_FILTERS)[number];

export const CHANNEL_FILTER_LABELS: Record<ChannelFilter, string> = {
  all: 'Todos',
  toAnswer: 'Por responder',
  unconfirmed: 'Falta confirmar',
  archived: 'Archivados',
};

export function isChannelFilter(value: unknown): value is ChannelFilter {
  return typeof value === 'string' && (CHANNEL_FILTERS as readonly string[]).includes(value);
}

/** Whether the caller manages at least one channel, so they get the manager filters and figures. */
export const managesAny = (channels: ChannelSummary[]) => channels.some((c) => c.role === 'MANAGER');

/** BR .6: whether a channel belongs under a filter. Archived and closed channels only under `archived`. */
export function inFilter(c: ChannelSummary, filter: ChannelFilter): boolean {
  switch (filter) {
    case 'all':
      return !c.archived;
    case 'toAnswer':
      return !c.archived && c.toAnswer > 0;
    case 'unconfirmed':
      return !c.archived && c.unconfirmedPosts > 0;
    case 'archived':
      return c.archived;
  }
}

/** BR .6: the count on each filter, over the whole list (search doesn't change them). */
export function filterCounts(channels: ChannelSummary[]): Record<ChannelFilter, number> {
  return Object.fromEntries(CHANNEL_FILTERS.map((f) => [f, channels.filter((c) => inFilter(c, f)).length])) as Record<ChannelFilter, number>;
}

/** Lower case without accents, so "matematicas" finds "Matemáticas". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** FR .11: the search matches the channel's name, its target and an assignment's key. */
export function matchesSearch(c: ChannelSummary, term: string): boolean {
  const needle = fold(term.trim());
  if (!needle) return true;
  return [c.name, c.targetName, c.assignmentKey ?? ''].some((text) => fold(text).includes(needle));
}

/** FR .10: channels by level in the BR .5 order, newest post first inside each; empty groups left out. */
export function groupChannels(channels: ChannelSummary[]): { scope: ChannelScopeKey; title: string; items: ChannelSummary[] }[] {
  return CHANNEL_GROUPS.map((g) => ({
    ...g,
    items: channels
      .filter((c) => c.scope === g.scope)
      .sort((a, b) => (b.lastPostAt ?? '').localeCompare(a.lastPostAt ?? '') || a.name.localeCompare(b.name, 'es')),
  })).filter((g) => g.items.length);
}

/** FR .12: who the channel reaches. */
export function audienceText(c: Pick<ChannelSummary, 'audienceStudents' | 'audienceParents'>): string {
  if (c.audienceStudents && c.audienceParents) return 'Estudiantes y acudientes';
  return c.audienceParents ? 'Acudientes' : 'Estudiantes';
}

/**
 * FR .12: who may reply and how. The sides that may reply (only those in the audience can, COM-003
 * BR .5): none is "Solo avisos"; one or both name themselves, then whether the reply is seen by the
 * whole channel or only by its teachers.
 */
export function replyRuleText(c: Pick<ChannelSummary, 'audienceStudents' | 'audienceParents' | 'studentsCanReply' | 'parentsCanReply' | 'replyVisibility'>): string {
  const students = c.audienceStudents && c.studentsCanReply;
  const parents = c.audienceParents && c.parentsCanReply;
  if (!students && !parents) return 'Solo avisos';
  const who = students && parents ? 'todos' : parents ? 'acudientes' : 'estudiantes';
  return `Responden ${who}, ${c.replyVisibility === 'PRIVATE' ? 'en privado' : 'en público'}`;
}

/**
 * FR .12, BR .5: "Grupo · 6.° A · Estudiantes y acudientes · Responden acudientes, en privado". The
 * school's name follows the level when `withSchool` (the caller has channels in several organizations).
 */
export function metaText(c: ChannelSummary, withSchool: boolean): string {
  const parts = [CHANNEL_SCOPE_LABELS[c.scope], c.targetName];
  // A school's own channel already names it as its target.
  if (withSchool && c.schoolName && c.scope !== 'SCHOOL') parts.push(c.schoolName);
  parts.push(audienceText(c), replyRuleText(c));
  return parts.join(' · ');
}

/** BR .5: the school's name is shown only when the caller's channels span more than one organization. */
export const spansOrganizations = (channels: ChannelSummary[]) => new Set(channels.map((c) => c.organizationId)).size > 1;

const MONTH_DAY = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const MONTH_DAY_YEAR = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('es', { weekday: 'short' });

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const clean = (text: string) => text.replace(/\./g, '');

/** FR .12: "Hoy, 9:10 a. m.", "Ayer", "Jue 4 dic", "4 dic 2025". */
export function whenText(iso: string | null, now = new Date()): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (sameDay(date, now)) return `Hoy, ${TIME.format(date)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Ayer';
  const day = clean(MONTH_DAY.format(date));
  if (date.getFullYear() !== now.getFullYear()) return clean(MONTH_DAY_YEAR.format(date));
  return now.getTime() - date.getTime() < 6 * 24 * 60 * 60 * 1000 ? `${upper(clean(WEEKDAY.format(date)))} ${day}` : day;
}

/** FR .12: "Cierra el 15 dic", for assignment channels still open. */
export function closesText(c: ChannelSummary): string | null {
  return c.scope === 'ASSIGNMENT' && !c.archived && c.closesAt ? `Cierra el ${clean(MONTH_DAY.format(new Date(c.closesAt)))}` : null;
}

/** FR .15: "31 estudiantes · 54 acudientes" for managers; a side the channel doesn't address is left out. */
export function reachChip(reach: ChannelReach | null | undefined): string | null {
  if (!reach) return null;
  const parts: string[] = [];
  if (reach.students !== null) parts.push(`${reach.students} ${reach.students === 1 ? 'estudiante' : 'estudiantes'}`);
  if (reach.parents !== null) parts.push(`${reach.parents} ${reach.parents === 1 ? 'acudiente' : 'acudientes'}`);
  return parts.length ? parts.join(' · ') : null;
}

/** FR .16: members who haven't confirmed (the post asks for it) or haven't read it. */
export const missingCount = (stats: ChannelPostStats, requiresConfirmation: boolean): number =>
  Math.max(0, stats.audience - (requiresConfirmation ? stats.confirmed : stats.read));

/** FR .16: "4 conversaciones" (PRIVATE) or "3 respuestas" (PUBLIC), for the managers' replies button. */
export function managerRepliesLabel(visibility: 'PRIVATE' | 'PUBLIC', conversations: number, replies: number): string {
  if (visibility === 'PRIVATE') return conversations === 1 ? '1 conversación' : `${conversations} conversaciones`;
  return replies === 1 ? '1 respuesta' : `${replies} respuestas`;
}
