import { apiError, errorText, translatedFields } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { cellChanged, recordRevisions, validReason } from '../grades/grade-revisions';
import { SaveCellInput } from './dto/save-cells.input';
import { GradebookSavedCell, GradebookSavedCells } from './entities/gradebook.entity';

type Decimalish = { toNumber(): number } | number;
const num = (v: Decimalish) => (typeof v === 'number' ? v : v.toNumber());

export const cellKey = (cell: { gradeId: string; studentId: string }) => `${cell.gradeId}|${cell.studentId}`;

/**
 * Writes checked cells in the caller's transaction: the gradebook's save and the sending of a quiz's
 * scores (ACA-004 BR .17). The caller already holds the columns, and `isPublished` answers from them.
 * It locks the rows, refuses them all with 409 when one changed since it was
 * loaded (ASM-001 BR .7) and with 400 when a published score changes without a reason, creates the
 * missing rows and keeps the revisions (BR .8).
 */
export async function writeCells(
  tx: Prisma.TransactionClient,
  cells: SaveCellInput[],
  {
    isPublished,
    reason,
    actorId,
  }: { isPublished: (gradeId: string) => boolean; reason: string | undefined; actorId: string | null },
): Promise<GradebookSavedCells> {
  const gradeIds = [...new Set(cells.map((c) => c.gradeId))];
  const studentIds = [...new Set(cells.map((c) => c.studentId))];
  const pairs = { gradeId: { in: gradeIds }, studentId: { in: studentIds } };
  // Lock the rows this save touches, so the conflict check and the writes see the same state.
  await tx.$queryRaw`
    SELECT "id" FROM "student_grades"
    WHERE "gradeId" IN (${Prisma.join(gradeIds)}) AND "studentId" IN (${Prisma.join(studentIds)})
    ORDER BY "id" FOR UPDATE`;
  const existing = await tx.studentGrade.findMany({
    where: pairs,
    select: { id: true, gradeId: true, studentId: true, score: true, excused: true, comments: true, updatedAt: true },
  });
  const byKey = new Map(existing.map((row) => [cellKey(row), row]));

  // BR .7: every cell must still be as the client loaded it.
  const conflicts = cells.filter((cell) => {
    const row = byKey.get(cellKey(cell));
    return (row?.updatedAt.toISOString() ?? null) !== (cell.updatedAt ?? null);
  });
  if (conflicts.length) {
    throw new ConflictException({
      ...apiError('grades.cellsConflict'),
      cells: conflicts.map((cell) => savedCell(cell, byKey.get(cellKey(cell)))),
    });
  }

  // BR .8: a changed published score needs a reason, for this cell or for the whole save.
  const corrections = cells
    .filter((cell) => isPublished(cell.gradeId) && cellChanged(byKey.get(cellKey(cell)), cell))
    .map((cell) => ({ cell, reason: validReason(cell.reason ?? reason) }));
  const unexplained = corrections.filter((c) => !c.reason);
  if (unexplained.length) {
    throw new BadRequestException({
      ...apiError('grades.reasonRequired'),
      ...translatedFields((language) => {
        const why = errorText('grades.reasonRequired', undefined, language);
        return { cells: unexplained.map(({ cell }) => ({ gradeId: cell.gradeId, studentId: cell.studentId, reason: why })) };
      }),
    });
  }

  const updates = cells.filter((cell) => byKey.has(cellKey(cell)));
  // In one order for everyone, so that two saves adding the same rows don't wait for each other.
  const creates = cells.filter((cell) => !byKey.has(cellKey(cell))).sort((a, b) => cellKey(a).localeCompare(cellKey(b)));
  if (updates.length) {
    // `setComment` false keeps the stored comment (the cell's comment was not part of the change).
    const values = updates.map(
      (cell) =>
        Prisma.sql`(${byKey.get(cellKey(cell))?.id}, ${cell.score ?? null}::numeric, ${cell.excused ?? false}::boolean, ${cell.comment !== undefined}::boolean, ${cell.comment || null}::text)`,
    );
    await tx.$executeRaw`
      UPDATE "student_grades" AS sg
      SET "score" = v."score",
          "excused" = v."excused",
          "comments" = CASE WHEN v."setComment" THEN v."comments" ELSE sg."comments" END,
          "updatedAt" = now()
      FROM (VALUES ${Prisma.join(values)}) AS v("id", "score", "excused", "setComment", "comments")
      WHERE sg."id" = v."id"`;
  }
  if (creates.length) {
    await tx.studentGrade.createMany({
      data: creates.map((cell) => ({
        gradeId: cell.gradeId,
        studentId: cell.studentId,
        score: cell.score ?? null,
        excused: cell.excused ?? false,
        comments: cell.comment || null,
      })),
    });
  }

  const saved = await tx.studentGrade.findMany({
    where: pairs,
    select: { id: true, gradeId: true, studentId: true, score: true, excused: true, comments: true, updatedAt: true },
  });
  const savedByKey = new Map(saved.map((row) => [cellKey(row), row]));
  await recordRevisions(
    tx,
    corrections.map(({ cell, reason }) => ({
      studentGradeId: savedByKey.get(cellKey(cell))?.id as string,
      previousScore: byKey.get(cellKey(cell))?.score ?? null,
      score: cell.score ?? null,
      excused: cell.excused ?? false,
      reason: reason as string,
    })),
    actorId,
  );
  return { cells: cells.map((cell) => savedCell(cell, savedByKey.get(cellKey(cell)))) };
}

function savedCell(
  cell: Pick<SaveCellInput, 'gradeId' | 'studentId'>,
  row: { id: string; score: Decimalish | null; excused?: boolean; comments?: string | null; updatedAt: Date } | undefined,
): GradebookSavedCell {
  return {
    gradeId: cell.gradeId,
    studentId: cell.studentId,
    studentGradeId: row?.id ?? null,
    score: row?.score === null || row?.score === undefined ? null : num(row.score),
    excused: row?.excused ?? false,
    comment: row?.comments ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}
