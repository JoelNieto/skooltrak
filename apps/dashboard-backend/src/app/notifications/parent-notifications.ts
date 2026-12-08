import { gradeText, ORG_PARAM, personName, plainText } from '@/shared';
import { PrismaService } from '../prisma.service';
import { audienceMembers, channelStudentWhere } from '../communication/channel-audience';

/**
 * MOB-003-S05 (FR-MOB-003.10, BR-MOB-003.10): the in-app notifications a guardian gets, one per
 * event, each with its school, the child it is about (when there is one) and where opening it leads
 * (a web path with `?org=`, MOB-004 FR .2; the app maps it to its own screen):
 *
 * - `DIRECT_MESSAGE`: a teacher or the school's office wrote in their conversation. One unread
 *   notification per conversation: later messages update it rather than piling up.
 * - `CHANNEL_CONFIRMATION`: a post that asks to confirm reading, in a channel whose audience
 *   includes them (COM-003 FR .8).
 * - `ATTENDANCE_RECORDED`: the child was marked absent or late in a class; once per record and
 *   status, so saving the same list again sends nothing new.
 * - `GRADE_PUBLISHED`: a published grade has the child's score; once per (grade, child).
 * - `PHOTO_PROPOSAL_REVIEWED`: the school approved or rejected the photo they proposed (PPL-001 FR .11); once per proposal.
 * - `CHANGE_REQUEST_REVIEWED`: the school applied or rejected their change request (PPL-002 FR .13); once per request.
 *
 * Nobody is notified of what they did themselves. Every function is safe to call after the write
 * committed; `notifyInBackground` keeps the caller from waiting or failing.
 */
export const PARENT_NOTIFICATION = {
  DIRECT_MESSAGE: 'DIRECT_MESSAGE',
  CHANNEL_CONFIRMATION: 'CHANNEL_CONFIRMATION',
  ATTENDANCE_RECORDED: 'ATTENDANCE_RECORDED',
  GRADE_PUBLISHED: 'GRADE_PUBLISHED',
  PHOTO_PROPOSAL_REVIEWED: 'PHOTO_PROPOSAL_REVIEWED',
  CHANGE_REQUEST_REVIEWED: 'CHANGE_REQUEST_REVIEWED',
} as const;

type Db = Pick<
  PrismaService,
  'notification' | 'directConversation' | 'user' | 'channelPost' | 'student' | 'attendanceRecord' | 'grade' | 'parent' | 'studentPhotoProposal' | 'studentChangeRequest'
>;

const SNIPPET = 140;

/** A web path with the organization the destination belongs to (`?org=`). */
export function notificationLink(path: string, organizationId: string, query: Record<string, string> = {}): string {
  const params = new URLSearchParams({ ...query, [ORG_PARAM]: organizationId });
  return `${path}?${params.toString()}`;
}

function snippet(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > SNIPPET ? `${flat.slice(0, SNIPPET - 1).trimEnd()}…` : flat;
}

const childName = (s: { firstName: string; fatherName: string }) => `${s.firstName} ${s.fatherName}`.trim();

/** Runs a notification job without making the caller wait or fail; errors are logged with ids only. */
export function notifyInBackground(label: string, job: () => Promise<unknown>): void {
  job().catch((error: Error) => console.error(`[ParentNotifications] ${label} failed: ${error.message}`));
}

/** The relatedIds of `keys` that already have a notification (the once-only rules). */
async function alreadySent(db: Db, type: string, keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const rows = await db.notification.findMany({
    where: { type, relatedId: { in: keys } },
    select: { relatedId: true, recipientId: true },
  });
  return new Set(rows.map((r) => `${r.recipientId}|${r.relatedId}`));
}

/** The guardians with an account of each student, by student id. */
function guardians(student: { parents: { userId: string | null }[] }): string[] {
  return [...new Set(student.parents.map((p) => p.userId).filter((id): id is string => !!id))];
}

// ── Direct messages ────────────────────────────────────────────────────────

