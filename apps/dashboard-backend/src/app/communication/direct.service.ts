import { AuthUserContext, Language } from '@/auth';
import { apiError, requestLanguage } from '@/auth/errors';
import {
  CommPerson,
  DirectConversationDetail,
  DirectConversationSummary,
  DirectRecipient,
  DirectReport,
  DirectReview,
  DirectInboxSchool,
  DirectPreferences,
  DirectTeacher,
  ParentInboxStatusKey,
  personName,
  preview,
} from '@/shared';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AssignmentMentionsService, MENTION_SELECT, mentionsCreate } from '../assignments/assignment-mentions';
import { PrismaService } from '../prisma.service';
import { notifyDirectMessage, notifyInBackground } from '../notifications/parent-notifications';
import { PushService } from '../push/push.service';
import { DirectAvatarsService, EMPTY_FACES, FaceBook } from './direct-avatars';
import { isAdminRole, parentChildWhere, reachableStudentWhere, requireStaff, requireUser, roleOf, taughtByWhere } from './communication-access';
import { normalizeOfficeHours } from './office-hours';
import { ensureInboxCategories } from './inbox-categories.service';
import { clipLabel, guardianLabel, pairKey, schoolStaffPerson, TeacherPair, teacherLabels } from './direct-labels';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { ReportDirectInput, ResolveDirectReportInput, SendDirectMessageInput, StartDirectInput, StartInboxInput, StartTeacherDirectInput } from './dto/communication.input';


const PERSON = { select: { id: true, name: true, firstName: true, lastName: true } } as const;
const MAX_CONVERSATIONS = 100;
const MAX_MESSAGES = 200;
const MAX_RECIPIENTS = 30;

const CONVERSATION_INCLUDE = {
  staffUser: PERSON,
  parentUser: PERSON,
  // The crest a parent sees for the school inbox (COM-006 FR .3): its logo key is signed in the batch.
  school: { select: { id: true, name: true, logo: true, primaryColor: true } },
  category: { select: { name: true } },
  // `schoolId`: the school context of a mention in a conversation about a child (ACA-003 BR .6).
  // COM-006 BR .5: the school's name labels a guardian for staff; the group and its homeroom teacher label a teacher for a parent.
  student: {
    select: {
      id: true,
      firstName: true,
      fatherName: true,
      schoolId: true,
      school: { select: { name: true } },
      classGroup: { select: { name: true, teacherId: true } },
    },
  },
  messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, senderId: true, createdAt: true } },
} satisfies Prisma.DirectConversationInclude;

type ConversationRow = Prisma.DirectConversationGetPayload<{ include: typeof CONVERSATION_INCLUDE }>;

const STUDENT_NAME = { select: { id: true, firstName: true, fatherName: true } } as const;
const PARTIES = { staffUser: PERSON, parentUser: PERSON, student: STUDENT_NAME, school: { select: { name: true } } } as const;
const REPORT_INCLUDE = {
  reportedBy: PERSON,
  resolvedBy: PERSON,
  conversation: { select: { id: true, ...PARTIES } },
} satisfies Prisma.DirectConversationReportInclude;
type ReportRow = Prisma.DirectConversationReportGetPayload<{ include: typeof REPORT_INCLUDE }>;
const MAX_REPORTS = 200;
const MAX_ACCESSES = 50;

const who = (u: { id: string; name: string | null; firstName: string; lastName: string } | null) =>
  u ? { id: u.id, name: personName(u) } : null;
const studentOf = (s: { id: string; firstName: string; fatherName: string } | null) =>
  s ? { id: s.id, name: `${s.firstName} ${s.fatherName}`.trim() } : null;
/** COM-004 FR .8: the status a parent sees; null for a teacher conversation. */
function inboxStatusFor(c: { kind: string; status: string; assigneeUserId: string | null }): ParentInboxStatusKey | null {
  if (c.kind !== 'SCHOOL_INBOX') return null;
  if (c.status === 'RESOLVED') return 'RESOLVED';
  return c.assigneeUserId ? 'IN_PROGRESS' : 'RECEIVED';
}

/**
 * The staff side of a conversation, for admins reviewing a report: the member of staff, or for a
 * school inbox conversation (no single staff participant) the school's inbox.
 */
const staffSide = (c: { staffUser: Parameters<typeof who>[0]; school?: { name: string } | null }, language: Language) => {
  const { id, name } = schoolStaffPerson(language);
  return who(c.staffUser) ?? { id, name: c.school ? `${name} · ${c.school.name}` : name };
};

/**
 * COM-003 direct messages: one-to-one between staff and a parent. Staff start them, parents reply,
 * students never see them (BR .7–.9).
 */
