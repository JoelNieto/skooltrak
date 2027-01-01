import { notificationContent } from '@/shared/notification-texts';
import { Prisma } from '@generated/prisma';
import { enrolledIn } from '../courses/course-roster';
import { notificationLink } from './parent-notifications';

/**
 * ACA-004-S08: what a student is told about a quiz, one notification per student and group, tied to the
 * group's schedule (`quizScheduleId`), so it goes when the schedule or the quiz does:
 *
 * - `QUIZ_SCHEDULED`: the quiz was scheduled for their group, or its times changed.
 * - `QUIZ_RESULTS`: the teacher published the group's results. Never the score.
 *
 * Every function runs inside the transaction that changes the quiz, which holds its row: two changes at
 * once can't leave two notifications or an old one.
 */
export const QUIZ_NOTIFICATION = { SCHEDULED: 'QUIZ_SCHEDULED', RESULTS: 'QUIZ_RESULTS' } as const;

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
 */
export async function notifyQuizScheduled(
  tx: Prisma.TransactionClient,
  quiz: NotifiedQuiz,
  schedules: NotifiedSchedule[],
  timeZone: string,
): Promise<void> {
  if (!schedules.length) return;
  await removeQuizNotifications(tx, QUIZ_NOTIFICATION.SCHEDULED, schedules.map((s) => s.id));
  const students = await tx.student.findMany({
    where: {
      organizationId: quiz.organizationId,
      classGroupId: { in: schedules.map((s) => s.classGroupId) },
      userId: { not: null },
      ...enrolledIn(quiz.courseId),
    },
    select: {
      userId: true,
      classGroupId: true,
      quizAttempts: { where: { quizId: quiz.id }, select: { scheduleId: true, submittedAt: true } },
    },
  });
  const data = students.flatMap(({ userId, classGroupId, quizAttempts }) => {
    const schedule = schedules.find((s) => s.classGroupId === classGroupId);
    if (!schedule || quizAttempts.some((a) => a.submittedAt || a.scheduleId !== schedule.id)) return [];
    return [
      {
        recipientId: userId as string,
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
      },
    ];
  });
  if (data.length) await tx.notification.createMany({ data });
}

/** To whoever handed the quiz in with this schedule, wherever they are now. */
export async function notifyQuizResults(
  tx: Prisma.TransactionClient,
  quiz: NotifiedQuiz,
  scheduleId: string,
): Promise<void> {
  const students = await tx.student.findMany({
    where: {
      organizationId: quiz.organizationId,
      userId: { not: null },
      quizAttempts: { some: { scheduleId, submittedAt: { not: null } } },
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
