import { AuthUserContext, OnboardingStep, sendUserInvitation } from '@/auth';
import {
  InboxConversationDetail,
  InboxConversationSummary,
  InboxEvent,
  InboxCategoryOption,
  InboxFilterKey,
  InboxHandler,
  personName,
  preview,
} from '@/shared';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { AssignmentMentionsService, MENTION_SELECT, mentionsCreate } from '../assignments/assignment-mentions';
import { PrismaService } from '../prisma.service';
import { PushService } from '../push/push.service';
import { EMAIL_IN_OTHER_ORGANIZATION } from '../teachers/teachers.service';
import { isAdminRole, NO_STUDENTS_DIRECT, requireUser, roleOf } from './communication-access';
import { EMPTY_MESSAGE, reopenInbox } from './direct.service';
import { awaitsAnswer, openInboxRows } from './inbox-attention';
import { ensureInboxCategories } from './inbox-categories.service';

export const INBOX_CONVERSATION_NOT_FOUND = 'Conversación no encontrada';
export const SCHOOL_NOT_FOUND = 'Escuela no encontrada';
export const INBOX_ADMINS_ONLY = 'Solo los administradores eligen quién atiende la bandeja';
export const NOT_AN_INBOX_USER = 'La persona no tiene permiso para atender la bandeja de la escuela';
export const INBOX_PERMISSION = 'COMMUNICATION_INBOX';
export const EMAIL_HAS_OTHER_ROLE = 'Ese correo ya tiene una cuenta con otro rol';
export { EMAIL_IN_OTHER_ORGANIZATION };
export const ALREADY_TAKEN = 'Otra persona ya tomó esta conversación';
export const ONLY_ASSIGNEE = 'Solo quien atiende la conversación o un administrador puede reasignarla';
export const NOT_A_HANDLER = 'La persona no atiende la bandeja de esta escuela';
export const CATEGORY_ONLY_OPEN = 'Solo se cambia la categoría de una conversación abierta';
export const CATEGORY_NOT_IN_SCHOOL = 'Elige una categoría activa de esta escuela';
export const ONLY_ASSIGNEE_RESOLVES =
  'Solo quien atiende la conversación o un administrador puede marcarla como resuelta';
/** COM-004-S08: the seeded role of school office staff. */
export const STAFF_ROLE = 'STAFF';

const PAGE_SIZE = 50;
const MAX_MESSAGES = 200;
const PERSON = { select: { id: true, name: true, firstName: true, lastName: true } } as const;
const HANDLER_USER = {
  select: {
    id: true,
    name: true,
    firstName: true,
    lastName: true,
    email: true,
    emailVerified: true,
    role: { select: { name: true } },
  },
} as const;

