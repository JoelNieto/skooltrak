jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/language/language'),
  sendGradePublishedEmail: jest.fn(),
}));
jest.mock('@/shared', () => ({
  TransformDateToNoon: () => () => undefined,
  buildAppLink: (path: string, o?: { organizationId?: string }) => `https://app.test${path}${o?.organizationId ? `?org=${o.organizationId}` : ''}`,
}));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { sendGradePublishedEmail } from '@/auth';
import { apiError } from '@/auth/errors';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { GradesService } from './grades.service';

describe('GradesService', () => {
  function build(published: boolean) {
    const prisma = {
      grade: {
        findUnique: jest.fn().mockResolvedValue({ published }),
        update: jest.fn().mockResolvedValue({ id: 'GR1' }),
      },
    };
    const service = new GradesService(prisma as never);
    const notify = jest.spyOn(service, 'notifyPublished').mockResolvedValue(undefined as never);
    return { service, prisma, notify };
  }

  it('notifies families and stamps the publisher when a draft grade is published (BR-ASM-001.9)', async () => {
    const { service, prisma, notify } = build(false);
    await service.update('GR1', { id: 'GR1', published: true }, 'u-teacher');
    expect(notify).toHaveBeenCalledWith('GR1');
    const { data } = prisma.grade.update.mock.calls[0][0];
    expect(data).toMatchObject({ published: true, publishedById: 'u-teacher' });
    expect(data.publishedAt).toBeInstanceOf(Date);
  });

  it('does not notify or restamp when an already published grade is updated', async () => {
    const { service, prisma, notify } = build(true);
    await service.update('GR1', { id: 'GR1', title: 'Quiz 2', published: true }, 'u-teacher');
    expect(notify).not.toHaveBeenCalled();
    expect(prisma.grade.update.mock.calls[0][0].data).not.toHaveProperty('publishedAt');
  });

  it('clears the stamp and notifies no one when unpublished', async () => {
    const { service, prisma, notify } = build(true);
    await service.update('GR1', { id: 'GR1', published: false }, 'u-admin');
    expect(notify).not.toHaveBeenCalled();
    expect(prisma.grade.update.mock.calls[0][0].data).toMatchObject({ publishedAt: null, publishedById: null });
  });

  describe('create (ASM-001-S06)', () => {
    function buildCreate(error?: unknown) {
      const prisma = {
        student: { findMany: jest.fn().mockResolvedValue([{ id: 'S1' }]) },
        grade: {
          create: jest.fn(async ({ data }) => {
            if (error) throw error;
            return { id: 'GR1', published: !!data.published, ...data };
          }),
        },
      };
      const service = new GradesService(prisma as never);
      const notify = jest.spyOn(service, 'notifyPublished').mockResolvedValue(undefined as never);
      return { service, prisma, notify };
    }
    const input = { title: 'Tarea', courseId: 'C1', bucketId: 'B1', periodId: 'P1', date: new Date('2026-11-01') };

    it("takes the linked assignment's title and date @BR-ASM-001.11", async () => {
      const { service, prisma } = buildCreate();
      const date = new Date('2026-11-20');
      await service.create({ ...input, assignmentId: 'A1' }, 'u-teacher', { title: 'Proyecto', date });
      expect(prisma.grade.create.mock.calls[0][0].data).toMatchObject({ assignmentId: 'A1', title: 'Proyecto', date });
    });

    it('stamps and notifies a column created already published @BR-ASM-001.9', async () => {
      const { service, prisma, notify } = buildCreate();
      await service.create({ ...input, published: true }, 'u-teacher');
      expect(prisma.grade.create.mock.calls[0][0].data).toMatchObject({ publishedById: 'u-teacher' });
      expect(notify).toHaveBeenCalledWith('GR1');
    });

    it('does not notify for a draft', async () => {
      const { service, notify } = buildCreate();
      await service.create(input, 'u-teacher');
      expect(notify).not.toHaveBeenCalled();
    });

    it('turns a concurrent second link into 409', async () => {
      const { Prisma } = jest.requireActual('@generated/prisma');
      const race = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'x' });
      const { service } = buildCreate(race);
      await expect(service.create({ ...input, assignmentId: 'A1' }, 'u-teacher', { title: 'P', date: new Date() })).rejects.toThrow(
        'Esta asignación ya tiene una calificación',
      );
    });
  });

  describe('notifyPublished logs', () => {
    it('names the student and the parent by id, never their email, when an email fails', async () => {
      const failure = Object.assign(new Error('Recipient ana@school.test rejected'), { code: 'EENVELOPE' });
      jest.mocked(sendGradePublishedEmail).mockReset().mockRejectedValue(failure);
      const prisma = {
        grade: {
          findUnique: jest.fn().mockResolvedValue({
            title: 'Quiz 1',
            course: { name: 'Matemática', organizationId: 'org-1', organization: { name: 'Colegio San Andrés', defaultLanguage: 'es' } },
            studentGrades: [
              {
                student: {
                  id: 'S1',
                  firstName: 'Ana',
                  fatherName: 'Pérez',
                  user: { email: 'ana@school.test', language: null },
                  parents: [{ id: 'P1', email: 'madre@family.test' }],
                },
              },
            ],
          }),
        },
      };
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        await new GradesService(prisma as never).notifyPublished('GR1');
        expect(error).toHaveBeenCalledWith('[GradesService] Failed to send grade published email to student S1: EENVELOPE');
        expect(error).toHaveBeenCalledWith('[GradesService] Failed to send grade published email to parent P1: EENVELOPE');
        const logged = error.mock.calls.map((call) => JSON.stringify(call)).join('\n');
        expect(logged).not.toContain('ana@school.test');
        expect(logged).not.toContain('madre@family.test');
      } finally {
        error.mockRestore();
      }
    });
  });

  describe('notifyPublished links', () => {
    it('sends the student to their grade report and each guardian to the progress page, with the school name', async () => {
      jest.mocked(sendGradePublishedEmail).mockReset().mockResolvedValue(undefined as never);
      const prisma = {
        grade: {
          findUnique: jest.fn().mockResolvedValue({
            title: 'Quiz 1',
            course: { name: 'Matemática', organizationId: 'org-1', organization: { name: 'Colegio San Andrés', defaultLanguage: 'es' } },
            studentGrades: [
              {
                student: {
                  id: 'S1',
                  firstName: 'Ana',
                  fatherName: 'Pérez',
                  user: { email: 'ana@school.test', language: null },
                  parents: [{ id: 'P1', email: 'madre@family.test' }],
                },
              },
            ],
          }),
        },
      };
      await new GradesService(prisma as never).notifyPublished('GR1');
      expect(sendGradePublishedEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'ana@school.test', link: 'https://app.test/students/S1/grade-report?org=org-1', schoolName: 'Colegio San Andrés' }),
      );
      expect(sendGradePublishedEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'madre@family.test', link: 'https://app.test/parent/progress?org=org-1', schoolName: 'Colegio San Andrés' }),
      );
    });
  });

  describe('notifyPublished languages (LOC-001-S08) @FR-LOC-001.11 @BR-LOC-001.4', () => {
    async function publish(defaultLanguage: string) {
      jest.mocked(sendGradePublishedEmail).mockReset().mockResolvedValue(undefined as never);
      const parent = (id: string, language?: string | null) => ({
        id,
        email: `${id}@family.test`,
        user: language === undefined ? null : { language },
      });
      const prisma = {
        grade: {
          findUnique: jest.fn().mockResolvedValue({
            title: 'Quiz 1',
            course: { name: 'Matemática', organizationId: 'org-1', organization: { name: 'Colegio', defaultLanguage } },
            studentGrades: [
              {
                student: {
                  id: 'S1',
                  firstName: 'Ana',
                  user: { email: 'ana@school.test', language: 'es' },
                  parents: [parent('mum', 'en'), parent('dad', 'es'), parent('gran'), parent('aunt', null)],
                },
              },
              { student: { id: 'S2', firstName: 'Beto', user: null, parents: [parent('other', 'en')] } },
            ],
          }),
        },
      };
      await new GradesService(prisma as never).notifyPublished('GR1');
      const languages = Object.fromEntries(
        jest.mocked(sendGradePublishedEmail).mock.calls.map(([email]) => [email.to, email.language]),
      );
      return { languages, prisma };
    }

    it('writes to each in their own language, and to who has no account or no choice in the organization’s', async () => {
      const { languages } = await publish('en');
      expect(languages).toEqual({
        'ana@school.test': 'es',
        'mum@family.test': 'en',
        'dad@family.test': 'es',
        'gran@family.test': 'en',
        'aunt@family.test': 'en',
        'other@family.test': 'en',
      });
      expect((await publish('es')).languages).toMatchObject({ 'gran@family.test': 'es', 'mum@family.test': 'en' });
    });

    it('reads every language with the grade, in one query', async () => {
      const { prisma } = await publish('es');
      expect(prisma.grade.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.grade.findUnique.mock.calls[0][0].include).toMatchObject({
        course: { include: { organization: { select: { name: true, defaultLanguage: true } } } },
        studentGrades: {
          include: {
            student: {
              include: {
                user: { select: { email: true, language: true } },
                parents: { include: { user: { select: { language: true } } } },
              },
            },
          },
        },
      });
    });
  });
});

