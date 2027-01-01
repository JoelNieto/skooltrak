jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ConflictException, NotFoundException } from '@nestjs/common';
import { StudentGradesService } from './student-grades.service';

const decimal = (n: number) => ({ toNumber: () => n });

describe('StudentGradesService', () => {
  it('reads only published grades of the course', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new StudentGradesService({ studentGrade: { findMany } } as never);
    await service.findByCourseId('C1', 'P1', 'S1');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { grade: { courseId: 'C1', periodId: 'P1', published: true }, studentId: 'S1' } }),
    );
  });

  it("weights each bucket's mean and skips empty scores (ASM-001 BR .4)", async () => {
    const cell = (score: number | null, bucketId: string, weight: number) => ({
      score: score === null ? null : decimal(score),
      grade: { bucketId, bucket: { weight: decimal(weight) } },
    });
    const findMany = jest.fn().mockResolvedValue([
      cell(4, 'daily', 40),
      cell(4, 'daily', 40),
      cell(4, 'daily', 40),
      cell(4, 'daily', 40),
      cell(2, 'tests', 60),
      cell(null, 'tests', 60),
    ]);
    const service = new StudentGradesService({ studentGrade: { findMany } } as never);
    await expect(service.getAverageScoreForStudent('C1', 'P1', 'S1')).resolves.toBeCloseTo(2.8);
  });

  it('has no average without a scored grade, not 0', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new StudentGradesService({ studentGrade: { findMany } } as never);
    await expect(service.getAverageScoreForStudent('C1', 'P1', 'S1')).resolves.toBeNull();
  });
});

/** ASM-001-S04: the grade page's score dialog follows BR .8 too. */
describe('StudentGradesService writes on published grades', () => {
  const user = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER' } as never;

  /** `published` and `columnGone` are the column as the transaction finds it once it holds it. */
  function build(score: number | null, { published = true, columnGone = false, rowGone = false, closed = false } = {}) {
    const revisions: unknown[] = [];
    const tx = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray) =>
        strings[0].includes('FROM "grades"') && !columnGone
          ? [{ id: 'GR1', courseId: 'C1', periodId: 'P1', published }]
          : [],
      ),
      course: { findUniqueOrThrow: jest.fn().mockResolvedValue({ schoolId: 'SCH1' }) },
      period: { findUnique: jest.fn().mockResolvedValue({ name: 'Trimestre 1', endDate: new Date('2099-12-31') }) },
      school: { findUnique: jest.fn().mockResolvedValue({ timezone: 'America/Panama', gradeGraceDays: 5 }) },
      schoolPeriodClosure: { findUnique: jest.fn().mockResolvedValue(closed ? { id: 'closure' } : null) },
      studentGrade: {
        findUnique: jest.fn(async ({ select }) => {
          if (select.gradeId) return { gradeId: 'GR1' };
          return rowGone ? null : { score: score === null ? null : decimal(score), excused: false };
        }),
        createMany: jest.fn(),
        delete: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'SG1', gradeId: 'GR1', studentId: 'S1' }),
      },
      studentGradeRevision: { createMany: jest.fn(async ({ data }) => revisions.push(...data)) },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
      grade: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    return { service: new StudentGradesService(prisma as never), tx, prisma, revisions };
  }

  it('refuses a changed published score without a reason (BR-ASM-001.8)', async () => {
    const { service, tx } = build(2);
    await expect(service.update('SG1', { id: 'SG1', score: 3 }, user)).rejects.toThrow('Indica el motivo del cambio');
    expect(tx.studentGrade.update).not.toHaveBeenCalled();
  });

  it('writes a revision with the previous and new score', async () => {
    const { service, revisions } = build(2);
    await service.update('SG1', { id: 'SG1', score: 3, reason: 'Recalificada' }, user);
    expect(revisions).toEqual([
      { studentGradeId: 'SG1', previousScore: 2, score: 3, excused: false, reason: 'Recalificada', changedById: 'u-teacher' },
    ]);
  });

  it('needs no reason for a draft, an unchanged score or a comment', async () => {
    for (const [input, published] of [
      [{ id: 'SG1', score: 3 }, false],
      [{ id: 'SG1', score: 2 }, true],
      [{ id: 'SG1', comments: 'Bien' }, true],
    ] as const) {
      const { service, revisions } = build(2, { published });
      await service.update('SG1', input, user);
      expect(revisions).toEqual([]);
    }
  });

  it('asks for a reason when a first score is added to a published grade', async () => {
    const { service, revisions } = build(null);
    const input = { gradeId: 'GR1', studentId: 'S1', score: 4 };
    await expect(service.create(input, user)).rejects.toThrow('Indica el motivo del cambio');
    await service.create({ ...input, reason: 'Entregó tarde' }, user);
    expect(revisions).toEqual([
      { studentGradeId: 'SG1', previousScore: null, score: 4, excused: false, reason: 'Entregó tarde', changedById: 'u-teacher' },
    ]);
  });

  it.each(['TEACHER', 'ADMIN'])('refuses a %s deleting a published score, and deletes nothing (BR-ASM-001.8)', async (role) => {
    const { service, tx } = build(2);
    const deleting = service.remove('SG1', { userId: 'u', organizationId: 'org-1', role } as never);
    await expect(deleting).rejects.toBeInstanceOf(ConflictException);
    await expect(deleting).rejects.toThrow('Esta nota está publicada: no se puede eliminar');
    expect(tx.studentGrade.delete).not.toHaveBeenCalled();
  });

  it('deletes a draft score', async () => {
    const { service, tx } = build(2, { published: false });
    await service.remove('SG1', user);
    expect(tx.studentGrade.delete).toHaveBeenCalledWith({ where: { id: 'SG1' } });
  });

  it.each(['its column', 'the score'])('answers 404 when deleting and %s is gone', async (what) => {
    const { service, tx } = build(2, { columnGone: what === 'its column' });
    if (what === 'the score') tx.studentGrade.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove('SG1', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.studentGrade.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['its column', { columnGone: true }],
    ['the score', { rowGone: true }],
  ])('answers 404 when %s was removed meanwhile, and writes nothing', async (_what, gone) => {
    const { service, tx } = build(2, gone);
    await expect(service.update('SG1', { id: 'SG1', score: 3 }, user)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.studentGrade.update).not.toHaveBeenCalled();
  });

  it('refuses when the period was closed meanwhile @BR-ASM-002.3', async () => {
    const { service, tx } = build(2, { closed: true });
    await expect(service.create({ gradeId: 'GR1', studentId: 'S1', score: 4 }, user)).rejects.toThrow('está cerrado');
    expect(tx.studentGrade.createMany).not.toHaveBeenCalled();
  });
});
