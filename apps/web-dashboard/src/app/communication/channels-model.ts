import {
  ChannelPostStats,
  ChannelReach,
  ChannelScopeKey,
  ChannelSummary,
  LanguageFormats,
} from '@/shared';
import type { ChannelsT } from './i18n/channels.texts';

/** COM-005 BR .5: the list's groups, closest to the classroom first. Each is titled `group.<scope>`. */
export const CHANNEL_GROUPS: ChannelScopeKey[] = ['CLASS_GROUP', 'COURSE', 'ASSIGNMENT', 'STUDY_PLAN', 'SCHOOL', 'ORGANIZATION'];

/** COM-005 FR .11: the segmented filter. `toAnswer` and `unconfirmed` are for managers. */
export const CHANNEL_FILTERS = ['all', 'toAnswer', 'unconfirmed', 'archived'] as const;
export type ChannelFilter = (typeof CHANNEL_FILTERS)[number];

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
export function groupChannels(channels: ChannelSummary[], t: ChannelsT): { scope: ChannelScopeKey; title: string; items: ChannelSummary[] }[] {
  return CHANNEL_GROUPS.map((scope) => ({
    scope,
    title: t(`group.${scope}`),
    items: channels
      .filter((c) => c.scope === scope)
      .sort((a, b) => (b.lastPostAt ?? '').localeCompare(a.lastPostAt ?? '') || a.name.localeCompare(b.name, 'es')),
  })).filter((g) => g.items.length);
}

/** FR .12: who the channel reaches. */
export function audienceText(c: Pick<ChannelSummary, 'audienceStudents' | 'audienceParents'>, t: ChannelsT): string {
  if (c.audienceStudents && c.audienceParents) return t('audience.both');
  return c.audienceParents ? t('audience.parents') : t('audience.students');
}

/**
 * FR .12: who may reply and how. The sides that may reply (only those in the audience can, COM-003
 * BR .5): none is "Solo avisos"; one or both name themselves, then whether the reply is seen by the
 * whole channel or only by its teachers.
 */
export function replyRuleText(
  c: Pick<ChannelSummary, 'audienceStudents' | 'audienceParents' | 'studentsCanReply' | 'parentsCanReply' | 'replyVisibility'>,
  t: ChannelsT,
): string {
  const students = c.audienceStudents && c.studentsCanReply;
  const parents = c.audienceParents && c.parentsCanReply;
  if (!students && !parents) return t('replyRule.none');
  const who = students && parents ? 'all' : parents ? 'parents' : 'students';
  return t(`replyRule.${who}${c.replyVisibility === 'PRIVATE' ? 'Private' : 'Public'}`);
}

/**
 * FR .12, BR .5: "Grupo · 6.° A · Estudiantes y acudientes · Responden acudientes, en privado". The
 * school's name follows the level when `withSchool` (the caller has channels in several organizations).
 */
export function metaText(c: ChannelSummary, withSchool: boolean, t: ChannelsT): string {
  const parts = [t(`scope.${c.scope}`), c.targetName];
  // A school's own channel already names it as its target.
  if (withSchool && c.schoolName && c.scope !== 'SCHOOL') parts.push(c.schoolName);
  parts.push(audienceText(c, t), replyRuleText(c, t));
  return parts.join(' · ');
}

/** BR .5: the school's name is shown only when the caller's channels span more than one organization. */
export const spansOrganizations = (channels: ChannelSummary[]) => new Set(channels.map((c) => c.organizationId)).size > 1;

/** FR .12: "Hoy, 9:10 a. m.", "Ayer", "Jue 4 dic", "4 dic 2025". */
export function whenText(iso: string | null, formats: LanguageFormats, now = new Date()): string {
  return formats.recentWhen(iso, now);
}

/** FR .12: "Cierra el 15 dic", for assignment channels still open. */
export function closesText(c: ChannelSummary, formats: LanguageFormats, t: ChannelsT): string | null {
  return c.scope === 'ASSIGNMENT' && !c.archived && c.closesAt ? t('closesOn', { date: formats.dayMonth(c.closesAt) }) : null;
}

const studentsText = (count: number, t: ChannelsT) => t(count === 1 ? 'count.studentsOne' : 'count.studentsMany', { count });
const parentsText = (count: number, t: ChannelsT) => t(count === 1 ? 'count.parentsOne' : 'count.parentsMany', { count });

function reachParts(reach: ChannelReach, t: ChannelsT): string[] {
  const parts: string[] = [];
  if (reach.students !== null) parts.push(studentsText(reach.students, t));
  if (reach.parents !== null) parts.push(parentsText(reach.parents, t));
  return parts;
}

/** FR .15: "31 estudiantes · 54 acudientes" for managers; a side the channel doesn't address is left out. */
export function reachChip(reach: ChannelReach | null | undefined, t: ChannelsT): string | null {
  return reach ? reachParts(reach, t).join(' · ') || null : null;
}

/** BR .4: "Llega a 31 estudiantes y 54 acudientes"; `reachText` of `@/shared` in the reader's language. */
export function reachSentence(reach: ChannelReach | null | undefined, t: ChannelsT): string | null {
  if (!reach) return null;
  const [first, second] = reachParts(reach, t);
  if (!first) return null;
  return second ? t('reach.both', { students: first, parents: second }) : t('reach.one', { people: first });
}

/** FR .16: members who haven't confirmed (the post asks for it) or haven't read it. */
export const missingCount = (stats: ChannelPostStats, requiresConfirmation: boolean): number =>
  Math.max(0, stats.audience - (requiresConfirmation ? stats.confirmed : stats.read));

/** FR .16: "4 conversaciones" (PRIVATE) or "3 respuestas" (PUBLIC), for the managers' replies button. */
export function managerRepliesLabel(visibility: 'PRIVATE' | 'PUBLIC', conversations: number, replies: number, t: ChannelsT): string {
  if (visibility === 'PRIVATE') return t(conversations === 1 ? 'count.conversationsOne' : 'count.conversationsMany', { count: conversations });
  return t(replies === 1 ? 'count.repliesOne' : 'count.repliesMany', { count: replies });
}
