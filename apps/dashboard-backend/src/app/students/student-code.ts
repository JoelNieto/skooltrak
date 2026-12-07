import type { Prisma } from '@generated/prisma';

/** `ALU-{year}-{sequence}`; the number has at least four digits and grows past 9999 (PPL-002 BR .1). */
export function formatStudentCode(year: number, sequence: number): string {
  return `ALU-${year}-${String(sequence).padStart(4, '0')}`;
}

/**
 * The next student code of an organization, inside the caller's transaction. One atomic upsert bumps
 * the organization's counter (the row lock serializes concurrent creates, so two never get the same
 * number) and a rolled-back create gives its number back, but an issued number is never reissued.
 * The counter is per organization, not per year: only the year part follows the creation date.
 * A missing counter starts after the students the organization already holds.
 */
export async function nextStudentCode(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  organizationId: string,
  year = new Date().getFullYear(),
): Promise<string> {
  const rows = await tx.$queryRaw<{ lastValue: number }[]>`
    INSERT INTO "student_code_sequences" ("organizationId", "lastValue")
    VALUES (${organizationId}, (SELECT COUNT(*)::int FROM "students" WHERE "organizationId" = ${organizationId}) + 1)
    ON CONFLICT ("organizationId")
    DO UPDATE SET "lastValue" = "student_code_sequences"."lastValue" + 1
    RETURNING "lastValue"`;
  return formatStudentCode(year, Number(rows[0].lastValue));
}
