import { ConflictException } from '@nestjs/common';

jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/language/language'),
  sendGradePublishedEmail: jest.fn(),
}));
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/courses.service', () => ({ CoursesService: class {} }));

import { Prisma } from '@generated/prisma';
import { ASSIGNMENT_TAKEN } from './grade-access.service';
import { GradesController } from './grades.controller';
import { GradesService } from './grades.service';

/** ACA-004-S07: what the grades API may and may not do with a column that comes from a quiz. */
describe('a quiz’s grade column through the grades API (BR-ACA-004.16) @FR-ACA-004.18', () => {
  const access = {
    gradeRef: jest.fn().mockResolvedValue({ id: 'G1', courseId: 'C1', periodId: 'P1', published: false, quizId: 'Q1' }),
    assertCanWriteCourse: jest.fn(),
    assertPeriodWritable: jest.fn(),
    assertCanChangePublished: jest.fn(),
    assertAssignmentLinkable: jest.fn(),
  };
  const grades = { update: jest.fn() };
  const controller = new GradesController(grades as never, {} as never, access as never);
  const request = { user: { userId: 'u' } } as never;

  it('refuses to link an assignment to it, and changes the rest as ever', async () => {
    await expect(controller.update(request, { id: 'G1', assignmentId: 'A1' })).rejects.toThrow(
      new ConflictException('Esta calificación viene de un quiz; no se puede vincular a una asignación'),
    );
    expect(grades.update).not.toHaveBeenCalled();
    await controller.update(request, { id: 'G1', title: 'Otro', assignmentId: null });
    expect(grades.update).toHaveBeenCalledTimes(1);
  });

  it('neither sets nor clears its quiz', async () => {
    const prisma = {
      student: { findMany: jest.fn().mockResolvedValue([]) },
      grade: {
        findUnique: jest.fn().mockResolvedValue({ published: false }),
        create: jest.fn().mockResolvedValue({ published: false }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const service = new GradesService(prisma as never);
    for (const quizId of ['Q2', null]) {
      await service.create({ title: 'a', courseId: 'C1', quizId } as never);
      await service.update('G1', { id: 'G1', quizId } as never);
    }
    for (const [{ data }] of [...prisma.grade.create.mock.calls, ...prisma.grade.update.mock.calls]) {
      expect(data).not.toHaveProperty('quizId');
    }
  });

  it.each([
    [['assignmentId'], ASSIGNMENT_TAKEN],
    [['quizId'], 'Unique'],
  ])('reads a collision on %j for what it is', async (fields, message) => {
    const collision = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { driverAdapterError: { cause: { constraint: { fields } } } },
    });
    const prisma = {
      grade: { findUnique: jest.fn().mockResolvedValue({ published: false }), update: jest.fn().mockRejectedValue(collision) },
    };
    await expect(new GradesService(prisma as never).update('G1', { id: 'G1' })).rejects.toThrow(message);
  });
});
