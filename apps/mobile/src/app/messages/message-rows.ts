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
  link: string[];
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

export function channelRow(c: ChannelSummary, schools: SchoolChoice[]): MessageRow {
  return {
    kind: 'channel',
    id: c.id,
    title: c.name,
    context: c.targetName,
    preview: c.lastPostPreview,
    at: c.lastPostAt,
    unread: c.unread,
    school: rowSchool(schools, { organizationId: c.organizationId, schoolId: c.schoolId }),
    link: ['/messages/channels', c.id],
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
    link: ['/messages/direct', d.id],
  };
}

/** Latest activity first; rows without activity last. */
export function byLatest(a: MessageRow, b: MessageRow): number {
  return (b.at ?? '').localeCompare(a.at ?? '');
}
