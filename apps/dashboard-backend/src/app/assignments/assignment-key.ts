import { Prisma } from '@generated/prisma';

/** ACA-003 BR .1: the prefix when the course code has no letters or digits left. */
export const FALLBACK_PREFIX = 'T';

/**
 * ACA-003 BR .1: the key prefix of a course code. Accents are dropped, anything but letters and
 * digits is removed, and the rest is upper case; `T` when nothing is left. The backfill in
 * migration `20261212120000_aca003_assignment_keys` applies the same rule in SQL.
 */
export function keyPrefix(courseCode: string): string {
  const prefix = courseCode
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  return prefix || FALLBACK_PREFIX;
}

/** What a route parameter must look like to be taken for a key (`MAT7-12`). */
export const KEY_PATTERN = /^[A-Za-z0-9]+-\d+$/;

/** Keys are matched case-insensitively; they are stored upper case. */
export function normalizeKey(key: string): string {
  return key.trim().toUpperCase();
}

/**
 * ACA-003 BR .2: the next number for this school and prefix, as `{ key, keyNumber }`. Must run in
 * the transaction that inserts the assignment: the sequence row stays locked until it commits, so
 * concurrent creates are numbered one after the other, and numbers are never reused.
 * Same pattern as the receipt number in finance/payments.service.ts.
 */
export async function nextAssignmentKey(
  tx: Pick<Prisma.TransactionClient, '$executeRaw' | '$queryRaw'>,
  schoolId: string,
  prefix: string,
): Promise<{ key: string; keyNumber: number }> {
  await tx.$executeRaw`INSERT INTO "assignment_key_sequences" ("schoolId", "prefix", "last")
    VALUES (${schoolId}, ${prefix}, 0) ON CONFLICT ("schoolId", "prefix") DO NOTHING`;
  await tx.$queryRaw`SELECT "last" FROM "assignment_key_sequences"
    WHERE "schoolId" = ${schoolId} AND "prefix" = ${prefix} FOR UPDATE`;
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`UPDATE "assignment_key_sequences"
    SET "last" = "last" + 1 WHERE "schoolId" = ${schoolId} AND "prefix" = ${prefix} RETURNING "last"`;
  return { key: `${prefix}-${last}`, keyNumber: last };
}
