import { AuthUserContext } from '@/auth';
import { InboxConversationDetail, InboxConversationSummary, InboxHandler, personName, preview } from '@/shared';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { isAdminRole, NO_STUDENTS_DIRECT, requireUser, roleOf } from './communication-access';
import { EMPTY_MESSAGE } from './direct.service';

export const INBOX_CONVERSATION_NOT_FOUND = 'Conversación no encontrada';
export const SCHOOL_NOT_FOUND = 'Escuela no encontrada';
export const INBOX_ADMINS_ONLY = 'Solo los administradores eligen quién atiende la bandeja';
export const NOT_AN_INBOX_USER = 'La persona no tiene permiso para atender la bandeja de la escuela';
export const INBOX_PERMISSION = 'COMMUNICATION_INBOX';

const PAGE_SIZE = 50;
const MAX_MESSAGES = 200;
const PERSON = { select: { id: true, name: true, firstName: true, lastName: true } } as const;
const HANDLER_USER = {
  select: { id: true, name: true, firstName: true, lastName: true, email: true, role: { select: { name: true } } },
} as const;

const INBOX_INCLUDE = {
  parentUser: PERSON,
  student: { select: { id: true, firstName: true, fatherName: true } },
  school: { select: { id: true, name: true } },
  messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, senderId: true, createdAt: true } },
} satisfies Prisma.DirectConversationInclude;
type InboxRow = Prisma.DirectConversationGetPayload<{ include: typeof INBOX_INCLUDE }>;

type HandlerUserRow = Prisma.UserGetPayload<typeof HANDLER_USER>;

/** The schools whose inbox the caller handles: every school for admins, else their handler rows. */
interface InboxCaller {
  userId: string;
  organizationId: string;
  admin: boolean;
}

/**
 * COM-004 school inbox (*Personal de la escuela*), staff side. Admins choose each school's handlers
 * (FR .15). Handlers see every conversation of the schools they handle and answer it (FR .9, .11).
 * Parents never see who answered (BR .14); that is enforced in DirectService, which serves parents.
 */
