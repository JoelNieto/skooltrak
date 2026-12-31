import { apiError } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import { ConflictException } from '@nestjs/common';

/** What can be deleted with quizzes or their schedules under it. */
export type QuizHolder = 'course' | 'classGroup' | 'studyPlan' | 'school' | 'subject' | 'degree';

/**
 * The attempts a delete would take with it, along the database's cascades: a course has quizzes, a class
 * group has schedules, a study plan has courses and groups, a subject has courses, a degree has study
 * plans, and a school has all of them.
 */
const ATTEMPTS_UNDER: Record<QuizHolder, (id: string) => Prisma.QuizAttemptWhereInput> = {
  course: (courseId) => ({ quiz: { courseId } }),
  classGroup: (classGroupId) => ({ schedule: { classGroupId } }),
  studyPlan: (studyPlanId) => ({
    OR: [{ quiz: { course: { studyPlanId } } }, { schedule: { classGroup: { studyPlanId } } }],
  }),
  school: (schoolId) => ({
    OR: [{ quiz: { course: { schoolId } } }, { schedule: { classGroup: { schoolId } } }],
  }),
  subject: (subjectId) => ({ quiz: { course: { subjectId } } }),
  degree: (degreeId) => ({
    OR: [{ quiz: { course: { studyPlan: { degreeId } } } }, { schedule: { classGroup: { studyPlan: { degreeId } } } }],
  }),
};

/** A student's answers are never deleted along with something else (BR-ACA-004.6): 409 before trying. */
export async function assertNoQuizAttempts(
  db: Pick<Prisma.TransactionClient, 'quizAttempt'>,
  holder: QuizHolder,
  id: string,
): Promise<void> {
  const attempt = await db.quizAttempt.findFirst({ where: ATTEMPTS_UNDER[holder](id), select: { id: true } });
  if (attempt) throw new ConflictException(apiError('work.quizAnswersBlockDelete'));
}
