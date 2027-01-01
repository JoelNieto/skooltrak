import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { courseAverage } from '@/shared';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { cellChanged, recordRevisions, validReason } from '../grades/grade-revisions';
import { holdColumns } from '../grades/hold-columns';
import { alertInBackground } from '../grades/homeroom-alerts';
import { assertPeriodWritable } from '../periods/period-state';
import { PrismaService } from '../prisma.service';
import { CreateStudentGradeInput } from './dto/create-student-grade.input';
import { UpdateStudentGradeInput } from './dto/update-student-grade.input';

@Injectable()
export class StudentGradesService {
  constructor(private readonly prisma: PrismaService) {}
  /**
   * One row per (grade, student) (ASM-001 BR .10): creating an existing cell updates it. On a
   * published grade, a score change needs a reason and writes a revision (BR .8).
   */
  async create(createStudentGradeInput: CreateStudentGradeInput, user: AuthUserContext | undefined) {
    const { gradeId, studentId, score, comments, reason } = createStudentGradeInput;
    const actorId = user?.userId ?? null;
    let published = false;
    const row = await this.prisma.$transaction(async (tx) => {
      ({ published } = await this.holdColumn(tx, gradeId, user));
      // The row is there before it is locked, so that two first scores take turns too.
      await tx.studentGrade.createMany({ data: [{ gradeId, studentId }], skipDuplicates: true });
      await tx.$queryRaw`SELECT "id" FROM "student_grades" WHERE "gradeId" = ${gradeId} AND "studentId" = ${studentId} FOR UPDATE`;
      const where = { gradeId_studentId: { gradeId, studentId } };
      const before = await tx.studentGrade.findUnique({ where, select: { score: true, excused: true } });
      const next = toScore(score);
      // A score from the grade page ends an exemption (BR .3: never both).
      const why = published && cellChanged(before, { score: next, excused: false }) ? requireReason(reason) : null;
      const row = await tx.studentGrade.update({ where, data: { score: next, excused: false, comments } });
      if (why) {
        await recordRevisions(tx, [{ studentGradeId: row.id, previousScore: before?.score ?? null, score: next, reason: why }], actorId);
      }
      return row;
    });
    // BR-ASM-001.12
    if (published) alertInBackground(this.prisma, gradeId, { studentIds: [studentId], actorUserId: actorId });
    return row;
  }

  findByCourseId(courseId: string, periodId?: string, studentId?: string) {
    return this.prisma.studentGrade.findMany({
      where: { grade: { courseId, periodId, published: true }, studentId },
      include: {
        grade: {
          include: {
            period: true,
            bucket: true,
            course: true,
          },
        },
        student: true,
      },
    });
  }

  findOne(id: string) {
    return this.prisma.studentGrade.findUnique({ where: { id } });
  }

  async getAverageScoreForStudent(
    courseId: string,
    periodId: string,
    studentId: string
  ) {
    const grades = await this.prisma.studentGrade.findMany({
      where: { grade: { courseId, periodId, published: true }, studentId },
      include: {
        grade: {
          include: {
            bucket: true,
          },
        },
      },
    });
    // ASM-001 BR .4; null when the student has no scored grade (never 0).
    return courseAverage(
      grades.map((g) => ({ bucketId: g.grade.bucketId, weight: g.grade.bucket.weight.toNumber(), score: g.score?.toNumber() })),
    );
  }

  /** On a published grade, a score change needs a reason and writes a revision (BR-ASM-001.8). */
  async update(id: string, updateStudentGradeInput: UpdateStudentGradeInput, user: AuthUserContext | undefined) {
    const { score, comments, reason } = updateStudentGradeInput;
    const actorId = user?.userId ?? null;
    let published = false;
    const row = await this.prisma.$transaction(async (tx) => {
      const found = await tx.studentGrade.findUnique({ where: { id }, select: { gradeId: true } });
      if (!found) throw new NotFoundException(apiError('family.gradeNotFound'));
      ({ published } = await this.holdColumn(tx, found.gradeId, user));
      await tx.$queryRaw`SELECT "id" FROM "student_grades" WHERE "id" = ${id} FOR UPDATE`;
      const before = await tx.studentGrade.findUnique({ where: { id }, select: { score: true, excused: true } });
      if (!before) throw new NotFoundException(apiError('family.gradeNotFound'));
      const changing = score !== undefined && cellChanged(before, { score: toScore(score), excused: false });
      const why = published && changing ? requireReason(reason) : null;
      const row = await tx.studentGrade.update({
        where: { id },
        data: {
          // A score from the grade page ends an exemption (BR .3: never both).
          ...(score !== undefined ? { score: toScore(score), excused: false } : {}),
          ...(comments !== undefined ? { comments } : {}),
        },
      });
      if (why) {
        await recordRevisions(tx, [{ studentGradeId: id, previousScore: before.score, score: toScore(score), reason: why }], actorId);
      }
      return row;
    });
    // BR-ASM-001.12
    if (published) alertInBackground(this.prisma, row.gradeId, { studentIds: [row.studentId], actorUserId: actorId });
    return row;
  }

  /** A published score is never deleted, by anyone (BR-ASM-001.8). */
  remove(id: string, user: AuthUserContext | undefined) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.studentGrade.findUnique({ where: { id }, select: { gradeId: true } });
      if (!found) throw new NotFoundException(apiError('family.gradeNotFound'));
      const { published } = await this.holdColumn(tx, found.gradeId, user);
      if (published) throw new ConflictException(apiError('work.publishedScoreNotDeletable'));
      return tx.studentGrade.delete({ where: { id } });
    });
  }

  /**
   * The column, held for a write, with its period checked again: both may have changed since the
   * controller read them.
   */
  private async holdColumn(tx: Prisma.TransactionClient, gradeId: string, user: AuthUserContext | undefined) {
    const [column] = await holdColumns(tx, [gradeId]);
    if (!column) throw new NotFoundException(apiError('family.gradeNotFound'));
    const { schoolId } = await tx.course.findUniqueOrThrow({ where: { id: column.courseId }, select: { schoolId: true } });
    await assertPeriodWritable(tx, user, column.periodId, schoolId);
    return column;
  }
}

const toScore = (score: number | { toNumber(): number } | null | undefined): number | null =>
  score === null || score === undefined ? null : typeof score === 'number' ? score : score.toNumber();

function requireReason(reason: string | undefined): string {
  const why = validReason(reason);
  if (!why) throw new BadRequestException(apiError('grades.reasonRequired'));
  return why;
}
