import { notificationContent } from '@/shared/notification-texts';
import { Prisma } from '@generated/prisma';
import { enrolledIn } from '../courses/course-roster';
import { nextNumber, ownClosing, ownLimit } from '../quizzes/quiz-extensions';
import { notificationLink } from './parent-notifications';

/**
 * ACA-004-S08: what a student is told about a quiz, one notification per student and group, tied to the
 * group's schedule (`quizScheduleId`), so it goes when the schedule or the quiz does:
 *
 * - `QUIZ_SCHEDULED`: the quiz was scheduled for their group, or its times changed.
 * - `QUIZ_RESULTS`: the teacher published the group's results, or, later, the student's score came out.
 *   Never the score.
 * - `QUIZ_MORE_TIME` and `QUIZ_NEW_CHANCE`: the student was given their own times (FR .22), one of the two
 *   per student and quiz. Never the reason.
 *
 * Every function runs inside the transaction that changes the quiz, which holds its row: two changes at
 * once can't leave two notifications or an old one.
 */
export const QUIZ_NOTIFICATION = {
  SCHEDULED: 'QUIZ_SCHEDULED',
  RESULTS: 'QUIZ_RESULTS',
  MORE_TIME: 'QUIZ_MORE_TIME',
  NEW_CHANCE: 'QUIZ_NEW_CHANCE',
} as const;

type QuizNotificationType = (typeof QUIZ_NOTIFICATION)[keyof typeof QUIZ_NOTIFICATION];

interface NotifiedQuiz {
  id: string;
  title: string;
  organizationId: string;
  courseId: string;
  course: { name: string };
}

interface NotifiedSchedule {
  id: string;
  classGroupId: string;
  opensAt: Date;
  closesAt: Date;
}

const linkTo = (quiz: NotifiedQuiz) => notificationLink(`/quizzes/${quiz.id}/take`, quiz.organizationId);

/** Of one type, those of these schedules. */
export async function removeQuizNotifications(
  tx: Prisma.TransactionClient,
  type: QuizNotificationType,
  scheduleIds: string[],
): Promise<void> {
  await tx.notification.deleteMany({ where: { type, quizScheduleId: { in: scheduleIds } } });
}

/**
 * For schedules that are new or have other times: replaced, so they count as unread again. Who handed the
 * quiz in isn't told, nor who is answering it with another group's times.
 *
 * Who has their own times (FR .22) is told through them instead, so that what they read stays true: nothing
 * while they close later than the group; otherwise their own notification again, with the new closing.
 */
export async function notifyQuizScheduled(
  tx: Prisma.TransactionClient,
  quiz: NotifiedQuiz & { timeLimitMinutes: number | null; schedules: { id: string }[] },
  schedules: NotifiedSchedule[],
  { now, timeZone }: { now: Date; timeZone: string },
): Promise<void> {
  if (!schedules.length) return;
  const scheduleIds = schedules.map((s) => s.id);
  await removeQuizNotifications(tx, QUIZ_NOTIFICATION.SCHEDULED, scheduleIds);
  const students = await tx.student.findMany({
    where: {
      organizationId: quiz.organizationId,
      userId: { not: null },
      ...enrolledIn(quiz.courseId),
      OR: [
        { classGroupId: { in: schedules.map((s) => s.classGroupId) } },
        { quizExtensions: { some: { scheduleId: { in: scheduleIds } } } },
      ],
    },
    select: {
      userId: true,
      classGroupId: true,
      quizAttempts: { where: { quizId: quiz.id }, select: { number: true, scheduleId: true, submittedAt: true } },
      quizExtensions: {
        where: { quizId: quiz.id },
        select: {
          number: true,
          scheduleId: true,
          closesAt: true,
          extraMinutes: true,
          schedule: { select: { closesAt: true } },
        },
      },
    },
  });
  const data: Prisma.NotificationCreateManyInput[] = [];
  for (const { userId, classGroupId, quizAttempts, quizExtensions } of students) {
    const recipientId = userId as string;
    const latest = [...quizAttempts].sort((a, b) => b.number - a.number)[0];
    const number = nextNumber(latest);
    const answering = !!latest && !latest.submittedAt;
    const own = quizExtensions.find((x) => x.number === number);
    // As their times are worked out: an attempt takes its schedule's, and one not started follows them.
    if (own && (answering ? own.scheduleId === latest.scheduleId : ownClosing(own.schedule.closesAt, own) > now)) {
      const schedule = schedules.find((s) => s.id === own.scheduleId);
      if (!schedule || ownClosing(schedule.closesAt, own) > schedule.closesAt) continue;
      const told = await tx.notification.findFirst({
        where: extensionNotifications(
          quiz.schedules.map((s) => s.id),
          recipientId,
        ),
        select: { type: true },
      });
      const type = told?.type ?? (number > 1 && !answering ? 'QUIZ_NEW_CHANCE' : 'QUIZ_MORE_TIME');
      await notifyQuizExtension(tx, quiz, {
        type: type as 'QUIZ_MORE_TIME' | 'QUIZ_NEW_CHANCE',
        scheduleId: schedule.id,
        scheduleIds: quiz.schedules.map((s) => s.id),
        recipientId,
        closesAt: schedule.closesAt,
        minutes: ownLimit(quiz.timeLimitMinutes, own),
        timeZone,
      });
      continue;
    }
    const schedule = schedules.find((s) => s.classGroupId === classGroupId);
    if (!schedule || quizAttempts.some((a) => a.submittedAt || a.scheduleId !== schedule.id)) continue;
    data.push({
      recipientId,
      ...notificationContent(QUIZ_NOTIFICATION.SCHEDULED, {
        title: quiz.title,
        course: quiz.course.name,
        opensAt: schedule.opensAt.toISOString(),
        closesAt: schedule.closesAt.toISOString(),
        timeZone,
      }),
      quizScheduleId: schedule.id,
      organizationId: quiz.organizationId,
      link: linkTo(quiz),
    });
  }
  if (data.length) await tx.notification.createMany({ data });
}

