/**
 * The automatic grading of an attempt (BR-ACA-004.10). It is written in SQL so that the answer key never
 * passes through the application while a student's request is served (BR .11).
 */
import { Logger } from '@nestjs/common';
import { Prisma } from '@generated/prisma';
import { notifyQuizResult } from '../notifications/quiz-notifications';
import { handInExpired, shareQuizOfAttempt } from './quiz-attempts.sql';

const BATCH = 200;

const logger = new Logger('QuizGrading');

type Db = Pick<Prisma.TransactionClient, '$executeRaw'>;

/** A client that can open transactions: grading takes its own. */
type Root = Db &
  Pick<Prisma.TransactionClient, 'quizAttempt' | '$queryRaw'> & {
    $transaction(
      work: (tx: Prisma.TransactionClient) => Promise<void>,
      options?: { maxWait?: number; timeout?: number },
    ): Promise<void>;
  };

/** Grading may wait for the teacher's writes. */
const GRADING = { maxWait: 10_000, timeout: 30_000 };

/** Whether answer `a` chose exactly the options of question `q` for which `correct` holds (BR .10). */
const exactly = (
  correct: Prisma.Sql,
) => Prisma.sql`EXISTS (SELECT 1 FROM "_QuizAnswerToQuizQuestionOption" l WHERE l."A" = a."id")
  AND NOT EXISTS (
    SELECT 1 FROM "quiz_question_options" o
    WHERE o."questionId" = q."id" AND ${correct} <> EXISTS (
      SELECT 1 FROM "_QuizAnswerToQuizQuestionOption" l WHERE l."A" = a."id" AND l."B" = o."id"
    )
  )`;

const STORED_KEY = Prisma.sql`o."isCorrect"`;

/**
 * Grades a handed-in attempt once: its closed questions and, when no written answer waits, its score. It
 * is one statement that locks the attempt first, so of two that come at once, here or on another instance,
 * the second finds it graded and changes nothing. A closed question gives all its points only when the
 * chosen options are exactly the correct ones; a blank written answer gives 0; an unanswered question
 * has no row, and adds nothing to the score.
 * In a published group, a score that comes out this way is told to the student (FR .22).
 * Call it in a transaction that already shares or holds the quiz's row: the statement has to be a later
 * one, so that it reads the answer key that the last holder of the row left.
 */
export async function gradeAttempt(tx: Prisma.TransactionClient, id: string, now: Date): Promise<number> {
  const graded = await markAttempt(tx, id, now);
  if (graded) await notifyQuizResult(tx, id);
  return graded;
}

function markAttempt(db: Db, id: string, now: Date) {
  return db.$executeRaw`WITH due AS (
      SELECT "id" FROM "quiz_attempts"
      WHERE "id" = ${id} AND "submittedAt" IS NOT NULL AND "gradedAt" IS NULL
      FOR UPDATE
    ), marked AS (
      UPDATE "quiz_answers" a SET "points" = CASE
        WHEN q."type" = 'TEXT' THEN CASE WHEN COALESCE(a."text", '') ~ '^[[:space:]]*$' THEN 0 END
        WHEN ${exactly(STORED_KEY)} THEN COALESCE(q."points", 0)
        ELSE 0
      END
      FROM "quiz_questions" q, due
      WHERE a."attemptId" = due."id" AND q."id" = a."questionId"
      RETURNING a."attemptId", a."points"
    )
    UPDATE "quiz_attempts" t SET "gradedAt" = ${now}, "updatedAt" = ${now}, "score" = (
      SELECT CASE WHEN COUNT(*) = COUNT(m."points") THEN COALESCE(SUM(m."points"), 0) END
      FROM marked m WHERE m."attemptId" = t."id"
    )
    FROM due WHERE t."id" = due."id"`;
}

export interface KeyEffect {
  up: number;
  down: number;
  keptByHand: number;
  /** Of the answers that change, those whose student can see the score. */
  seen: number;
}

/**
 * What grading a closed question again with these correct options would do to the graded attempts that
 * count: one that a later attempt replaced is graded again too, and left out here.
 */
