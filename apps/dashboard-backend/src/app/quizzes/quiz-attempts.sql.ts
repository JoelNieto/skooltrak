/**
 * The writes and locks of an attempt that Prisma's client can't express (BR-ACA-004.8, .9). Each is one
 * statement: PostgreSQL checks the `WHERE` again after waiting for a row, so none of them undoes what
 * another, here or on another instance, has just done.
 */
import { Prisma } from '@generated/prisma';

/** How late an answer that was on its way when the time ended is still kept. */
export const GRACE_MS = 10_000;

export const isOutOfTime = (deadlineAt: Date, now: Date) => now.getTime() > deadlineAt.getTime() + GRACE_MS;

type Db = Pick<Prisma.TransactionClient, '$executeRaw' | '$queryRaw'>;

/** Hands in, at its deadline, every attempt whose time and grace are over; or only those given. */
export function handInExpired(
  db: Db,
  now: Date,
  only: { studentId?: string; scheduleId?: string; id?: string; quizId?: string } = {},
) {
  const cutoff = new Date(now.getTime() - GRACE_MS);
  let filter = Prisma.empty;
  if (only.id) filter = Prisma.sql`AND "id" = ${only.id}`;
  else if (only.studentId) filter = Prisma.sql`AND "studentId" = ${only.studentId}`;
  else if (only.scheduleId) filter = Prisma.sql`AND "scheduleId" = ${only.scheduleId}`;
  else if (only.quizId) filter = Prisma.sql`AND "quizId" = ${only.quizId}`;
  return db.$executeRaw`UPDATE "quiz_attempts"
    SET "submittedAt" = "deadlineAt", "autoSubmitted" = true, "updatedAt" = ${now}
    WHERE "submittedAt" IS NULL AND "deadlineAt" < ${cutoff} ${filter}`;
}

/** The student hands it in; after the deadline it counts as handed in at it, by itself. */
export function handIn(db: Db, id: string, now: Date) {
  return db.$executeRaw`UPDATE "quiz_attempts"
    SET "submittedAt" = LEAST(${now}, "deadlineAt"), "autoSubmitted" = "deadlineAt" < ${now}, "updatedAt" = ${now}
    WHERE "id" = ${id} AND "submittedAt" IS NULL`;
}

/**
 * The group's closing time moved: the attempts still in progress end at the earliest of their limit and
 * their closing, each with its extension (`deadlineOf` of `quiz-extensions.ts`).
 */
export function moveDeadlines(
  db: Db,
  { scheduleId, limit, closesAt, now }: { scheduleId: string; limit: number | null; closesAt: Date; now: Date },
) {
  // `LEAST` passes over the empty value that no limit gives, and `GREATEST` over that of no own closing.
  const own = (column: Prisma.Sql) => Prisma.sql`(SELECT x.${column} FROM "quiz_extensions" x
    WHERE x."quizId" = t."quizId" AND x."studentId" = t."studentId" AND x."number" = t."number"
      AND x."scheduleId" = t."scheduleId")`;
  return db.$executeRaw`UPDATE "quiz_attempts" t
    SET "deadlineAt" = LEAST(
      t."startedAt" + make_interval(mins => ${limit}::int + COALESCE(${own(Prisma.sql`"extraMinutes"`)}, 0)),
      GREATEST(${closesAt}, ${own(Prisma.sql`"closesAt"`)})
    ), "updatedAt" = ${now}
    WHERE t."scheduleId" = ${scheduleId} AND t."submittedAt" IS NULL`;
}

/**
 * Shares the quiz's row until the transaction ends: many students can start at once, and none while
 * the teacher is writing the quiz or its schedules.
 */
export function shareQuiz(db: Db, id: string, organizationId: string) {
  return db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "quizzes"
    WHERE "id" = ${id} AND "organizationId" = ${organizationId} FOR SHARE`;
}

/*
 * Locks are taken in one order: the quiz's row first, then attempts and answers. Whoever grades shares
 * the quiz's row, so that no grading crosses a change of points, of the answer key or of publishing.
 */

/** Shares the row of the quiz of an attempt until the transaction ends. */
export function shareQuizOfAttempt(db: Db, attemptId: string) {
  return db.$queryRaw<{ id: string }[]>`SELECT q."id" FROM "quizzes" q
    WHERE q."id" = (SELECT "quizId" FROM "quiz_attempts" WHERE "id" = ${attemptId}) FOR SHARE OF q`;
}

/** Holds the quiz's row, as writing to it does, without writing to it. */
export function lockQuiz(db: Db, id: string, organizationId: string) {
  return db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "quizzes"
    WHERE "id" = ${id} AND "organizationId" = ${organizationId} FOR NO KEY UPDATE`;
}

/** Holds the student's attempts of a quiz, so that an extension doesn't cross saving or handing in. */
export function lockAttemptsOf(db: Db, quizId: string, studentId: string) {
  return db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "quiz_attempts"
    WHERE "quizId" = ${quizId} AND "studentId" = ${studentId} ORDER BY "id" FOR UPDATE`;
}

export interface LockedAttempt {
  quizId: string;
  deadlineAt: Date;
  submittedAt: Date | null;
  autoSubmitted: boolean;
}

/** Holds the student's attempt until the transaction ends, so saving doesn't cross handing in. */
export function lockAttempt(db: Db, id: string, studentId: string) {
  return db.$queryRaw<LockedAttempt[]>`SELECT "quizId", "deadlineAt", "submittedAt", "autoSubmitted"
    FROM "quiz_attempts" WHERE "id" = ${id} AND "studentId" = ${studentId} FOR UPDATE`;
}

/**
 * Holds the quiz's gradebook column, if it has one, so that publishing it and saving its scores wait and
 * what is read of it stays. It comes after the quiz's row and before the scores (see `holdColumns`).
 */
export function lockColumn(db: Db, quizId: string) {
  return db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "grades" WHERE "quizId" = ${quizId} FOR NO KEY UPDATE`;
}
