import { ChannelReplyVisibility } from '@generated/prisma';

/** Who wrote a reply. Only managers and members may reply, so the author's role tells them apart. */
export type ReplyAuthor = 'MEMBER' | 'MANAGER' | 'UNKNOWN';

export interface ToAnswerReply {
  channelId: string;
  postId: string;
  /** PRIVATE channels: the member whose conversation it is; null for public replies. */
  threadUserId: string | null;
  authorId: string | null;
  author: ReplyAuthor;
}

const FAMILY_ROLES = new Set(['PARENT', 'STUDENT']);

/**
 * Members are students and parents; everyone else who could reply manages the channel
 * (BR-COM-003.3, .5). A deleted author is neither: it doesn't ask or answer.
 */
export function replyAuthor(roleName: string | null | undefined, hasAuthor: boolean): ReplyAuthor {
  if (!hasAuthor) return 'UNKNOWN';
  return FAMILY_ROLES.has((roleName ?? '').toUpperCase()) ? 'MEMBER' : 'MANAGER';
}

/**
 * BR-COM-003.12 (decided 2026-11-25): the replies waiting for a manager's answer.
 * - PRIVATE: each member conversation (a post's replies under one member) whose latest reply is the
 *   member's; its waiting reply is the first one the managers haven't answered.
 * - PUBLIC: each member reply newer than the latest manager reply in that post's thread.
 * `replies` must be oldest first. Any manager's reply answers it, not only the post's author. The
 * result keeps the replies' own fields (id, date…) and is ordered by the input order.
 */
export function waitingReplies<T extends ToAnswerReply>(
  channels: readonly { id: string; replyVisibility: ChannelReplyVisibility }[],
  replies: readonly T[],
): T[] {
  const visibility = new Map(channels.map((c) => [c.id, c.replyVisibility]));
  const inConversation = new Map<string, T | null>();
  const inThread = new Map<string, T[]>();

  for (const r of replies) {
    const kind = visibility.get(r.channelId);
    if (!kind || r.author === 'UNKNOWN') continue;
    if (kind === 'PRIVATE') {
      // Replies from before the channel turned PRIVATE have no thread: they belong to their author.
      const key = `${r.postId}:${r.threadUserId ?? r.authorId}`;
      inConversation.set(key, r.author === 'MANAGER' ? null : (inConversation.get(key) ?? r));
    } else {
      inThread.set(r.postId, r.author === 'MANAGER' ? [] : [...(inThread.get(r.postId) ?? []), r]);
    }
  }

  const waiting = new Set<T>();
  for (const thread of inThread.values()) for (const r of thread) waiting.add(r);
  for (const r of inConversation.values()) if (r) waiting.add(r);
  return replies.filter((r) => waiting.has(r));
}

/** BR-COM-003.12: how many replies wait for a manager, per channel (see `waitingReplies`). */
export function countToAnswer(
  channels: readonly { id: string; replyVisibility: ChannelReplyVisibility }[],
  replies: readonly ToAnswerReply[],
): Map<string, number> {
  const result = new Map<string, number>();
  for (const r of waitingReplies(channels, replies)) result.set(r.channelId, (result.get(r.channelId) ?? 0) + 1);
  return result;
}
