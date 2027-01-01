import { Prisma } from '@generated/prisma';

export interface HeldColumn {
  id: string;
  courseId: string;
  periodId: string;
  published: boolean;
}

/**
 * Locks the grade columns until the transaction ends and returns them as they are once locked (ASM-001
 * BR .7, .8). A save of scores holds them to `save`: saves don't wait for each other, while a publishing
 * and a save wait for one another. Lock order everywhere: a quiz's row, the columns by id, the scores.
 * Deleting a category takes its row before its columns.
 */
export function holdColumns(
  tx: Prisma.TransactionClient,
  gradeIds: string[],
  to: 'save' | 'publish' = 'save',
): Promise<HeldColumn[]> {
  const lock = to === 'publish' ? Prisma.sql`FOR NO KEY UPDATE` : Prisma.sql`FOR SHARE`;
  return tx.$queryRaw<HeldColumn[]>`
    SELECT "id", "courseId", "periodId", "published" FROM "grades"
    WHERE "id" IN (${Prisma.join(gradeIds)})
    ORDER BY "id" ${lock}`;
}