const INBOX_INCLUDE = {
  parentUser: PERSON,
  student: { select: { id: true, firstName: true, fatherName: true } },
  school: { select: { id: true, name: true } },
  assignee: PERSON,
  resolvedBy: PERSON,
  category: { select: { id: true, name: true } },
  messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, senderId: true, createdAt: true } },
} satisfies Prisma.DirectConversationInclude;
const ADMIN_ROLE_NAMES = ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'];
const who = (u: { id: string; name: string | null; firstName: string; lastName: string } | null) =>
  u ? { id: u.id, name: personName(u) } : null;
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly mentions: AssignmentMentionsService,
    // MOB-002: optional so unit tests can build the service with Prisma alone.
    @Optional() private readonly push?: PushService,
  ) {}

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
    filter: { schoolId?: string; q?: string; page?: number; filter?: InboxFilterKey; categoryId?: string } = {},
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
          // FR .9: category filter.
          ...(filter.categoryId ? [{ categoryId: filter.categoryId }] : []),
          // FR .9: Sin asignar / Asignadas a mí / Todas.
          // FR .9: *Resueltas* lists resolved ones; every other filter lists open ones.
          { status: filter.filter === 'RESOLVED' ? ('RESOLVED' as const) : ('OPEN' as const) },
          ...(filter.filter === 'UNASSIGNED' ? [{ assigneeUserId: null }] : []),
          ...(filter.filter === 'MINE' ? [{ assigneeUserId: me.userId }] : []),
          { messages: { some: {} } },
          ...match,
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      skip: Math.max(0, filter.page ?? 0) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: INBOX_INCLUDE,
    });
    const unread = await this.unreadFor(
      me.userId,
      rows.map((c) => c.id),
    );
    return rows.map((c) => this.summary(c, unread.get(c.id) ?? 0));
  }

  /** FR .9: a conversation with its messages and their real authors. Opening it marks it read for the parent's *Leído*. */
  async get(user: AuthUserContext | undefined, conversationId: string): Promise<InboxConversationDetail> {
    const me = this.requireInboxUser(user);
    const conversation = await this.accessible(me, conversationId);
    const now = new Date();
    // The parent's *Leído* turns on when any handler reads it; unread is per handler (BR .10).
    await this.prisma.directConversation.update({ where: { id: conversationId }, data: { staffLastReadAt: now } });
    await this.markRead(conversationId, me.userId, now);
    const [messages, events] = await Promise.all([
      this.prisma.directMessage.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        take: MAX_MESSAGES,
        include: { sender: PERSON, mentions: MENTION_SELECT },
      }),
      this.prisma.directInboxEvent.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'asc' },
        include: { actor: PERSON, assignee: PERSON, category: { select: { id: true, name: true } } },
      }),
    ]);
    const mentioned = await this.mentions.forReader(user, messages);
    return {
      ...this.summary(conversation),
      history: events.map(
        (e): InboxEvent => ({
          id: e.id,
          type: e.type,
          actor: who(e.actor),
          assignee: who(e.assignee),
          category: e.category,
          createdAt: e.createdAt.toISOString(),
        }),
      ),
      canTake: conversation.status === 'OPEN' && !conversation.assigneeUserId,
      canReassign: me.admin || conversation.assigneeUserId === me.userId,
      canResolve: conversation.status === 'OPEN' && (me.admin || conversation.assigneeUserId === me.userId),
      canReopen: conversation.status === 'RESOLVED',
      canChangeCategory: conversation.status === 'OPEN',
      messages: messages.reverse().map((m) => ({
        id: m.id,
        body: m.body,
        sender: m.sender ? { id: m.sender.id, name: personName(m.sender) } : null,
        fromParent: m.senderId === conversation.parentUserId,
        mine: m.senderId === me.userId,
        createdAt: m.createdAt.toISOString(),
        mentions: mentioned.get(m.id) ?? [],
      })),
    };
  }

  /**
   * FR .11, BR .8: any handler of the school answers, assigned or not. Answering an unassigned
   * conversation assigns it to whoever answered, so it never stays *Sin asignar* after a staff answer.
   */
  async send(
    user: AuthUserContext | undefined,
    conversationId: string,
    body: string,
  ): Promise<{ id: string; createdAt: string }> {
    const me = this.requireInboxUser(user);
    const conversation = await this.accessible(me, conversationId);
    const text = body.trim();
    if (!text) throw new BadRequestException(EMPTY_MESSAGE);
    const now = new Date();
    // ACA-003 BR .6, .9: resolved as the author in the inbox's school, stored with the message.
    const mentioned = await this.mentions.resolveForAuthor(user, text, conversation.schoolId);
    const [message] = await this.prisma.$transaction([
      this.prisma.directMessage.create({
        data: { conversationId, senderId: me.userId, body: text, createdAt: now, ...mentionsCreate(mentioned) },
      }),
      this.prisma.directConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now, staffLastReadAt: now },
      }),
    ]);
    await this.markRead(conversationId, me.userId, now);
    // BR .8: an implicit *Tomar*. Only if still unassigned, so a concurrent take wins cleanly.
    const taken = await this.prisma.directConversation.updateMany({
      where: { id: conversationId, assigneeUserId: null },
      data: { assigneeUserId: me.userId },
    });
    if (taken.count) {
      await this.prisma.directInboxEvent.create({
        data: { conversationId, type: 'ASSIGNED', actorId: me.userId, assigneeUserId: me.userId },
      });
    }
    // MOB-002-S01: the parent's phones get a push (fire and forget; never blocks the answer).
    void this.push?.directMessageSent(conversationId, me.userId);
    return { id: message.id, createdAt: message.createdAt.toISOString() };
  }

  // ── Assignment (FR .10) ─────────────────────────────────────────────────

  /**
   * FR .10, BR .7: *Tomar* (no assignee given, or the caller) an unassigned conversation, or assign
   * it to another handler of its school. Only the current assignee or an admin reassigns (403);
   * taking one somebody already took is 409, so the UI refreshes. The parent gets no message.
   */
  async assign(
    user: AuthUserContext | undefined,
    conversationId: string,
    assigneeUserId?: string,
  ): Promise<InboxConversationDetail> {
    const me = this.requireInboxUser(user);
    const conversation = await this.accessible(me, conversationId);
    const target = assigneeUserId || me.userId;
    const current = conversation.assigneeUserId;
    if (target === current) return this.get(user, conversationId);

    if (current) {
      if (!me.admin && current !== me.userId) {
        throw target === me.userId ? new ConflictException(ALREADY_TAKEN) : new ForbiddenException(ONLY_ASSIGNEE);
      }
    } else if (target !== me.userId && !me.admin) {
      // Unassigned: a handler takes it for themselves; only admins hand it to someone else.
      throw new ForbiddenException(ONLY_ASSIGNEE);
    }
    if (!(await this.handlesSchool(target, me.organizationId, conversation.schoolId))) {
      throw new BadRequestException(NOT_A_HANDLER);
    }

    // Optimistic: only if nobody changed the assignee since we read it.
    const updated = await this.prisma.directConversation.updateMany({
      where: { id: conversationId, assigneeUserId: current },
      data: { assigneeUserId: target },
    });
    if (!updated.count) throw new ConflictException(ALREADY_TAKEN);
    await this.prisma.directInboxEvent.create({
      data: { conversationId, type: 'ASSIGNED', actorId: me.userId, assigneeUserId: target },
    });
    return this.get(user, conversationId);
  }

  // ── Status (FR .12, BR .9) ──────────────────────────────────────────────

  /** FR .12, BR .9: the assignee or an admin marks it resolved (403 otherwise). Resolving twice changes nothing. */
  async resolve(user: AuthUserContext | undefined, conversationId: string): Promise<InboxConversationDetail> {
    const me = this.requireInboxUser(user);
    const conversation = await this.accessible(me, conversationId);
    if (conversation.status === 'RESOLVED') return this.get(user, conversationId);
    if (!me.admin && conversation.assigneeUserId !== me.userId) throw new ForbiddenException(ONLY_ASSIGNEE_RESOLVES);
    const updated = await this.prisma.directConversation.updateMany({
      where: { id: conversationId, status: 'OPEN' },
      data: { status: 'RESOLVED', resolvedAt: new Date(), resolvedById: me.userId },
    });
    if (updated.count) {
      await this.prisma.directInboxEvent.create({ data: { conversationId, type: 'RESOLVED', actorId: me.userId } });
    }
    return this.get(user, conversationId);
  }

  /** FR .12: any handler of the school reopens a resolved conversation; the assignee stays. */
  async reopen(user: AuthUserContext | undefined, conversationId: string): Promise<InboxConversationDetail> {
    const me = this.requireInboxUser(user);
    await this.accessible(me, conversationId);
    await reopenInbox(this.prisma, conversationId, me.userId);
    return this.get(user, conversationId);
  }

  // ── Categories (FR .9, .12) ─────────────────────────────────────────────

  /** FR .9, .12: the categories of a school the caller handles, to filter by or move a conversation to. */
  async categoryOptions(user: AuthUserContext | undefined, schoolId: string): Promise<InboxCategoryOption[]> {
    const me = this.requireInboxUser(user);
    const school = await this.prisma.school.count({ where: { AND: [{ id: schoolId }, this.handledSchoolWhere(me)] } });
    if (!school) throw new NotFoundException(SCHOOL_NOT_FOUND);
    await ensureInboxCategories(this.prisma, schoolId);
    return this.prisma.schoolInboxCategory.findMany({
      where: { schoolId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, active: true },
    });
  }

  /**
   * FR .12, BR .13: any handler moves an open conversation to another active category of its school
   * (400 otherwise). Recorded in the history; the assignee doesn't change.
   */
  async changeCategory(
    user: AuthUserContext | undefined,
    conversationId: string,
    categoryId: string,
  ): Promise<InboxConversationDetail> {
    const me = this.requireInboxUser(user);
    const conversation = await this.accessible(me, conversationId);
    if (conversation.status !== 'OPEN') throw new BadRequestException(CATEGORY_ONLY_OPEN);
    if (conversation.categoryId === categoryId) return this.get(user, conversationId);
    const category = await this.prisma.schoolInboxCategory.count({
      where: { id: categoryId, schoolId: conversation.schoolId ?? '', active: true },
    });
    if (!category) throw new BadRequestException(CATEGORY_NOT_IN_SCHOOL);
    await this.prisma.directConversation.update({ where: { id: conversationId }, data: { categoryId } });
    await this.prisma.directInboxEvent.create({
      data: { conversationId, type: 'CATEGORY_CHANGED', actorId: me.userId, categoryId },
    });
    return this.get(user, conversationId);
  }

  /** FR .10: the handlers of a school the caller handles, to reassign a conversation to. */
  async assignees(user: AuthUserContext | undefined, schoolId: string): Promise<InboxHandler[]> {
    const me = this.requireInboxUser(user);
    const school = await this.prisma.school.count({ where: { AND: [{ id: schoolId }, this.handledSchoolWhere(me)] } });
    if (!school) throw new NotFoundException(SCHOOL_NOT_FOUND);
    const rows = await this.prisma.schoolInboxHandler.findMany({
      where: { schoolId },
      orderBy: { createdAt: 'asc' },
      select: { user: HANDLER_USER },
    });
    return rows.map((h) => this.toHandler(h.user, new Map()));
  }

  /** BR .7: a handler of the school, or an admin of the organization (admins handle every school). */
  private async handlesSchool(userId: string, organizationId: string, schoolId: string | null): Promise<boolean> {
    if (!schoolId) return false;
    const [handler, admin] = await Promise.all([
      this.prisma.schoolInboxHandler.count({ where: { schoolId, userId } }),
      this.prisma.user.count({ where: { id: userId, organizationId, role: { name: { in: ADMIN_ROLE_NAMES } } } }),
    ]);
    return handler + admin > 0;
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
    const pending = [...handlers.map((h) => h.user), ...candidates].filter((u) => !u.emailVerified).map((u) => u.id);
    const statuses = pending.length
      ? await this.prisma.invitationStatus.findMany({
          where: { userId: { in: pending } },
          select: { userId: true, status: true },
        })
      : [];
    const invitation = new Map(statuses.map((s) => [s.userId, s.status]));
    return {
      handlers: handlers.map((h) => this.toHandler(h.user, invitation)),
      candidates: candidates.map((u) => this.toHandler(u, invitation)),
    };
  }

  /**
   * COM-004 FR .17, BR .15: an admin invites a member of office staff to this school's inbox. That
   * creates their account with the *Personal administrativo* role in the admin's organization, makes
   * them a handler of the school, and emails them a link to set their password, as for invited
   * teachers. An existing STAFF account of the organization is just added. No other account is ever
   * taken over (409).
   */
  async inviteStaff(
    user: AuthUserContext | undefined,
    schoolId: string,
    input: { firstName: string; lastName: string; email: string },
  ): Promise<InboxHandler[]> {
    const admin = await this.requireAdminOfSchool(user, schoolId);
    const email = input.email.trim().toLowerCase();
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    if (!firstName || !lastName) throw new BadRequestException('Indica el nombre y el apellido');

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, organizationId: true, role: { select: { name: true } } },
    });
    if (existing) {
      if (existing.organizationId && existing.organizationId !== admin.organizationId) {
        throw new ConflictException(EMAIL_IN_OTHER_ORGANIZATION);
      }
      if (existing.organizationId !== admin.organizationId || existing.role?.name !== STAFF_ROLE) {
        throw new ConflictException(EMAIL_HAS_OTHER_ROLE);
      }
      return this.addHandler(user, schoolId, existing.id);
    }

    const [role, organization] = await Promise.all([
      this.prisma.role.findFirstOrThrow({ where: { organizationId: null, name: STAFF_ROLE }, select: { id: true } }),
      this.prisma.organization.findUnique({ where: { id: admin.organizationId }, select: { name: true } }),
    ]);
    // Random placeholder secret: usable only after the invitee sets their own password from the email.
    const password = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);
    const created = await this.prisma.$transaction(async (tx) => {
      const account = await tx.user.create({
        data: {
          email,
          firstName,
          lastName,
          name: `${firstName} ${lastName}`,
          password,
          organizationId: admin.organizationId,
          roleId: role.id,
          emailVerified: false,
          // Admin-created accounts skip onboarding, as invited teachers do.
          onboardingStep: OnboardingStep.COMPLETED,
        },
        select: { id: true },
      });
      await tx.account.create({
        data: { id: randomUUID(), accountId: account.id, providerId: 'credential', userId: account.id, password },
      });
      await tx.schoolInboxHandler.create({ data: { schoolId, userId: account.id, addedById: admin.userId } });
      return account;
    });

    try {
      await sendUserInvitation({
        prisma: this.prisma,
        email,
        name: `${firstName} ${lastName}`,
        role: 'staff',
        organizationName: organization?.name || 'Skooltrak',
      });
      await this.prisma.invitationStatus.upsert({
        where: { userId: created.id },
        create: { userId: created.id, status: 'SENT' },
        update: { status: 'SENT', detail: null },
      });
      await this.prisma.onboardingAuditLog.create({
        data: {
          action: 'INVITATION_CREATED',
          userId: created.id,
          organizationId: admin.organizationId,
          detail: 'role=STAFF',
        },
      });
    } catch (error) {
      // The account and the handler stay; the admin sees "No se pudo enviar" and can resend.
      const detail = (error as Error).message;
      await this.prisma.invitationStatus.upsert({
        where: { userId: created.id },
        create: { userId: created.id, status: 'FAILED', detail },
        update: { status: 'FAILED', detail },
      });
      await this.prisma.onboardingAuditLog.create({
        data: {
          action: 'INVITATION_EMAIL_FAILED',
          userId: created.id,
          organizationId: admin.organizationId,
          detail: 'role=STAFF',
        },
      });
    }
    // ids only: never the email address (personal data) in the application logs.
    console.log(`[Inbox] staff user ${created.id} invited to school ${schoolId} by ${admin.userId}`);
    return (await this.handlers(user, schoolId)).handlers;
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
    // BR .13: nor do they keep getting a category's new conversations.
    await this.prisma.schoolInboxCategory.updateMany({
      where: { schoolId, defaultAssigneeUserId: userId },
      data: { defaultAssigneeUserId: null },
    });
    // BR .6: their assignments in this school go back to *Sin asignar*, and the history says so.
    const assigned = await this.prisma.directConversation.findMany({
      where: { kind: 'SCHOOL_INBOX', schoolId, assigneeUserId: userId, status: 'OPEN' },
      select: { id: true },
    });
    if (assigned.length) {
      const ids = assigned.map((c) => c.id);
      await this.prisma.$transaction([
        this.prisma.directConversation.updateMany({ where: { id: { in: ids } }, data: { assigneeUserId: null } }),
        this.prisma.directInboxEvent.createMany({
          data: ids.map((conversationId) => ({
            conversationId,
            type: 'UNASSIGNED' as const,
            actorId: admin.userId,
            assigneeUserId: userId,
          })),
        }),
      ]);
    }
    console.log(`[Inbox] user ${userId} removed as handler of school ${schoolId} by ${admin.userId}`);
    return (await this.handlers(user, schoolId)).handlers;
  }

  /**
   * FR .13, BR .10: the sidebar badge. Open conversations of the schools the caller handles that
   * nobody has taken, plus the caller's own awaiting an answer. 0 for anyone who handles no inbox.
   */
  async badge(user: AuthUserContext | undefined): Promise<number> {
    const role = roleOf(user);
    if (!user?.userId || !user.organizationId || role === 'STUDENT' || role === 'PARENT') return 0;
    const me: InboxCaller = { userId: user.userId, organizationId: user.organizationId, admin: isAdminRole(role) };
    const rows = await openInboxRows(this.prisma, this.accessWhere(me));
    return rows.filter((r) => !r.assigneeUserId || (r.assigneeUserId === me.userId && awaitsAnswer(r))).length;
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private markRead(conversationId: string, userId: string, at: Date) {
    return this.prisma.directInboxRead.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId, lastReadAt: at },
      update: { lastReadAt: at },
    });
  }

  /** BR .10: per conversation, the messages from others since the caller last opened it. */
  private async unreadFor(userId: string, conversationIds: string[]): Promise<Map<string, number>> {
    if (!conversationIds.length) return new Map();
    const reads = await this.prisma.directInboxRead.findMany({
      where: { userId, conversationId: { in: conversationIds } },
      select: { conversationId: true, lastReadAt: true },
    });
    const lastRead = new Map(reads.map((r) => [r.conversationId, r.lastReadAt]));
    const counts = await Promise.all(
      conversationIds.map((conversationId) => {
        const since = lastRead.get(conversationId);
        return this.prisma.directMessage.count({
          where: { conversationId, NOT: { senderId: userId }, ...(since ? { createdAt: { gt: since } } : {}) },
        });
      }),
    );
    return new Map(conversationIds.map((id, i) => [id, counts[i]]));
  }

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
        name: { notIn: ADMIN_ROLE_NAMES },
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

  private toHandler(u: HandlerUserRow, invitation: Map<string, string>): InboxHandler {
    const status = invitation.get(u.id);
    return {
      userId: u.id,
      name: personName(u),
      email: u.email,
      role: u.role?.name ?? null,
      invitation: u.emailVerified ? null : status === 'SENT' || status === 'FAILED' ? status : 'PENDING',
    };
  }

  private summary(c: InboxRow, unread = 0): InboxConversationSummary {
    const last = c.messages[0];
    return {
      id: c.id,
      school: c.school ?? { id: c.schoolId ?? '', name: '' },
      parent: { id: c.parentUser.id, name: personName(c.parentUser) },
      student: c.student ? { id: c.student.id, name: `${c.student.firstName} ${c.student.fatherName}`.trim() } : null,
      subject: c.subject ?? '',
      lastMessageAt: (last?.createdAt ?? c.lastMessageAt).toISOString(),
      lastMessagePreview: last ? preview(last.body) : null,
      unread,
      // BR .10: only open conversations await an answer.
      awaitingAnswer: c.status === 'OPEN' && !!last && last.senderId === c.parentUserId,
      assignee: who(c.assignee),
      category: c.category,
      status: c.status,
      resolvedAt: c.resolvedAt?.toISOString() ?? null,
      resolvedBy: who(c.resolvedBy),
    };
  }
}
