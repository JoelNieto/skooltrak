import { Prisma } from '@generated/prisma';
import { PrismaService } from '../prisma.service';

/**
 * COM-004 BR .10, shared by the sidebar badge and the admin home: the open inbox conversations of a
 * scope, with what's needed to tell who owes an answer. Only OPEN conversations ever need attention.
 */
export function openInboxRows(prisma: PrismaService, where: Prisma.DirectConversationWhereInput) {
  return prisma.directConversation.findMany({
    where: { AND: [where, { kind: 'SCHOOL_INBOX', status: 'OPEN', messages: { some: {} } }] },
    select: {
      assigneeUserId: true,
      parentUserId: true,
      messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { senderId: true } },
    },
  });
}

type OpenRow = Awaited<ReturnType<typeof openInboxRows>>[number];

/** BR .10: *por responder*, an open conversation whose latest message is from the parent. */
export const awaitsAnswer = (row: OpenRow) => row.messages[0]?.senderId === row.parentUserId;

/** FR .13 / HOM: a school's open inbox conversations nobody has taken, and those awaiting an answer. */
export async function inboxAttention(
  prisma: PrismaService,
  organizationId: string,
  schoolId: string,
): Promise<{ total: number; unassigned: number; awaitingAnswer: number }> {
  const rows = await openInboxRows(prisma, { organizationId, schoolId });
  return {
    // Each conversation counted once, even when it's both unassigned and awaiting an answer.
    total: rows.filter((r) => !r.assigneeUserId || awaitsAnswer(r)).length,
    unassigned: rows.filter((r) => !r.assigneeUserId).length,
    awaitingAnswer: rows.filter(awaitsAnswer).length,
  };
}
