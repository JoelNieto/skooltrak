import type { ChannelSummary, LanguageFormats } from '@/shared';
import type { CourseT } from './i18n/course.texts';

/**
 * Who is looking: a member's audience type decides whether they may reply (BR-ACA-001.18); a manager
 * (the course's teacher or an admin, FR-ACA-001.27) sees whether anyone may.
 */
export type ChannelViewer = 'STUDENT' | 'PARENT' | 'MANAGER';

/** BR-ACA-001.18; an assignment's Q&A channel is `closed`, `closes` or `assignment` (no closing date). */
export type ChannelKind = 'announcements' | 'conversation' | 'questions' | 'closed' | 'closes' | 'assignment';

export interface CourseChannel extends ChannelSummary {
  /** BR-ACA-001.18, from the viewer's side. */
  kind: ChannelKind;
}

/**
 * BR-ACA-001.18: "Solo anuncios", "Conversación del curso" or "Preguntas al docente". An assignment's
 * Q&A channel (FR-ACA-001.29) says when it closes instead: "Cierra el 4 dic 2026" or "Preguntas cerradas".
 */
export function channelKind(channel: ChannelSummary, viewer: ChannelViewer): ChannelKind {
  if (channel.scope === 'ASSIGNMENT') {
    if (channel.archived) return 'closed';
    return channel.closesAt ? 'closes' : 'assignment';
  }
  const canReply =
    viewer === 'STUDENT'
      ? channel.studentsCanReply
      : viewer === 'PARENT'
        ? channel.parentsCanReply
        : channel.studentsCanReply || channel.parentsCanReply;
  if (!canReply) return 'announcements';
  return channel.replyVisibility === 'PUBLIC' ? 'conversation' : 'questions';
}

/** The kind in the reader's words. */
export function channelKindText(channel: CourseChannel, t: CourseT, formats: LanguageFormats): string {
  return channel.kind === 'closes'
    ? t('channel.closes', { date: formats.date(channel.closesAt as string) })
    : t(`channel.${channel.kind}`);
}

/**
 * BR-ACA-001.17: the course's channels out of the caller's channel list (COM-003): the COURSE level and
 * its assignments' Q&A channels (ASSIGNMENT, FR-ACA-001.29), for this course only. Open channels come
 * first, by latest post; archived or closed ones last (FR-ACA-001.21).
 */
export function courseChannels(
  list: readonly ChannelSummary[],
  courseId: string,
  viewer: ChannelViewer,
): CourseChannel[] {
  return list
    .filter((c) => (c.scope === 'COURSE' || c.scope === 'ASSIGNMENT') && c.courseId === courseId)
    .sort((a, b) => Number(a.archived) - Number(b.archived) || (b.lastPostAt ?? '').localeCompare(a.lastPostAt ?? ''))
    .map((c) => ({ ...c, kind: channelKind(c, viewer) }));
}

/** FR-ACA-001.28: replies waiting for a manager across the course's open channels (BR-COM-003.12). */
export function toAnswerTotal(channels: readonly CourseChannel[]): number {
  return channels.reduce((sum, c) => sum + (c.archived ? 0 : c.toAnswer), 0);
}

/** FR-ACA-001.29: the list's two groups, "Canales del curso" and "Preguntas por asignación", each kept in order. */
export function groupChannels(channels: readonly CourseChannel[]): {
  course: CourseChannel[];
  assignments: CourseChannel[];
} {
  return {
    course: channels.filter((c) => c.scope !== 'ASSIGNMENT'),
    assignments: channels.filter((c) => c.scope === 'ASSIGNMENT'),
  };
}

/** FR-ACA-001.21: "1 nuevo" / "3 nuevos". */
export function newCount(n: number, t: CourseT): string {
  return n === 1 ? t('channel.oneNew') : t('channel.manyNew', { count: n });
}

/**
 * FR-ACA-001.23, .24: unread posts per course, from the caller's channel list (BR-ACA-001.17): its
 * COURSE channels and its assignments' Q&A channels (S22, decided 2026-11-25), as the Canales tab
 * counts them. Archived or closed ones don't count. Courses with nothing unread are left out.
 */
export function unreadByCourse(list: readonly ChannelSummary[]): Map<string, number> {
  const byCourse = new Map<string, number>();
  for (const c of list) {
    if ((c.scope !== 'COURSE' && c.scope !== 'ASSIGNMENT') || !c.courseId || c.archived || !c.unread) continue;
    byCourse.set(c.courseId, (byCourse.get(c.courseId) ?? 0) + c.unread);
  }
  return byCourse;
}

/**
 * FR-ACA-001.25 (Q9 (a)): where "Preguntar en el curso" goes. The course's open channels where the
 * viewer may reply: a *Conversación del curso* (public replies) first, else a *Preguntas al docente*
 * (private replies, seen only by the course's managers), BR-ACA-001.18. Among several of a kind, the
 * one with the latest post: `channels` comes sorted from `courseChannels`. Null hides the button.
 */
export function askChannel(channels: readonly CourseChannel[]): CourseChannel | null {
  // An assignment's Q&A channel is for that assignment, not the course's general questions.
  const open = channels.filter((c) => !c.archived && c.scope === 'COURSE');
  return (
    open.find((c) => c.kind === 'conversation') ?? open.find((c) => c.kind === 'questions') ?? null
  );
}

/**
 * FR-ACA-001.26: the channel open beside the list: the one in the URL when it is one of the course's
 * channels (BR-ACA-001.17), else none. Nothing opens by itself, because opening marks posts read and
 * would count in the teacher's "Leído por" for posts the viewer never chose to read.
 */
export function openChannelId(channels: readonly CourseChannel[], wanted: string | null | undefined): string | null {
  return wanted && channels.some((c) => c.id === wanted) ? wanted : null;
}

/** `GET /api/v1/assignments/:id`, as the Q&A channel's assignment card reads it (FR-ACA-001.29). */
export interface ChannelAssignment {
  id: string;
  title: string;
  type: string;
  /** Students and parents get their group's date only; staff get every group's. */
  dates: { date: string; classGroup?: { name: string } | null }[];
}

/**
 * FR-ACA-001.29: "Entrega: 4 dic 2026" for one date, else one per group, soonest first:
 * "Entregas: 7°A 1 dic 2026 · 7°B 4 dic 2026". No dates: "Sin fecha de entrega".
 */
export function assignmentDueText(dates: ChannelAssignment['dates'], formats: LanguageFormats, t: CourseT): string {
  if (!dates.length) return t('channel.noDueDate');
  const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 1) return t('channel.oneDue', { date: formats.date(sorted[0].date) });
  return t('channel.manyDue', {
    dates: sorted.map((d) => `${d.classGroup?.name ?? '—'} ${formats.date(d.date)}`).join(' · '),
  });
}