/** What a student was told about their own times, whatever the group it was given in. */
const extensionNotifications = (scheduleIds: string[], recipientId: string) =>
  ({
    type: { in: [QUIZ_NOTIFICATION.MORE_TIME, QUIZ_NOTIFICATION.NEW_CHANCE] },
    quizScheduleId: { in: scheduleIds },
    recipientId,
  }) satisfies Prisma.NotificationWhereInput;

/** To whoever handed the quiz in with this schedule, wherever they are now; only the attempt that counts. */
export async function notifyQuizResults(
  tx: Prisma.TransactionClient,
  quiz: NotifiedQuiz,
  scheduleId: string,
): Promise<void> {
  const students = await tx.student.findMany({
    where: {
      organizationId: quiz.organizationId,
      userId: { not: null },
      quizAttempts: { some: { scheduleId, submittedAt: { not: null }, supersededAt: null } },
    },
    select: { userId: true },
  });
  if (!students.length) return;
  const content = notificationContent(QUIZ_NOTIFICATION.RESULTS, { title: quiz.title, course: quiz.course.name });
  await tx.notification.createMany({
    data: students.map(({ userId }) => ({
      recipientId: userId as string,
      ...content,
      quizScheduleId: scheduleId,
      organizationId: quiz.organizationId,
      link: linkTo(quiz),
    })),
  });
}

/**
 * The results of one attempt that counts, in a group already published, once it has its score: a student
 * with more time doesn't hold the group's publishing back. Anything else tells nothing.
 */
export async function notifyQuizResult(tx: Prisma.TransactionClient, attemptId: string): Promise<void> {
  const attempt = await tx.quizAttempt.findFirst({
    where: {
      id: attemptId,
      supersededAt: null,
      score: { not: null },
      schedule: { resultsPublishedAt: { not: null } },
    },
    select: {
      scheduleId: true,
      student: { select: { userId: true } },
      quiz: {
        select: { id: true, title: true, organizationId: true, courseId: true, course: { select: { name: true } } },
      },
    },
  });
  const recipientId = attempt?.student.userId;
  if (!attempt || !recipientId) return;
  const { quiz, scheduleId } = attempt;
  await tx.notification.deleteMany({
    where: { type: QUIZ_NOTIFICATION.RESULTS, quizScheduleId: scheduleId, recipientId },
  });
  await tx.notification.create({
    data: {
      recipientId,
      ...notificationContent(QUIZ_NOTIFICATION.RESULTS, { title: quiz.title, course: quiz.course.name }),
      quizScheduleId: scheduleId,
      organizationId: quiz.organizationId,
      link: linkTo(quiz),
    },
  });
}

export async function removeExtensionNotifications(
  tx: Prisma.TransactionClient,
  scheduleIds: string[],
  recipientId: string,
): Promise<void> {
  await tx.notification.deleteMany({ where: extensionNotifications(scheduleIds, recipientId) });
}

/** In place of what they were told before. */
export async function notifyQuizExtension(
  tx: Prisma.TransactionClient,
  quiz: NotifiedQuiz,
  {
    type,
    scheduleId,
    scheduleIds,
    recipientId,
    ...times
  }: {
    type: 'QUIZ_MORE_TIME' | 'QUIZ_NEW_CHANCE';
    scheduleId: string;
    /** All the quiz's. */
    scheduleIds: string[];
    recipientId: string;
    closesAt: Date;
    minutes: number | null;
    timeZone: string;
  },
): Promise<void> {
  await removeExtensionNotifications(tx, scheduleIds, recipientId);
  await tx.notification.create({
    data: {
      recipientId,
      ...notificationContent(type, {
        title: quiz.title,
        course: quiz.course.name,
        closesAt: times.closesAt.toISOString(),
        minutes: times.minutes,
        timeZone: times.timeZone,
      }),
      quizScheduleId: scheduleId,
      organizationId: quiz.organizationId,
      link: linkTo(quiz),
    },
  });
}