export async function notifyDirectMessage(db: Db, conversationId: string, senderId: string): Promise<number> {
  const conversation = await db.directConversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      kind: true,
      organizationId: true,
      parentUserId: true,
      studentId: true,
      student: { select: { firstName: true, fatherName: true } },
      messages: { where: { senderId }, orderBy: { createdAt: 'desc' }, take: 1, select: { body: true } },
    },
  });
  if (!conversation || conversation.parentUserId === senderId) return 0;
  const [sender, last] = await Promise.all([
    db.user.findUnique({ where: { id: senderId }, select: { name: true, firstName: true, lastName: true } }),
    db.notification.findFirst({
      where: {
        recipientId: conversation.parentUserId,
        type: PARENT_NOTIFICATION.DIRECT_MESSAGE,
        relatedId: conversation.id,
        read: false,
      },
      select: { id: true },
    }),
  ]);
  // COM-004 BR .14: in a school inbox conversation the guardian never learns who answered.
  const from = conversation.kind === 'SCHOOL_INBOX' || !sender ? 'la escuela' : personName(sender);
  const about = conversation.student ? `Sobre ${childName(conversation.student)}: ` : '';
  const content = {
    title: `Mensaje de ${from}`,
    message: `${about}${snippet(plainText(conversation.messages[0]?.body ?? ''))}`,
    createdAt: new Date(),
  };
  if (last) {
    await db.notification.update({ where: { id: last.id }, data: content });
  } else {
    await db.notification.create({
      data: {
        ...content,
        recipientId: conversation.parentUserId,
        type: PARENT_NOTIFICATION.DIRECT_MESSAGE,
        relatedId: conversation.id,
        organizationId: conversation.organizationId,
        studentId: conversation.studentId,
        link: notificationLink(`/communication/direct/${conversation.id}`, conversation.organizationId),
      },
    });
  }
  return 1;
}

// ── Posts that ask to confirm reading ─────────────────────────────────────

export async function notifyConfirmationPost(db: Db, postId: string): Promise<number> {
  const post = await db.channelPost.findUnique({
    where: { id: postId },
    select: {
      id: true,
      body: true,
      authorId: true,
      requiresConfirmation: true,
      deletedAt: true,
      channel: {
        select: {
          id: true,
          name: true,
          organizationId: true,
          scope: true,
          schoolId: true,
          studyPlanId: true,
          classGroupId: true,
          courseId: true,
          assignmentId: true,
          audienceStudents: true,
          audienceParents: true,
          assignment: { select: { dates: { select: { classGroupId: true } } } },
        },
      },
    },
  });
  if (!post?.requiresConfirmation || post.deletedAt || !post.channel.audienceParents) return 0;
  const { channel } = post;
  const members = await audienceMembers(db as PrismaService, channel);
  const parents = [...members.values()].filter((m) => m.kind === 'PARENT' && m.userId !== post.authorId);
  if (!parents.length) return 0;
  const sent = await alreadySent(db, PARENT_NOTIFICATION.CHANNEL_CONFIRMATION, [post.id]);
  const due = parents.filter((m) => !sent.has(`${m.userId}|${post.id}`));
  if (!due.length) return 0;

  // The child it is about when exactly one of theirs is in the audience.
  const children = await db.student.findMany({
    where: { ...channelStudentWhere(channel), parents: { some: { userId: { in: due.map((m) => m.userId) } } } },
    select: { id: true, parents: { select: { userId: true } } },
  });
  const childrenOf = new Map<string, string[]>();
  for (const c of children) {
    for (const userId of guardians(c)) childrenOf.set(userId, [...(childrenOf.get(userId) ?? []), c.id]);
  }

  await db.notification.createMany({
    data: due.map((m) => {
      const mine = childrenOf.get(m.userId) ?? [];
      return {
        recipientId: m.userId,
        type: PARENT_NOTIFICATION.CHANNEL_CONFIRMATION,
        title: `Confirma la lectura en «${channel.name}»`,
        message: snippet(plainText(post.body)),
        relatedId: post.id,
        organizationId: channel.organizationId,
        studentId: mine.length === 1 ? mine[0] : null,
        link: notificationLink(`/communication/channels/${channel.id}`, channel.organizationId),
      };
    }),
  });
  return due.length;
}