export async function keyEffect(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  questionId: string,
  correctOptionIds: string[],
  hasWritten: boolean,
): Promise<KeyEffect> {
  const key = Prisma.sql`(o."id" IN (${Prisma.join(correctOptionIds)}))`;
  const [effect] = await db.$queryRaw<KeyEffect[]>`SELECT
      (COUNT(*) FILTER (WHERE a."gradedAt" IS NULL AND k."points" > a."points"))::int AS "up",
      (COUNT(*) FILTER (WHERE a."gradedAt" IS NULL AND k."points" < a."points"))::int AS "down",
      (COUNT(*) FILTER (WHERE a."gradedAt" IS NOT NULL))::int AS "keptByHand",
      (COUNT(*) FILTER (WHERE a."gradedAt" IS NULL AND k."points" <> a."points"
        AND t."submittedAt" IS NOT NULL AND t."score" IS NOT NULL
        AND (NOT ${hasWritten}::boolean OR s."resultsPublishedAt" IS NOT NULL)))::int AS "seen"
    FROM "quiz_answers" a
    JOIN "quiz_attempts" t ON t."id" = a."attemptId" AND t."gradedAt" IS NOT NULL AND t."supersededAt" IS NULL
    JOIN "quiz_schedules" s ON s."id" = t."scheduleId"
    JOIN "quiz_questions" q ON q."id" = a."questionId"
    CROSS JOIN LATERAL (SELECT CASE WHEN ${exactly(key)} THEN COALESCE(q."points", 0) ELSE 0 END AS "points") k
    WHERE a."questionId" = ${questionId}`;
  return effect;
}

/**
 * Grades a closed question again, with the stored key, in every graded attempt, except where a person set
 * the points. Each answer that changes keeps a revision. The scores are worked out apart (`rescore`).
 */
export function regradeQuestion(
  db: Db,
  questionId: string,
  { reason, authorId, now }: { reason: string | null; authorId: string; now: Date },
) {
  return db.$executeRaw`WITH marked AS (
      SELECT a."id", a."points" AS "previous",
        CASE WHEN ${exactly(STORED_KEY)} THEN COALESCE(q."points", 0) ELSE 0 END AS "points"
      FROM "quiz_answers" a
      JOIN "quiz_attempts" t ON t."id" = a."attemptId" AND t."gradedAt" IS NOT NULL
      JOIN "quiz_questions" q ON q."id" = a."questionId"
      WHERE a."questionId" = ${questionId} AND a."gradedAt" IS NULL
    ), changed AS (
      UPDATE "quiz_answers" a SET "points" = m."points", "updatedAt" = ${now}
      FROM marked m WHERE a."id" = m."id" AND a."points" IS DISTINCT FROM m."points"
      RETURNING a."id", m."previous", m."points"
    )
    INSERT INTO "quiz_score_revisions" ("id", "answerId", "previous", "points", "reason", "authorId", "createdAt")
    SELECT gen_random_uuid()::text, c."id", c."previous", c."points", ${reason}, ${authorId}, ${now} FROM changed c`;
}

/**
 * Works out again the score of a graded attempt, or of those that answered a question: the sum of the
 * points, empty while an answer waits.
 */
export function rescore(db: Db, only: { attemptId: string } | { questionId: string }, now: Date) {
  const answered =
    'attemptId' in only
      ? Prisma.sql`a."attemptId" = ${only.attemptId}`
      : Prisma.sql`a."attemptId" IN (SELECT "attemptId" FROM "quiz_answers" WHERE "questionId" = ${only.questionId})`;
  return db.$executeRaw`UPDATE "quiz_attempts" t SET "score" = s."score", "updatedAt" = ${now}
    FROM (
      SELECT a."attemptId", CASE WHEN COUNT(*) = COUNT(a."points") THEN SUM(a."points") END AS "score"
      FROM "quiz_answers" a WHERE ${answered} GROUP BY a."attemptId"
    ) s
    WHERE t."id" = s."attemptId" AND t."gradedAt" IS NOT NULL AND t."score" IS DISTINCT FROM s."score"`;
}

export interface AttemptScope {
  quizId?: string;
  id?: string;
  studentId?: string;
  scheduleId?: string;
}

/**
 * Grades the handed-in attempts still to be graded, one by one in batches, so that one that fails holds
 * back no other; it is tried again the next time.
 */
export async function gradePending(db: Root, now: Date, scope: AttemptScope = {}): Promise<void> {
  let after = '';
  for (;;) {
    const pending = await db.quizAttempt.findMany({
      where: { ...scope, ...(!scope.id && { id: { gt: after } }), submittedAt: { not: null }, gradedAt: null },
      orderBy: { id: 'asc' },
      take: BATCH,
      select: { id: true },
    });
    for (const { id } of pending) {
      try {
        await db.$transaction(async (tx) => {
          await shareQuizOfAttempt(tx, id);
          await gradeAttempt(tx, id, now);
        }, GRADING);
      } catch (error) {
        // Only the attempt and the kind of error: no answer or score goes to the logs.
        const { name, code } = error as { name?: string; code?: string };
        logger.error(`Grading attempt ${id} failed (${code ?? name})`);
      }
    }
    if (pending.length < BATCH) return;
    after = pending[pending.length - 1].id;
  }
}

/** What a read does first: hands in what ran out of time, and grades what is waiting (BR .8, FR .13). */
export async function settle(db: Root, now: Date, scope: AttemptScope): Promise<void> {
  await handInExpired(db, now, scope);
  await gradePending(db, now, scope);
}
