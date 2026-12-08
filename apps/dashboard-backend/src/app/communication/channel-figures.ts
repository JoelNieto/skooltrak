import { ChannelLastPost, ChannelPostStats, ChannelReach, CommPerson } from '@/shared';
import { Channel } from '@generated/prisma';
import { PrismaService } from '../prisma.service';
import { AudienceChannel, channelStudentWhere, isClosed, PLACEMENT_SELECT, placed, PlacementRow, StudentPlacement, toPlacement } from './channel-audience';

/** BR-COM-005.6: *Falta confirmar* looks at the last 30 days, the confirmation reminder's window (BR-COM-003.15). */
export const CONFIRMATION_WINDOW_DAYS = 30;

type FigureChannel = AudienceChannel & Pick<Channel, 'id' | 'archivedAt' | 'closesAt'>;

/** A channel's latest post, as `list()` fetched it. */
export interface LastPostRow {
  id: string;
  requiresConfirmation: boolean;
  author: CommPerson | null;
}

/** What a manager's row shows beyond the channel itself (COM-005 FR .12, BR .4, .6). */
export interface ChannelFigures {
  reach: ChannelReach;
  lastPost: ChannelLastPost | null;
  unconfirmedPosts: number;
  /** Those posts, newest first, with their figures (COM-005 FR .13). */
  unconfirmed: UnconfirmedPostFigures[];
  /** Figures of the extra posts asked for (COM-005 FR .18), by post id. */
  postStats: Map<string, ChannelPostStats>;
}

/** A post of the last 30 days that asks for confirmation and isn't confirmed by its whole audience. */
export interface UnconfirmedPostFigures {
  postId: string;
  body: string;
  createdAt: Date;
  stats: ChannelPostStats;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * COM-005 FR .12: reach, latest-post read figures and *falta confirmar* for every channel the caller
 * manages, in a fixed number of queries however many channels there are (COM-003 §8, COM-005 §8):
 *
 *   1. `student.findMany`        accounts of the students in any of the channels (when one addresses students)
 *   2. `parent.findMany`         accounts of their parents, with the children's placement (when one addresses parents)
 *   3. `channelPost.findMany`    posts of the last 30 days that ask for confirmation, in open channels
 *   4. `channelPostRead.findMany` reads of those posts and of every latest post
 *
 * 1–3 run together, 4 follows; 2–4 queries in all, none per channel. Each channel's audience is then
 * worked out in memory from the placements (`placed`, the same rule as membership), so the counts
 * match `channelStudentWhere` / `audienceMembers`. Every query is bound to the channels' organizations.
 */
export async function managerFigures(
  prisma: PrismaService,
  channels: FigureChannel[],
  lastPosts: Map<string, LastPostRow>,
  now = new Date(),
  /** Further posts (by channel id) whose figures are wanted too, read in the same query. */
  extraPosts: Map<string, string[]> = new Map(),
): Promise<Map<string, ChannelFigures>> {
  const figures = new Map<string, ChannelFigures>();
  if (!channels.length) return figures;

  const organizationIds = [...new Set(channels.map((c) => c.organizationId))];
  const studentWheres = channels.filter((c) => c.audienceStudents).map(channelStudentWhere);
  const parentWheres = channels.filter((c) => c.audienceParents).map(channelStudentWhere);
  const open = channels.filter((c) => !isClosed(c, now));
  const since = new Date(now.getTime() - CONFIRMATION_WINDOW_DAYS * DAY);

  const [students, parents, askingPosts] = await Promise.all([
    studentWheres.length
      ? prisma.student.findMany({
          where: { organizationId: { in: organizationIds }, userId: { not: null }, OR: studentWheres },
          select: { ...PLACEMENT_SELECT, userId: true },
        })
      : Promise.resolve([]),
    parentWheres.length
      ? prisma.parent.findMany({
          where: {
            organizationId: { in: organizationIds },
            userId: { not: null },
            students: { some: { OR: parentWheres } },
          },
          select: { userId: true, organizationId: true, students: { where: { OR: parentWheres }, select: PLACEMENT_SELECT } },
        })
      : Promise.resolve([]),
    open.length
      ? prisma.channelPost.findMany({
          where: {
            channelId: { in: open.map((c) => c.id) },
            deletedAt: null,
            requiresConfirmation: true,
            createdAt: { gte: since },
          },
          select: { id: true, channelId: true, body: true, createdAt: true },
        })
      : Promise.resolve([]),
  ]);

  const studentRows: { userId: string; placement: StudentPlacement }[] = students.map((s: PlacementRow & { userId: string | null }) => ({
    userId: s.userId as string,
    placement: toPlacement(s),
  }));
  const parentRows = parents.map((p) => ({
    userId: p.userId as string,
    organizationId: p.organizationId,
    placements: p.students.map(toPlacement),
  }));

  const postIds = [...new Set([...[...lastPosts.values()].map((p) => p.id), ...[...extraPosts.values()].flat(), ...askingPosts.map((p) => p.id)])];
  const reads = postIds.length
    ? await prisma.channelPostRead.findMany({
        where: { postId: { in: postIds } },
        select: { postId: true, userId: true, confirmedAt: true },
      })
    : [];
  const readsByPost = new Map<string, { userId: string; confirmedAt: Date | null }[]>();
  for (const r of reads) readsByPost.set(r.postId, [...(readsByPost.get(r.postId) ?? []), r]);
  const askingByChannel = new Map<string, typeof askingPosts>();
  for (const p of askingPosts) askingByChannel.set(p.channelId, [...(askingByChannel.get(p.channelId) ?? []), p]);

  for (const c of channels) {
    const studentIds = c.audienceStudents
      ? studentRows.filter((s) => s.placement.organizationId === c.organizationId && placed(c, s.placement)).map((s) => s.userId)
      : [];
    const parentIds = c.audienceParents
      ? parentRows.filter((p) => p.organizationId === c.organizationId && p.placements.some((pl) => placed(c, pl))).map((p) => p.userId)
      : [];
    // A user appears once in an audience, like `audienceMembers`.
    const audience = new Set([...studentIds, ...parentIds]);
    const statsOf = (postId: string): ChannelPostStats => {
      const mine = (readsByPost.get(postId) ?? []).filter((r) => audience.has(r.userId));
      return { audience: audience.size, read: mine.length, confirmed: mine.filter((r) => r.confirmedAt).length };
    };

    const unconfirmed = (askingByChannel.get(c.id) ?? [])
      .map((p) => ({ postId: p.id, body: p.body, createdAt: p.createdAt, stats: statsOf(p.id) }))
      .filter((p) => p.stats.confirmed < p.stats.audience)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const last = lastPosts.get(c.id);
    figures.set(c.id, {
      reach: {
        students: c.audienceStudents ? studentIds.length : null,
        parents: c.audienceParents ? parentIds.length : null,
      },
      lastPost: last ? { author: last.author, requiresConfirmation: last.requiresConfirmation, stats: statsOf(last.id) } : null,
      unconfirmedPosts: unconfirmed.length,
      unconfirmed,
      postStats: new Map((extraPosts.get(c.id) ?? []).map((id) => [id, statsOf(id)])),
    });
  }
  return figures;
}
