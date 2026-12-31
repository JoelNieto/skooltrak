/**
 * The automatic grading of an attempt (BR-ACA-004.10). It is written in SQL so that the answer key never
 * passes through the application while a student's request is served (BR .11).
 */
import { Logger } from '@nestjs/common';
import { Prisma } from '@generated/prisma';
import { handInExpired } from './quiz-attempts.sql';

const BATCH = 200;

const logger = new Logger('QuizGrading');

type Db = Pick<Prisma.TransactionClient, '$executeRaw'>;

/**
 * Grades a handed-in attempt once: its closed questions and, when no written answer waits, its score. It
 * is one statement that locks the attempt first, so of two that come at once, here or on another instance,
 * the second finds it graded and changes nothing. A closed question gives all its points only when the
 * chosen options are exactly the correct ones; a blank written answer gives 0; an unanswered question
 * has no row, and adds nothing to the score.
 */
export function gradeAttempt(db: Db, id: string, now: Date) {
  return db.$executeRaw`WITH due AS (
      SELECT "id" FROM "quiz_attempts"
      WHERE "id" = ${id} AND "submittedAt" IS NOT NULL AND "gradedAt" IS NULL
      FOR UPDATE
    ), marked AS (
      UPDATE "quiz_answers" a SET "points" = CASE
        WHEN q."type" = 'TEXT' THEN CASE WHEN COALESCE(a."text", '') ~ '^[[:space:]]*$' THEN 0 END
        WHEN EXISTS (SELECT 1 FROM "_QuizAnswerToQuizQuestionOption" l WHERE l."A" = a."id")
          AND NOT EXISTS (
            SELECT 1 FROM "quiz_question_options" o
            WHERE o."questionId" = q."id" AND o."isCorrect" <> EXISTS (
              SELECT 1 FROM "_QuizAnswerToQuizQuestionOption" l WHERE l."A" = a."id" AND l."B" = o."id"
            )
          ) THEN COALESCE(q."points", 0)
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

export interface AttemptScope {
  id?: string;
  studentId?: string;
  scheduleId?: string;
}

/**
 * Grades the handed-in attempts still to be graded, one by one in batches, so that one that fails holds
 * back no other; it is tried again the next time.
 */
export async function gradePending(
  db: Db & Pick<Prisma.TransactionClient, 'quizAttempt'>,
  now: Date,
  scope: AttemptScope = {},
): Promise<void> {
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
        await gradeAttempt(db, id, now);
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
export async function settle(
  db: Db & Pick<Prisma.TransactionClient, 'quizAttempt' | '$queryRaw'>,
  now: Date,
  scope: AttemptScope,
): Promise<void> {
  await handInExpired(db, now, scope);
  await gradePending(db, now, scope);
}