@Injectable()
export class DirectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mentions: AssignmentMentionsService,
    // MOB-002: optional so unit tests can build the service with Prisma alone.
    @Optional() private readonly push?: PushService,
    // COM-006: optional like `push`, so a unit test can leave faces out (every picture is then null).
    @Optional() private readonly faces?: DirectAvatarsService,
  ) {}

  /** FR .14: the caller's conversations, latest activity first. */
  async list(user: AuthUserContext | undefined, acceptLanguage?: string): Promise<DirectConversationSummary[]> {
    const me = this.requireDirectUser(user);
    const rows = await this.prisma.directConversation.findMany({
      where: { OR: [{ staffUserId: me.userId }, { parentUserId: me.userId }], messages: { some: {} } },
      orderBy: { lastMessageAt: 'desc' },
      take: MAX_CONVERSATIONS,
      include: CONVERSATION_INCLUDE,
    });
    const unread = await Promise.all(rows.map((c) => this.unreadIn(c, me.userId)));
    // COM-006 BR .3: one batch for the whole page.
    const book = await this.resolveFaces(me, {
      userIds: rows.flatMap((c) => {
        const other = this.counterpartOf(c, me.userId);
        return other ? [other.id] : [];
      }),
      studentIds: rows.flatMap((c) => (c.studentId ? [c.studentId] : [])),
      schools: rows.flatMap((c) => (c.school ? [c.school] : [])),
    });
    // COM-006 BR .5: the labels in a constant number of queries, not one set per row.
    const language = await this.language(me, acceptLanguage);
    const labels = await this.labelsFor(me.userId, rows, language);
    return rows.map((c, i) => this.summary(c, me.userId, unread[i], book, labels.get(c.id) ?? null, language));
  }

  /** FR .15. */
  async unreadCount(user: AuthUserContext | undefined): Promise<number> {
    if (!user?.userId || roleOf(user) === 'STUDENT') return 0;
    const rows = await this.prisma.directConversation.findMany({
      where: { OR: [{ staffUserId: user.userId }, { parentUserId: user.userId }] },
      select: { id: true, staffUserId: true, staffLastReadAt: true, parentLastReadAt: true },
    });
    const counts = await Promise.all(rows.map((c) => this.unreadIn(c, user.userId)));
    return counts.reduce((a, b) => a + b, 0);
  }

  /** FR .12 / BR .8: students the caller reaches, each with the parents who have an account. */
  async recipients(user: AuthUserContext | undefined, q?: string): Promise<DirectRecipient[]> {
    const staff = await requireStaff(this.prisma, user);
    const terms = (q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 4);
    const nameMatch: Prisma.StudentWhereInput[] = terms.map((t) => ({
      OR: [
        { firstName: { contains: t, mode: 'insensitive' } },
        { fatherName: { contains: t, mode: 'insensitive' } },
        { motherName: { contains: t, mode: 'insensitive' } },
        { parents: { some: { OR: [{ firstName: { contains: t, mode: 'insensitive' } }, { fatherName: { contains: t, mode: 'insensitive' } }] } } },
      ],
    }));
    const students = await this.prisma.student.findMany({
      where: { AND: [reachableStudentWhere(staff), { parents: { some: { userId: { not: null } } } }, ...nameMatch] },
      orderBy: [{ fatherName: 'asc' }, { firstName: 'asc' }],
      take: MAX_RECIPIENTS,
      select: {
        id: true,
        firstName: true,
        fatherName: true,
        classGroup: { select: { name: true } },
        parents: { where: { userId: { not: null } }, select: { user: PERSON } },
      },
    });
    // COM-006 BR .3, FR .10: one batch for every student and guardian of the response, however many
    // rows. The student's photo follows BR .1 (staff see it only with consent, admins always).
    const book = await this.resolveFaces(this.requireDirectUser(user), {
      userIds: students.flatMap((s) => s.parents.flatMap((p) => (p.user ? [p.user.id] : []))),
      studentIds: students.map((s) => s.id),
    });
    return students.map((s) => {
      const face = book.student(s.id);
      return {
        student: {
          id: s.id,
          name: `${s.firstName} ${s.fatherName}`.trim(),
          group: s.classGroup?.name ?? null,
          imageUrl: face.imageUrl,
          color: face.color,
        },
        parents: s.parents.flatMap((p) => (p.user ? [this.person(p.user, book)] : [])),
      };
    });
  }

  // ── Parent → teacher (COM-004) ──────────────────────────────────────────

  /**
   * COM-004 FR .1, BR .1: the teachers a parent may write to about a child. They are the teachers of
   * the child's courses (active roster) and the child's homeroom teacher, each with a user account. A
   * child the parent isn't linked to, or who isn't active, is 404.
   */
  async teachers(user: AuthUserContext | undefined, studentId: string): Promise<DirectTeacher[]> {
    const parent = this.requireParent(user);
    const student = await this.parentChild(parent.userId, studentId);
    const rows = await this.prisma.teacher.findMany({
      where: {
        organizationId: student.organizationId,
        userId: { not: null },
        // BR .12: teachers who turned parent messages off aren't offered (no reason is shown).
        acceptsParentMessages: true,
        OR: [
          { courses: { some: { enrollments: { some: { studentId, excluded: false } } } } },
          ...(student.classGroupId ? [{ classGroups: { some: { id: student.classGroupId } } }] : []),
        ],
      },
      orderBy: [{ fatherName: 'asc' }, { firstName: 'asc' }],
      select: {
        user: PERSON,
        courses: {
          where: { enrollments: { some: { studentId, excluded: false } } },
          orderBy: { name: 'asc' },
          select: { name: true },
        },
        classGroups: { where: { id: student.classGroupId ?? '' }, select: { name: true } },
        officeHours: true,
      },
    });
    // COM-006 BR .3, FR .1: one batch for every teacher of the list. The family of the child may see
    // the teacher's official photo (BR-PPL-001.3).
    const book = await this.resolveFaces(parent, { userIds: rows.flatMap((t) => (t.user ? [t.user.id] : [])) });
    return rows.flatMap((t) => {
      if (!t.user) return [];
      const face = book.person(t.user.id);
      return [
        {
          userId: t.user.id,
          name: personName(t.user),
          courses: t.courses.map((c) => c.name),
          homeroomOf: t.classGroups[0]?.name ?? null,
          officeHours: t.officeHours ?? null,
          imageUrl: face.imageUrl,
          color: face.color,
        },
      ];
    });
  }

  /**
   * COM-004 FR .2, BR .1–.3: a parent writes to one of the child's teachers. This starts the
   * conversation about that child, or reopens the existing one with the same teacher, parent and
   * child (including one the teacher started).
   */
  async startWithTeacher(
    user: AuthUserContext | undefined,
    input: StartTeacherDirectInput,
    acceptLanguage?: string,
  ): Promise<DirectConversationDetail> {
    const parent = this.requireParent(user);
    if (!input.body?.trim()) throw new BadRequestException(apiError('communication.emptyMessage'));
    const student = await this.parentChild(parent.userId, input.studentId);
    const teacher = await this.prisma.teacher.findFirst({
      where: { userId: input.teacherUserId, organizationId: student.organizationId },
      select: { id: true, acceptsParentMessages: true },
    });
    const taught =
      !!teacher && (await this.prisma.student.count({ where: { AND: [{ id: student.id }, taughtByWhere(teacher.id)] } })) > 0;
    if (!taught) throw new ForbiddenException(apiError('communication.teacherNotReachable'));

    const key = {
      organizationId: student.organizationId,
      staffUserId: input.teacherUserId,
      parentUserId: parent.userId,
      studentId: student.id,
    };
    const existing = await this.prisma.directConversation.findFirst({
      where: key,
      select: { id: true, _count: { select: { messages: true } } },
    });
    // BR .12: opted out, the teacher gets no NEW conversations; one that already has messages goes on.
    if (teacher?.acceptsParentMessages === false && !existing?._count?.messages) {
      throw new ForbiddenException(apiError('communication.teacherNotAccepting'));
    }
    const id =
      existing?.id ??
      (await this.prisma.directConversation.create({ data: { ...key, startedById: parent.userId }, select: { id: true } })).id;
    await this.send(user, id, { body: input.body });
    return this.get(user, id, acceptLanguage);
  }

  // ── Teacher preferences (COM-004-S07) ───────────────────────────────────

  /** FR .5, .6: the caller's preferences; teachers only (403). */
  async preferences(user: AuthUserContext | undefined): Promise<DirectPreferences> {
    const teacher = await this.requireTeacherRecord(user);
    return { acceptsParentMessages: teacher.acceptsParentMessages, officeHours: teacher.officeHours ?? null };
  }

  /** FR .5, .6: switch parent-started messages on/off and set the horario de atención (≤ 120, empty clears). */
  async updatePreferences(user: AuthUserContext | undefined, input: Partial<DirectPreferences>): Promise<DirectPreferences> {
    const teacher = await this.requireTeacherRecord(user);
    const data: { acceptsParentMessages?: boolean; officeHours?: string | null } = {};
    if (input.acceptsParentMessages !== undefined) data.acceptsParentMessages = input.acceptsParentMessages;
    if (input.officeHours !== undefined) {
      data.officeHours = normalizeOfficeHours(input.officeHours);
    }
    const row = await this.prisma.teacher.update({
      where: { id: teacher.id },
      data,
      select: { acceptsParentMessages: true, officeHours: true },
    });
    return { acceptsParentMessages: row.acceptsParentMessages, officeHours: row.officeHours ?? null };
  }

  private async requireTeacherRecord(user: AuthUserContext | undefined) {
    const me = requireUser(user);
    const teacher =
      roleOf(me) === 'TEACHER' && me.organizationId
        ? await this.prisma.teacher.findFirst({
            where: { userId: me.userId, organizationId: me.organizationId },
            select: { id: true, acceptsParentMessages: true, officeHours: true },
          })
        : null;
    if (!teacher) throw new ForbiddenException(apiError('communication.teachersOnly'));
    return teacher;
  }

  // ── Parent → school inbox (COM-004-S02) ─────────────────────────────────

  /**
   * COM-004 FR .7, BR .4: the school inbox the parent may write to about a child. That's the child's
   * school, once it has at least one handler; otherwise none.
   */
  async inboxSchools(user: AuthUserContext | undefined, studentId: string): Promise<DirectInboxSchool[]> {
    const parent = this.requireParent(user);
    const student = await this.parentChild(parent.userId, studentId);
    const school = await this.prisma.school.findFirst({
      where: { id: student.schoolId, inboxHandlers: { some: {} } },
      select: { id: true, name: true, logo: true, primaryColor: true },
    });
    if (!school) return [];
    // COM-006 FR .3: the crest the sheet shows, resolved in one call.
    const crest = (await this.resolveFaces(parent, { schools: [school] })).school(school.id);
    // COM-004 FR .7, .16: the parent picks one of the school's active categories.
    await ensureInboxCategories(this.prisma, school.id);
    const categories = await this.prisma.schoolInboxCategory.findMany({
      where: { schoolId: school.id, active: true },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true },
    });
    return [{ id: school.id, name: school.name, logoUrl: crest.logoUrl, primaryColor: crest.primaryColor, categories }];
  }

  /**
   * COM-004 FR .7, BR .4, .5: a parent writes to *Personal de la escuela* about a child. Every
   * message starts a new conversation, so each question is followed up on its own.
   */
  async startInbox(
    user: AuthUserContext | undefined,
    input: StartInboxInput,
    acceptLanguage?: string,
  ): Promise<DirectConversationDetail> {
    const parent = this.requireParent(user);
    const subject = input.subject?.trim() ?? '';
    if (subject.length < 3 || subject.length > 120) throw new BadRequestException(apiError('communication.subjectLength', { min: 3, max: 120 }));
    if (!input.body?.trim()) throw new BadRequestException(apiError('communication.emptyMessage'));
    const student = await this.parentChild(parent.userId, input.studentId);
    const handlers = await this.prisma.schoolInboxHandler.count({ where: { schoolId: student.schoolId } });
    if (!handlers) throw new ForbiddenException(apiError('communication.inboxUnavailable'));
    // BR .13: an active category of the child's school.
    const category = await this.prisma.schoolInboxCategory.findFirst({
      where: { id: input.categoryId, schoolId: student.schoolId, active: true },
      select: { id: true, defaultAssigneeUserId: true },
    });
    if (!category) throw new BadRequestException(apiError('communication.categoryRequired'));
    // BR .13: the category's default assignee gets it, while they still handle the school.
    const assigneeUserId =
      category.defaultAssigneeUserId &&
      (await this.prisma.schoolInboxHandler.count({
        where: { schoolId: student.schoolId, userId: category.defaultAssigneeUserId },
      }))
        ? category.defaultAssigneeUserId
        : null;

    const { id } = await this.prisma.directConversation.create({
      data: {
        organizationId: student.organizationId,
        kind: 'SCHOOL_INBOX',
        schoolId: student.schoolId,
        categoryId: category.id,
        subject,
        parentUserId: parent.userId,
        studentId: student.id,
        startedById: parent.userId,
        assigneeUserId,
      },
      select: { id: true },
    });
    if (assigneeUserId) {
      // No actor: it happened automatically ("Asignada automáticamente…").
      await this.prisma.directInboxEvent.create({ data: { conversationId: id, type: 'ASSIGNED', assigneeUserId } });
    }
    await this.send(user, id, { body: input.body });
    console.log(`[Direct] inbox conversation ${id} started in school ${student.schoolId}`);
    return this.get(user, id, acceptLanguage);
  }

  /** FR .12: start or reopen the conversation with a parent (about a child). */
  async start(
    user: AuthUserContext | undefined,
    input: StartDirectInput,
    acceptLanguage?: string,
  ): Promise<DirectConversationDetail> {
    const staff = await requireStaff(this.prisma, user);
    if (input.parentUserId === staff.userId) throw new BadRequestException(apiError('communication.ownRecipient'));
    const reachable = reachableStudentWhere(staff);

    if (input.studentId) {
      const student = await this.prisma.student.findFirst({
        where: { id: input.studentId, organizationId: staff.organizationId },
        select: { id: true, parents: { where: { userId: input.parentUserId }, select: { id: true } } },
      });
      if (!student) throw new NotFoundException(apiError('auth.studentNotFound'));
      if (!student.parents.length) throw new BadRequestException(apiError('communication.guardianNotLinked'));
      const inReach = await this.prisma.student.count({ where: { AND: [{ id: student.id }, reachable] } });
      if (!inReach) throw new ForbiddenException(apiError('communication.guardianNotReachable'));
    } else {
      const parent = await this.prisma.parent.count({
        where: { userId: input.parentUserId, organizationId: staff.organizationId, students: { some: reachable } },
      });
      if (!parent) throw new ForbiddenException(apiError('communication.guardianNotReachable'));
    }

    const studentId = input.studentId ?? null;
    const existing = await this.prisma.directConversation.findFirst({
      where: { staffUserId: staff.userId, parentUserId: input.parentUserId, studentId, organizationId: staff.organizationId },
      select: { id: true },
    });
    const id =
      existing?.id ??
      (
        await this.prisma.directConversation.create({
          data: {
            organizationId: staff.organizationId,
            staffUserId: staff.userId,
            parentUserId: input.parentUserId,
            studentId,
            startedById: staff.userId,
          },
          select: { id: true },
        })
      ).id;
    if (input.body?.trim()) await this.send(user, id, { body: input.body });
    return this.get(user, id, acceptLanguage);
  }

  /** FR .13: the conversation with its messages; opening it marks it read for the caller's side. */
  async get(
    user: AuthUserContext | undefined,
    conversationId: string,
    acceptLanguage?: string,
  ): Promise<DirectConversationDetail> {
    const me = this.requireDirectUser(user);
    const conversation = await this.participantConversation(me.userId, conversationId);
    const side = conversation.staffUserId === me.userId ? 'STAFF' : 'PARENT';
    const language = await this.language(me, acceptLanguage);
    // COM-004 BR .14: in a school inbox conversation the parent never sees who answered.
    const anonymise = conversation.kind === 'SCHOOL_INBOX';
    const now = new Date();
    await this.prisma.directConversation.update({
      where: { id: conversationId },
      data: side === 'STAFF' ? { staffLastReadAt: now } : { parentLastReadAt: now },
    });
    const otherReadAt = side === 'STAFF' ? conversation.parentLastReadAt : conversation.staffLastReadAt;
    const messages = await this.prisma.directMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: MAX_MESSAGES,
      include: { sender: PERSON, mentions: MENTION_SELECT },
    });
    // ACA-003-S04: a parent's chips open the conversation's child first.
    const mentioned = await this.mentions.forReader(me, messages, { studentId: conversation.studentId });
    // COM-006 BR .1–.3: one batch for the counterpart, the senders and the student. BR .2: a parent never
    // asks for a school-inbox handler (their sender id is not even looked up).
    const other = this.counterpartOf(conversation, me.userId);
    const book = await this.resolveFaces(me, {
      userIds: [
        ...(other ? [other.id] : []),
        ...messages.flatMap((m) => (m.sender && !(anonymise && m.senderId !== me.userId) ? [m.sender.id] : [])),
      ],
      studentIds: conversation.studentId ? [conversation.studentId] : [],
      schools: conversation.school ? [conversation.school] : [],
    });
    const [openReports, open, officeHours, labels, messageCount, startedBy, studentCourses] = await Promise.all([
      this.prisma.directConversationReport.count({ where: { conversationId, resolvedAt: null } }),
      this.isOpen(conversation),
      // COM-004 FR .6: the parent sees the teacher's horario de atención.
      side === 'PARENT' && conversation.kind !== 'SCHOOL_INBOX' && conversation.staffUserId
        ? this.prisma.teacher
            .findFirst({
              where: { userId: conversation.staffUserId, organizationId: conversation.organizationId },
              select: { officeHours: true },
            })
            .then((t) => t?.officeHours ?? null)
        : Promise.resolve(null),
      this.labelsFor(me.userId, [conversation], language),
      // COM-006 FR .7: the real count; `messages` is capped.
      this.prisma.directMessage.count({ where: { conversationId } }),
      this.startedBy(conversation, me.userId, side),
      this.studentCourses(me, conversation, side),
    ]);
    return {
      ...this.summary(conversation, me.userId, 0, book, labels.get(conversation.id) ?? null, language),
      side,
      reported: openReports > 0,
      open,
      officeHours,
      startedBy,
      startedAt: conversation.createdAt.toISOString(),
      messageCount,
      studentCourses,
      messages: messages.reverse().map((m) => ({
        id: m.id,
        body: m.body,
        mine: m.senderId === me.userId,
        sender: anonymise && m.senderId !== me.userId ? schoolStaffPerson(language) : m.sender ? this.person(m.sender, book) : null,
        createdAt: m.createdAt.toISOString(),
        readByCounterpart: m.senderId === me.userId && !!otherReadAt && otherReadAt >= m.createdAt,
        mentions: mentioned.get(m.id) ?? [],
      })),
    };
  }

  /** FR .13: either side writes. */
  async send(
    user: AuthUserContext | undefined,
    conversationId: string,
    input: SendDirectMessageInput,
  ): Promise<{ id: string; createdAt: string }> {
    const me = this.requireDirectUser(user);
    const conversation = await this.participantConversation(me.userId, conversationId);
    const body = input.body.trim();
    if (!body) throw new BadRequestException(apiError('communication.emptyMessage'));
    if (!(await this.isOpen(conversation))) throw new ForbiddenException(apiError('communication.conversationClosed'));
    const now = new Date();
    // ACA-003 BR .6, .9: resolved as the author, stored in the same transaction as the message. The
    // school context is the inbox's school, or the school of the child the conversation is about.
    const mentioned = await this.mentions.resolveForAuthor(me, body, conversation.schoolId ?? conversation.student?.schoolId);
    const [message] = await this.prisma.$transaction([
      this.prisma.directMessage.create({
        data: { conversationId, senderId: me.userId, body, createdAt: now, ...mentionsCreate(mentioned) },
      }),
      this.prisma.directConversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: now,
          ...(conversation.staffUserId === me.userId ? { staffLastReadAt: now } : { parentLastReadAt: now }),
        },
      }),
    ]);
    // COM-004 BR .9: the parent writing again reopens a resolved inbox conversation (assignee kept).
    if (conversation.kind === 'SCHOOL_INBOX' && conversation.parentUserId === me.userId) {
      await reopenInbox(this.prisma, conversationId, me.userId);
    }
    // MOB-002-S01: staff writing pushes to the parent's phones (fire and forget; never blocks the send).
    void this.push?.directMessageSent(conversationId, me.userId);
    // MOB-003-S05: and leaves the parent an in-app notification (same rule: staff writing only).
    notifyInBackground(`direct ${conversationId}`, () => notifyDirectMessage(this.prisma, conversationId, me.userId));
    return { id: message.id, createdAt: message.createdAt.toISOString() };
  }

  // ── Reports (COM-003-S04) ───────────────────────────────────────────────

  /** FR .20, BR .14: either participant reports the conversation. Anyone else gets 404 (BR .9). */
  async report(
    user: AuthUserContext | undefined,
    conversationId: string,
    input: ReportDirectInput,
    acceptLanguage?: string,
  ): Promise<DirectReport> {
    const me = this.requireDirectUser(user);
    await this.participantConversation(me.userId, conversationId);
    const reason = input.reason.trim();
    if (!reason) throw new BadRequestException(apiError('communication.reportReasonRequired'));
    const row = await this.prisma.directConversationReport.create({
      data: { conversationId, reportedById: me.userId, reason },
      include: REPORT_INCLUDE,
    });
    // §8: ids only, never the reason or the messages.
    console.log(`[Direct] conversation ${conversationId} reported by user ${me.userId} (report ${row.id})`);
    return this.toReport(row, await this.language(me, acceptLanguage));
  }

  /** FR .20: the organization's reports, open ones first, for its admins. */
  async reports(user: AuthUserContext | undefined, acceptLanguage?: string): Promise<DirectReport[]> {
    const admin = this.requireAdmin(user);
    const rows = await this.prisma.directConversationReport.findMany({
      where: { conversation: { organizationId: admin.organizationId } },
      orderBy: [{ resolvedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }],
      take: MAX_REPORTS,
      include: REPORT_INCLUDE,
    });
    const language = await this.language(user, acceptLanguage);
    return rows.map((r) => this.toReport(r, language));
  }

  /**
   * FR .20, BR .14: a reported conversation, read-only, for its organization's admins. Only while it
   * has an open report (404 otherwise, so BR .9 holds for every other conversation). Every opening is
   * logged; nothing is marked read for the participants.
   */
  async review(user: AuthUserContext | undefined, conversationId: string, acceptLanguage?: string): Promise<DirectReview> {
    const admin = this.requireAdmin(user);
    const conversation = await this.prisma.directConversation.findFirst({
      where: { id: conversationId, organizationId: admin.organizationId, reports: { some: { resolvedAt: null } } },
      include: PARTIES,
    });
    if (!conversation) throw new NotFoundException(apiError('communication.conversationNotFound'));
    await this.prisma.directConversationAccess.create({ data: { conversationId, adminUserId: admin.userId } });
    console.log(`[Direct] reported conversation ${conversationId} opened by admin ${admin.userId}`);

    const [messages, reports, accesses] = await Promise.all([
      this.prisma.directMessage.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'asc' },
        take: MAX_MESSAGES,
        include: { sender: PERSON, mentions: MENTION_SELECT },
      }),
      this.prisma.directConversationReport.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        include: REPORT_INCLUDE,
      }),
      this.prisma.directConversationAccess.findMany({
        where: { conversationId },
        orderBy: { accessedAt: 'desc' },
        take: MAX_ACCESSES,
        include: { adminUser: PERSON },
      }),
    ]);
    const mentioned = await this.mentions.forReader(user, messages);
    const language = await this.language(user, acceptLanguage);
    return {
      conversationId,
      staff: staffSide(conversation, language),
      parent: who(conversation.parentUser) as { id: string; name: string },
      student: studentOf(conversation.student),
      messages: messages.map((m) => ({
        id: m.id,
        body: m.body,
        sender: who(m.sender),
        createdAt: m.createdAt.toISOString(),
        mentions: mentioned.get(m.id) ?? [],
      })),
      reports: reports.map((r) => this.toReport(r, language)),
      accesses: accesses.map((a) => ({ admin: who(a.adminUser) as { id: string; name: string }, accessedAt: a.accessedAt.toISOString() })),
    };
  }

  /** FR .20: an admin resolves a report with a note. Once resolved it stays resolved (400). */
  async resolve(
    user: AuthUserContext | undefined,
    reportId: string,
    input: ResolveDirectReportInput,
    acceptLanguage?: string,
  ): Promise<DirectReport> {
    const admin = this.requireAdmin(user);
    const report = await this.prisma.directConversationReport.findFirst({
      where: { id: reportId, conversation: { organizationId: admin.organizationId } },
      select: { id: true, resolvedAt: true },
    });
    if (!report) throw new NotFoundException(apiError('communication.reportNotFound'));
    if (report.resolvedAt) throw new BadRequestException(apiError('communication.reportResolved'));
    const resolution = input.resolution.trim();
    if (!resolution) throw new BadRequestException(apiError('communication.resolutionRequired'));
    const row = await this.prisma.directConversationReport.update({
      where: { id: reportId },
      data: { resolvedAt: new Date(), resolvedById: admin.userId, resolution },
      include: REPORT_INCLUDE,
    });
    return this.toReport(row, await this.language(user, acceptLanguage));
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** BR-LOC-001.11: what the API writes here is in the language of the request. */
  private language(user: AuthUserContext | undefined, acceptLanguage: string | undefined): Promise<Language> {
    return requestLanguage({ headers: { 'accept-language': acceptLanguage }, user }, () => this.prisma);
  }

  /** BR .14: only the organization's admins review reported conversations. */
  private requireAdmin(user: AuthUserContext | undefined): { userId: string; organizationId: string } {
    const me = requireUser(user);
    if (!isAdminRole(roleOf(me)) || !me.organizationId) throw new ForbiddenException(apiError('communication.reportAdminsOnly'));
    return { userId: me.userId, organizationId: me.organizationId };
  }

  private toReport(r: ReportRow, language: Language): DirectReport {
    return {
      id: r.id,
      conversationId: r.conversationId,
      staff: staffSide(r.conversation, language),
      parent: who(r.conversation.parentUser) as { id: string; name: string },
      student: studentOf(r.conversation.student),
      reportedBy: who(r.reportedBy) as { id: string; name: string },
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      resolvedBy: who(r.resolvedBy),
      resolution: r.resolution,
    };
  }

  /** COM-004 BR .2: only parents write to teachers this way (students get BR .7's message). */
  private requireParent(user: AuthUserContext | undefined): AuthUserContext {
    const me = this.requireDirectUser(user);
    if (roleOf(me) !== 'PARENT') throw new ForbiddenException(apiError('communication.guardiansOnly'));
    return me;
  }

  /** COM-004 BR .1: an active child linked to the parent, in any organization; 404 otherwise. */
  private async parentChild(parentUserId: string, studentId: string) {
    const student = await this.prisma.student.findFirst({
      where: { AND: [{ id: studentId }, parentChildWhere(parentUserId)] },
      select: { id: true, organizationId: true, classGroupId: true, schoolId: true },
    });
    if (!student) throw new NotFoundException(apiError('auth.studentNotFound'));
    return student;
  }

  /**
   * COM-004 BR .11: a teacher–parent conversation about a child accepts messages only while the child
   * is active and linked to the parent, and the teacher still reaches the child. For a conversation the
   * parent started, that means BR .1 (the teacher teaches or counsels the child). For one the teacher
   * started, it can also be BR-COM-003.8 (the teacher's own reach). Conversations without a child, and
   * those with staff who aren't teachers (admins), are always open.
   */
  private async isOpen(c: {
    organizationId: string;
    kind: 'TEACHER' | 'SCHOOL_INBOX';
    staffUserId: string | null;
    schoolId: string | null;
    parentUserId: string;
    studentId: string | null;
    startedById?: string | null;
  }): Promise<boolean> {
    // COM-004 BR .11: the parent writes in a school's inbox while they have an active child there.
    if (c.kind === 'SCHOOL_INBOX') {
      if (!c.schoolId) return false;
      return (await this.prisma.student.count({ where: { AND: [{ schoolId: c.schoolId }, parentChildWhere(c.parentUserId)] } })) > 0;
    }
    if (!c.studentId || !c.staffUserId) return true;
    const teacher = await this.prisma.teacher.findFirst({
      where: { userId: c.staffUserId, organizationId: c.organizationId },
      select: { id: true },
    });
    if (!teacher) return true;
    const reach: Prisma.StudentWhereInput[] = [taughtByWhere(teacher.id)];
    if (c.startedById !== c.parentUserId) {
      reach.push(reachableStudentWhere({ userId: c.staffUserId, organizationId: c.organizationId, admin: false, teacherId: teacher.id }));
    }
    const count = await this.prisma.student.count({
      where: { AND: [{ id: c.studentId }, parentChildWhere(c.parentUserId), { OR: reach }] },
    });
    return count > 0;
  }

  /** BR .7: students never reach direct messages, whatever their role was granted. */
  private requireDirectUser(user: AuthUserContext | undefined) {
    const me = requireUser(user);
    if (roleOf(me) === 'STUDENT') throw new ForbiddenException(apiError('communication.noStudentsDirect'));
    return me;
  }

  /** BR .9: only the two participants; 404 for anyone else. */
  private async participantConversation(userId: string, id: string): Promise<ConversationRow> {
    const conversation = await this.prisma.directConversation.findFirst({
      where: { id, OR: [{ staffUserId: userId }, { parentUserId: userId }] },
      include: CONVERSATION_INCLUDE,
    });
    if (!conversation) throw new NotFoundException(apiError('communication.conversationNotFound'));
    return conversation;
  }

  private unreadIn(
    c: { id: string; staffUserId: string; staffLastReadAt: Date | null; parentLastReadAt: Date | null },
    userId: string,
  ): Promise<number> {
    const lastRead = c.staffUserId === userId ? c.staffLastReadAt : c.parentLastReadAt;
    return this.prisma.directMessage.count({
      where: { conversationId: c.id, senderId: { not: userId }, ...(lastRead ? { createdAt: { gt: lastRead } } : {}) },
    });
  }

  /**
   * The other participant, or null when the caller sees the school instead (COM-004 BR .14, COM-006 BR .2):
   * a parent's inbox conversation is never with a person, so no handler is read, named or pictured.
   */
  private counterpartOf(
    c: { kind: string; staffUserId: string | null; staffUser: ConversationRow['staffUser']; parentUser: ConversationRow['parentUser'] },
    userId: string,
  ) {
    if (c.staffUserId === userId) return c.parentUser;
    return c.kind === 'SCHOOL_INBOX' ? null : c.staffUser;
  }

  private person(u: { id: string; name: string | null; firstName: string; lastName: string }, book: FaceBook): CommPerson {
    const face = book.person(u.id);
    return { id: u.id, name: personName(u), imageUrl: face.imageUrl, color: face.color };
  }

  private studentOf(s: { id: string; firstName: string; fatherName: string }, book: FaceBook) {
    const face = book.student(s.id);
    return { id: s.id, name: `${s.firstName} ${s.fatherName}`.trim(), group: face.group, imageUrl: face.imageUrl, color: face.color };
  }

  private resolveFaces(me: AuthUserContext, request: Parameters<DirectAvatarsService['resolve']>[1]): Promise<FaceBook> {
    return this.faces ? this.faces.resolve(me, request) : Promise.resolve(EMPTY_FACES);
  }

  /**
   * COM-006 FR .7: who opened the conversation. A parent in an inbox conversation only learns whether it
   * was them or the school (BR .2). Rows from before `startedById` fall back to the first message's sender.
   */
  private async startedBy(
    c: { id: string; startedById: string | null },
    userId: string,
    side: 'STAFF' | 'PARENT',
  ): Promise<'ME' | 'COUNTERPART'> {
    let starter = c.startedById;
    if (!starter) {
      const first = await this.prisma.directMessage.findFirst({
        where: { conversationId: c.id },
        orderBy: { createdAt: 'asc' },
        select: { senderId: true },
      });
      // Before COM-004 only staff started conversations, so with no message either, staff did.
      if (!first) return side === 'STAFF' ? 'ME' : 'COUNTERPART';
      starter = first.senderId;
    }
    return starter === userId ? 'ME' : 'COUNTERPART';
  }

  /** COM-006 FR .7: the courses the calling teacher teaches the conversation's student; `[]` for anyone else. */
  private async studentCourses(
    me: AuthUserContext,
    c: { studentId: string | null; organizationId: string },
    side: 'STAFF' | 'PARENT',
  ): Promise<string[]> {
    if (side !== 'STAFF' || roleOf(me) !== 'TEACHER' || !c.studentId) return [];
    const courses = await this.prisma.course.findMany({
      where: {
        teacher: { userId: me.userId, organizationId: c.organizationId },
        enrollments: { some: { ...ACTIVE_ENROLLMENT, studentId: c.studentId } },
      },
      orderBy: { name: 'asc' },
      select: { name: true },
    });
    return courses.map((x) => x.name);
  }

  /**
   * COM-006 BR .5: the counterpart's label for each row, in at most two queries however many rows.
   * Staff see "Acudiente · {escuela}"; a parent sees the category of an inbox conversation, or what the
   * teacher is to the child.
   */
  private async labelsFor(userId: string, rows: ConversationRow[], language: Language): Promise<Map<string, string | null>> {
    const labels = new Map<string, string | null>();
    const pairs: Array<TeacherPair & { id: string }> = [];
    for (const c of rows) {
      if (c.staffUserId === userId) labels.set(c.id, guardianLabel(c.student?.school?.name, language));
      else if (c.kind === 'SCHOOL_INBOX') labels.set(c.id, c.category?.name ? clipLabel(c.category.name) : null);
      else if (c.staffUserId && c.student) {
        pairs.push({ id: c.id, teacherUserId: c.staffUserId, organizationId: c.organizationId, studentId: c.student.id, group: c.student.classGroup ?? null });
      } else labels.set(c.id, null);
    }
    const byPair = await teacherLabels(this.prisma, pairs, language);
    for (const p of pairs) labels.set(p.id, byPair.get(pairKey(p)) ?? null);
    return labels;
  }

  private summary(
    c: ConversationRow,
    userId: string,
    unread: number,
    book: FaceBook,
    counterpartLabel: string | null,
    language: Language,
  ): DirectConversationSummary {
    const counterpart = this.counterpartOf(c, userId);
    const last = c.messages[0];
    return {
      id: c.id,
      kind: c.kind,
      organizationId: c.organizationId,
      // COM-004 BR .14: a parent's inbox conversation is with the school, never with a person.
      counterpart: counterpart ? this.person(counterpart, book) : schoolStaffPerson(language),
      subject: c.subject,
      inboxStatus: inboxStatusFor(c),
      category: c.category?.name ?? null,
      school: c.school
        ? { id: c.school.id, name: c.school.name, logoUrl: book.school(c.school.id).logoUrl, primaryColor: book.school(c.school.id).primaryColor }
        : null,
      student: c.student ? this.studentOf(c.student, book) : null,
      lastMessageAt: (last?.createdAt ?? c.lastMessageAt).toISOString(),
      lastMessagePreview: last ? preview(last.body) : null,
      lastFromCounterpart: !!last && last.senderId !== userId,
      unread,
      counterpartLabel,
    };
  }
}

/**
 * COM-004 BR .9: a resolved inbox conversation goes back to OPEN, keeping its assignee, and the
 * history records who reopened it (a handler, or the parent by writing again). No-op when open.
 */
export async function reopenInbox(prisma: PrismaService, conversationId: string, actorId: string): Promise<boolean> {
  const updated = await prisma.directConversation.updateMany({
    where: { id: conversationId, kind: 'SCHOOL_INBOX', status: 'RESOLVED' },
    data: { status: 'OPEN', resolvedAt: null, resolvedById: null },
  });
  if (!updated.count) return false;
  await prisma.directInboxEvent.create({ data: { conversationId, type: 'REOPENED', actorId } });
  return true;
}
