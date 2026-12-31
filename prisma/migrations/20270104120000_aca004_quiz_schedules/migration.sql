-- ACA-004-S03: one schedule per quiz and group, with `opensAt` and `closesAt` (BR .4), and an
-- optional time limit for the quiz (FR .6).

-- Several rows of a quiz and group become the oldest of them, from the earliest opening to the
-- latest closing.
UPDATE "quiz_schedules" s SET "startDate" = m."opens", "dueDate" = m."closes"
FROM (
  SELECT DISTINCT ON ("quizId", "classGroupId")
    "id",
    MIN("startDate") OVER (PARTITION BY "quizId", "classGroupId") AS "opens",
    MAX("dueDate") OVER (PARTITION BY "quizId", "classGroupId") AS "closes"
  FROM "quiz_schedules"
  ORDER BY "quizId", "classGroupId", "createdAt", "id"
) m
WHERE s."id" = m."id";

DELETE FROM "quiz_schedules"
WHERE "id" NOT IN (
  SELECT DISTINCT ON ("quizId", "classGroupId") "id"
  FROM "quiz_schedules"
  ORDER BY "quizId", "classGroupId", "createdAt", "id"
);

ALTER TABLE "quiz_schedules" RENAME COLUMN "startDate" TO "opensAt";
ALTER TABLE "quiz_schedules" RENAME COLUMN "dueDate" TO "closesAt";
ALTER TABLE "quiz_schedules" DROP COLUMN "published";

CREATE UNIQUE INDEX "quiz_schedules_quizId_classGroupId_key" ON "quiz_schedules"("quizId", "classGroupId");

ALTER TABLE "quizzes" ADD COLUMN "timeLimitMinutes" INTEGER;