@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Handlers (FR .9, .11) ───────────────────────────────────────────────

  /** The schools the caller handles, for the school filter. */
  async schools(user: AuthUserContext | undefined): Promise<{ id: string; name: string }[]> {
    const me = this.requireInboxUser(user);
    return this.prisma.school.findMany({
      where: this.handledSchoolWhere(me),
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
  }

  /** FR .9: the conversations of the schools the caller handles, newest activity first. */
  async list(
    user: AuthUserContext | undefined,
    filter: { schoolId?: string; q?: string; page?: number } = {},
  ): Promise<InboxConversationSummary[]> {
    const me = this.requireInboxUser(user);
    const terms = (filter.q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 4);
    const match: Prisma.DirectConversationWhereInput[] = terms.map((t) => ({
      OR: [
        { subject: { contains: t, mode: 'insensitive' } },
        {
          parentUser: {
            OR: [
              { firstName: { contains: t, mode: 'insensitive' } },
              { lastName: { contains: t, mode: 'insensitive' } },
            ],
          },
        },
        {
          student: {
            OR: [
              { firstName: { contains: t, mode: 'insensitive' } },
              { fatherName: { contains: t, mode: 'insensitive' } },
            ],
          },
        },
      ],
    }));
    const rows = await this.prisma.directConversation.findMany({
      where: {
        AND: [
          this.accessWhere(me),
          ...(filter.schoolId ? [{ schoolId: filter.schoolId }] : []),
          { messages: { some: {} } },
          ...match,
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      skip: Math.max(0, filter.page ?? 0) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: INBOX_INCLUDE,
    });
    return rows.map((c) => this.summary(c));
  }

  /** FR .9: a conversation with its messages and their real authors. Opening it marks it read for the parent's *Leído*. */
  async get(user: AuthUserContext | undefined, conversationId: string): Promise<InboxConversationDetail> {
    const me = this.requireInboxUser(user);
    const conversation = await this.accessible(me, conversationId);
    await this.prisma.directConversation.update({
      where: { id: conversationId },
      data: { staffLastReadAt: new Date() },
    });
    const messages = await this.prisma.directMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: MAX_MESSAGES,
      include: { sender: PERSON },
    });
    return {
      ...this.summary(conversation),
      messages: messages.reverse().map((m) => ({
        id: m.id,
        body: m.body,
        sender: m.sender ? { id: m.sender.id, name: personName(m.sender) } : null,
        fromParent: m.senderId === conversation.parentUserId,
        mine: m.senderId === me.userId,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /** FR .11, BR .8 (no assignment yet): any handler of the school answers. */
  async send(
    user: AuthUserContext | undefined,
    conversationId: string,
    body: string,
  ): Promise<{ id: string; createdAt: string }> {
    const me = this.requireInboxUser(user);
    await this.accessible(me, conversationId);
    const text = body.trim();
    if (!text) throw new BadRequestException(EMPTY_MESSAGE);
    const now = new Date();
    const [message] = await this.prisma.$transaction([
      this.prisma.directMessage.create({ data: { conversationId, senderId: me.userId, body: text, createdAt: now } }),
      this.prisma.directConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now, staffLastReadAt: now },
      }),
    ]);
    return { id: message.id, createdAt: message.createdAt.toISOString() };
  }

  // ── Admins choose the handlers (FR .15) ─────────────────────────────────

  /** The school's handlers, and the users of the organization who could be added. */
  async handlers(
    user: AuthUserContext | undefined,
    schoolId: string,
  ): Promise<{ handlers: InboxHandler[]; candidates: InboxHandler[] }> {
    const admin = await this.requireAdminOfSchool(user, schoolId);
    const [handlers, candidates] = await Promise.all([
      this.prisma.schoolInboxHandler.findMany({
        where: { schoolId },
        orderBy: { createdAt: 'asc' },
        select: { user: HANDLER_USER },
      }),
      this.prisma.user.findMany({
        where: { ...this.inboxUserWhere(admin.organizationId), inboxHandlerOf: { none: { schoolId } } },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        take: 100,
        ...HANDLER_USER,
      }),
    ]);
    return {
      handlers: handlers.map((h) => this.toHandler(h.user)),
      candidates: candidates.map((u) => this.toHandler(u)),
    };
  }

  /** FR .15: add a handler. Only users of the organization whose role has COMMUNICATION_INBOX (400). */
  async addHandler(user: AuthUserContext | undefined, schoolId: string, userId: string): Promise<InboxHandler[]> {
    const admin = await this.requireAdminOfSchool(user, schoolId);
    const eligible = await this.prisma.user.count({
      where: { id: userId, ...this.inboxUserWhere(admin.organizationId) },
    });
    if (!eligible) throw new BadRequestException(NOT_AN_INBOX_USER);
    await this.prisma.schoolInboxHandler.upsert({
      where: { schoolId_userId: { schoolId, userId } },
      update: {},
      create: { schoolId, userId, addedById: admin.userId },
    });
    console.log(`[Inbox] user ${userId} added as handler of school ${schoolId} by ${admin.userId}`);
    return (await this.handlers(user, schoolId)).handlers;
  }

  /** FR .15, BR .6: removing a handler removes their access at once. */
  async removeHandler(user: AuthUserContext | undefined, schoolId: string, userId: string): Promise<InboxHandler[]> {
    const admin = await this.requireAdminOfSchool(user, schoolId);
    await this.prisma.schoolInboxHandler.deleteMany({ where: { schoolId, userId } });
    console.log(`[Inbox] user ${userId} removed as handler of school ${schoolId} by ${admin.userId}`);
    return (await this.handlers(user, schoolId)).handlers;
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** Students never get here, whatever their role was granted (as BR-COM-003.7). */
  private requireInboxUser(user: AuthUserContext | undefined): InboxCaller {
    const me = requireUser(user);
    const role = roleOf(me);
    if (role === 'STUDENT' || role === 'PARENT') throw new ForbiddenException(NO_STUDENTS_DIRECT);
    if (!me.organizationId) throw new ForbiddenException(INBOX_ADMINS_ONLY);
    return { userId: me.userId, organizationId: me.organizationId, admin: isAdminRole(role) };
  }

  private handledSchoolWhere(me: InboxCaller): Prisma.SchoolWhereInput {
    return me.admin
      ? { organizationId: me.organizationId }
      : { organizationId: me.organizationId, inboxHandlers: { some: { userId: me.userId } } };
  }

  /** BR .6: inbox conversations of the caller's organization, in a school they handle. */
  private accessWhere(me: InboxCaller): Prisma.DirectConversationWhereInput {
    return { kind: 'SCHOOL_INBOX', organizationId: me.organizationId, school: this.handledSchoolWhere(me) };
  }

  /** BR .6: 404 for anyone who doesn't handle the conversation's school, so its existence isn't revealed. */
  private async accessible(me: InboxCaller, id: string): Promise<InboxRow> {
    const conversation = await this.prisma.directConversation.findFirst({
      where: { AND: [{ id }, this.accessWhere(me)] },
      include: INBOX_INCLUDE,
    });
    if (!conversation) throw new NotFoundException(INBOX_CONVERSATION_NOT_FOUND);
    return conversation;
  }

  /** Users of the organization whose role grants COMMUNICATION_INBOX, admins excepted (they handle every school). */
  private inboxUserWhere(organizationId: string): Prisma.UserWhereInput {
    return {
      organizationId,
      banned: false,
      role: {
        name: { notIn: ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'] },
        permissions: { some: { descriptiveId: INBOX_PERMISSION } },
      },
    };
  }

  private async requireAdminOfSchool(user: AuthUserContext | undefined, schoolId: string) {
    const me = requireUser(user);
    if (!isAdminRole(roleOf(me)) || !me.organizationId) throw new ForbiddenException(INBOX_ADMINS_ONLY);
    const school = await this.prisma.school.count({ where: { id: schoolId, organizationId: me.organizationId } });
    if (!school) throw new NotFoundException(SCHOOL_NOT_FOUND);
    return { userId: me.userId, organizationId: me.organizationId };
  }

  private toHandler(u: HandlerUserRow): InboxHandler {
    return { userId: u.id, name: personName(u), email: u.email, role: u.role?.name ?? null };
  }

  private summary(c: InboxRow): InboxConversationSummary {
    const last = c.messages[0];
    return {
      id: c.id,
      school: c.school ?? { id: c.schoolId ?? '', name: '' },
      parent: { id: c.parentUser.id, name: personName(c.parentUser) },
      student: c.student ? { id: c.student.id, name: `${c.student.firstName} ${c.student.fatherName}`.trim() } : null,
      subject: c.subject ?? '',
      lastMessageAt: (last?.createdAt ?? c.lastMessageAt).toISOString(),
      lastMessagePreview: last ? preview(last.body) : null,
      awaitingAnswer: !!last && last.senderId === c.parentUserId,
    };
  }
}
