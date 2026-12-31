import { ConflictException } from '@nestjs/common';
import { ClassGroupsService } from '../class-groups/class-groups.service';
import { CoursesService } from '../courses/courses.service';
import { DegreesService } from '../degrees/degrees.service';
import { SchoolsService } from '../schools/schools.service';
import { StudyPlansService } from '../study-plans/study-plans.service';
import { SubjectsService } from '../subjects/subjects.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
// The `@/shared` barrel also exports Angular code.
jest.mock('@/shared', () => jest.requireActual('../../../../../libs/shared/src/lib/course-appearance'));

const BLOCKED = 'Tiene quizzes con respuestas de estudiantes; no se puede eliminar';

const request = { user: { organizationId: 'org-1' } };

/** Each service with what it needs to get as far as its delete. */
const SERVICES: {
  name: string;
  model: string;
  where: object;
  remove: (prisma: object) => Promise<unknown>;
}[] = [
  {
    name: 'a course',
    model: 'course',
    where: { quiz: { courseId: 'x' } },
    remove: (prisma) => new CoursesService(prisma as never, request as never).remove('x'),
  },
  {
    name: 'a class group',
    model: 'classGroup',
    where: { schedule: { classGroupId: 'x' } },
    remove: (prisma) => new ClassGroupsService(prisma as never).remove('x'),
  },
  {
    name: 'a study plan',
    model: 'studyPlan',
    where: { OR: [{ quiz: { course: { studyPlanId: 'x' } } }, { schedule: { classGroup: { studyPlanId: 'x' } } }] },
    remove: (prisma) => new StudyPlansService(prisma as never, request as never).remove('x'),
  },
  {
    name: 'a school',
    model: 'school',
    where: { OR: [{ quiz: { course: { schoolId: 'x' } } }, { schedule: { classGroup: { schoolId: 'x' } } }] },
    remove: (prisma) =>
      new SchoolsService(prisma as never, { get: () => undefined } as never, request as never).remove('x'),
  },
  {
    name: 'a subject',
    model: 'subject',
    where: { quiz: { course: { subjectId: 'x' } } },
    remove: (prisma) => new SubjectsService(prisma as never, request as never).remove('x'),
  },
  {
    name: 'a degree',
    model: 'degree',
    where: {
      OR: [
        { quiz: { course: { studyPlan: { degreeId: 'x' } } } },
        { schedule: { classGroup: { studyPlan: { degreeId: 'x' } } } },
      ],
    },
    remove: (prisma) => new DegreesService(prisma as never).remove('x'),
  },
];

describe.each(SERVICES)('deleting $name with quiz attempts @BR-ACA-004.6', ({ model, where, remove }) => {
  const setup = (attempt: { id: string } | null) => {
    const findFirst = jest.fn().mockResolvedValue(attempt);
    const del = jest.fn().mockResolvedValue({ id: 'x' });
    const prisma = {
      quizAttempt: { findFirst },
      [model]: { delete: del, findFirst: jest.fn().mockResolvedValue({ id: 'x' }) },
    };
    return { prisma, findFirst, del };
  };

  it('answers 409 and deletes nothing', async () => {
    const { prisma, findFirst, del } = setup({ id: 'a1' });

    const error = await remove(prisma).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).message).toBe(BLOCKED);
    expect(findFirst).toHaveBeenCalledWith({ where, select: { id: true } });
    expect(del).not.toHaveBeenCalled();
  });

  it('deletes it when there are none', async () => {
    const { prisma, del } = setup(null);

    await expect(remove(prisma)).resolves.toEqual({ id: 'x' });

    expect(del).toHaveBeenCalledWith({ where: { id: 'x' } });
  });
});