describe('GradesService.remove (BR-ASM-001.9)', () => {
  const teacher = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1' };
  const admin = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' };

  /** The column as the transaction holds it (none: gone meanwhile), and whether its period has closed since. */
  function build({ column, closed = false }: { column?: { published: boolean }; closed?: boolean }) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue(column ? [{ id: 'GR1', courseId: 'C1', periodId: 'P1', ...column }] : []),
      course: { findUniqueOrThrow: jest.fn().mockResolvedValue({ schoolId: 'SCH1' }) },
      period: { findUnique: jest.fn().mockResolvedValue({ id: 'P1', name: 'T1', endDate: new Date('2099-12-31') }) },
      school: { findUnique: jest.fn().mockResolvedValue({ timezone: 'America/Panama', gradeGraceDays: 5 }) },
      schoolPeriodClosure: { findUnique: jest.fn().mockResolvedValue(closed ? { id: 'closure' } : null) },
      grade: { delete: jest.fn().mockResolvedValue({ id: 'GR1' }) },
    };
    const prisma = { $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)) };
    return { service: new GradesService(prisma as never), tx };
  }

  it.each([
    ['the teacher', teacher],
    ['an admin', admin],
  ])('refuses %s a published column and deletes nothing', async (_who, user) => {
    const { service, tx } = build({ column: { published: true } });
    await expect(service.remove('GR1', user as never)).rejects.toEqual(
      new ConflictException(apiError('grades.publishedNotDeletable')),
    );
    expect(tx.grade.delete).not.toHaveBeenCalled();
  });

  it('deletes a draft column', async () => {
    const { service, tx } = build({ column: { published: false } });
    await expect(service.remove('GR1', teacher as never)).resolves.toEqual({ id: 'GR1' });
    expect(tx.grade.delete).toHaveBeenCalledWith({ where: { id: 'GR1' } });
  });

  it('answers 404 for a column gone meanwhile', async () => {
    const { service, tx } = build({});
    await expect(service.remove('GR1', teacher as never)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.grade.delete).not.toHaveBeenCalled();
  });

  it('checks the period again: closed meanwhile, nothing is deleted (BR-ASM-002.3)', async () => {
    const { service, tx } = build({ column: { published: false }, closed: true });
    await expect(service.remove('GR1', admin as never)).rejects.toMatchObject({
      response: apiError('grades.periodClosed', { period: 'T1' }),
    });
    expect(tx.grade.delete).not.toHaveBeenCalled();
  });
});