// ── Absences and late arrivals ────────────────────────────────────────────

const ATTENDANCE_TEXT: Record<string, { title: string; status: string }> = {
  ABSENT: { title: 'Ausencia registrada', status: 'ausente' },
  LATE: { title: 'Tardanza registrada', status: 'llegó tarde' },
};

export const attendanceKey = (recordId: string, status: string) => `${recordId}:${status}`;

export async function notifyAttendance(db: Db, recordIds: string[], actorUserId?: string | null): Promise<number> {
  if (!recordIds.length) return 0;
  const records = await db.attendanceRecord.findMany({
    where: { id: { in: recordIds }, status: { in: ['ABSENT', 'LATE'] } },
    select: {
      id: true,
      status: true,
      studentId: true,
      student: { select: { firstName: true, fatherName: true, parents: { select: { userId: true } } } },
      attendanceSession: { select: { date: true, organizationId: true, courseId: true, course: { select: { subject: { select: { name: true } } } } } },
    },
  });
  const keys = records.map((r) => attendanceKey(r.id, r.status));
  const sent = await alreadySent(db, PARENT_NOTIFICATION.ATTENDANCE_RECORDED, keys);
  const data = records.flatMap((r) => {
    const text = ATTENDANCE_TEXT[r.status];
    const key = attendanceKey(r.id, r.status);
    const day = r.attendanceSession.date.toLocaleDateString('es', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    return guardians(r.student)
      .filter((userId) => userId !== actorUserId && !sent.has(`${userId}|${key}`))
      .map((recipientId) => ({
        recipientId,
        type: PARENT_NOTIFICATION.ATTENDANCE_RECORDED,
        title: text.title,
        message: `${childName(r.student)} ${text.status} en ${r.attendanceSession.course.subject.name} el ${day}.`,
        relatedId: key,
        organizationId: r.attendanceSession.organizationId,
        studentId: r.studentId,
        link: notificationLink('/parent/progress', r.attendanceSession.organizationId, {
          student: r.studentId,
          course: r.attendanceSession.courseId,
          tab: 'attendance',
        }),
      }));
  });
  if (data.length) await db.notification.createMany({ data });
  return data.length;
}

// ── Published grades ──────────────────────────────────────────────────────

export const gradeKey = (gradeId: string, studentId: string) => `${gradeId}:${studentId}`;

type Decimalish = { toNumber(): number } | number;
const num = (v: Decimalish) => (typeof v === 'number' ? v : v.toNumber());

export async function notifyGradePublished(
  db: Db,
  gradeId: string,
  opts: { studentIds?: string[]; actorUserId?: string | null } = {},
): Promise<number> {
  const grade = await db.grade.findUnique({
    where: { id: gradeId },
    select: {
      id: true,
      title: true,
      published: true,
      course: { select: { id: true, organizationId: true, subject: { select: { name: true } } } },
      studentGrades: {
        where: {
          excused: false,
          score: { not: null },
          ...(opts.studentIds ? { studentId: { in: opts.studentIds } } : {}),
        },
        select: {
          studentId: true,
          score: true,
          student: { select: { firstName: true, fatherName: true, parents: { select: { userId: true } } } },
        },
      },
    },
  });
  if (!grade?.published || !grade.studentGrades.length) return 0;
  const keys = grade.studentGrades.map((sg) => gradeKey(grade.id, sg.studentId));
  const sent = await alreadySent(db, PARENT_NOTIFICATION.GRADE_PUBLISHED, keys);
  const data = grade.studentGrades.flatMap((sg) => {
    const key = gradeKey(grade.id, sg.studentId);
    return guardians(sg.student)
      .filter((userId) => userId !== opts.actorUserId && !sent.has(`${userId}|${key}`))
      .map((recipientId) => ({
        recipientId,
        type: PARENT_NOTIFICATION.GRADE_PUBLISHED,
        title: 'Nueva calificación',
        message: `${childName(sg.student)} obtuvo ${gradeText(num(sg.score as Decimalish))} en «${grade.title}» de ${grade.course.subject.name}.`,
        relatedId: key,
        organizationId: grade.course.organizationId,
        studentId: sg.studentId,
        link: notificationLink('/parent/progress', grade.course.organizationId, {
          student: sg.studentId,
          course: grade.course.id,
          tab: 'grades',
        }),
      }));
  });
  if (data.length) await db.notification.createMany({ data });
  return data.length;
}

// ── Photo proposals ───────────────────────────────────────────────────────

/** Tells the proposing guardian the result of a reviewed photo proposal (PPL-001 FR .11); nothing if it is still pending. */
export async function notifyPhotoProposalReviewed(db: Db, proposalId: string, actorUserId?: string | null): Promise<number> {
  const proposal = await db.studentPhotoProposal.findUnique({
    where: { id: proposalId },
    select: {
      id: true,
      status: true,
      rejectionReason: true,
      organizationId: true,
      studentId: true,
      student: { select: { firstName: true, fatherName: true } },
      parent: { select: { userId: true } },
    },
  });
  const recipientId = proposal?.parent.userId;
  if (!proposal || !recipientId || proposal.status === 'PENDING' || recipientId === actorUserId) return 0;
  if ((await alreadySent(db, PARENT_NOTIFICATION.PHOTO_PROPOSAL_REVIEWED, [proposal.id])).size) return 0;
  const name = childName(proposal.student);
  const approved = proposal.status === 'APPROVED';
  const reason = proposal.rejectionReason?.trim();
  await db.notification.create({
    data: {
      recipientId,
      type: PARENT_NOTIFICATION.PHOTO_PROPOSAL_REVIEWED,
      title: approved ? 'Foto aprobada' : 'Foto no aprobada',
      message: approved
        ? `Aprobamos la foto de ${name}.`
        : `No pudimos usar la foto de ${name}.${reason ? ` Motivo: ${snippet(reason)}` : ''}`,
      relatedId: proposal.id,
      organizationId: proposal.organizationId,
      studentId: proposal.studentId,
      link: notificationLink(`/students/${proposal.studentId}`, proposal.organizationId),
    },
  });
  return 1;
}

// ── Change requests ───────────────────────────────────────────────────────

/** Tells the guardian the result of their change request (PPL-002 FR .13); nothing while it is open or replaced. */
export async function notifyChangeRequestReviewed(db: Db, requestId: string, actorUserId?: string | null): Promise<number> {
  const request = await db.studentChangeRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      status: true,
      reason: true,
      organizationId: true,
      studentId: true,
      student: { select: { firstName: true, fatherName: true } },
      parent: { select: { userId: true } },
    },
  });
  const recipientId = request?.parent.userId;
  if (!request || !recipientId || (request.status !== 'APPLIED' && request.status !== 'REJECTED') || recipientId === actorUserId) return 0;
  if ((await alreadySent(db, PARENT_NOTIFICATION.CHANGE_REQUEST_REVIEWED, [request.id])).size) return 0;
  const name = childName(request.student);
  const applied = request.status === 'APPLIED';
  const reason = request.reason?.trim();
  await db.notification.create({
    data: {
      recipientId,
      type: PARENT_NOTIFICATION.CHANGE_REQUEST_REVIEWED,
      title: applied ? 'Solicitud de cambio aplicada' : 'Solicitud de cambio rechazada',
      message: applied
        ? `Aplicamos tu solicitud de cambio para ${name}.`
        : `Rechazamos tu solicitud de cambio para ${name}${reason ? `: ${snippet(reason)}` : '.'}`,
      relatedId: request.id,
      organizationId: request.organizationId,
      studentId: request.studentId,
      link: notificationLink(`/students/${request.studentId}`, request.organizationId),
    },
  });
  return 1;
}
