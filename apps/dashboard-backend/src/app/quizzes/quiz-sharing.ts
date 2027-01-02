import type { AuthUserContext } from '@/auth';
import { Prisma } from '@generated/prisma';
import { staffCourseScope } from '../org-scope';
import { PrismaService } from '../prisma.service';

/**
 * The shared quizzes the caller may read (BR .21): those of the schools where they teach a course now, or,
 * for an administrator, all of their organization's. `teacherId` names the caller's teacher record, and is
 * empty for an administrator.
 */
export async function sharedQuizScope(prisma: PrismaService, user: AuthUserContext | undefined) {
  const { organizationId, teacherId } = await staffCourseScope(prisma, user);
  const where: Prisma.QuizWhereInput = {
    organizationId,
    sharedAt: { not: null },
    ...(teacherId && { course: { school: { courses: { some: { teacherId } } } } }),
  };
  return { where, teacherId };
}
