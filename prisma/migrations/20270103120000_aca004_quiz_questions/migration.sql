-- ACA-004-S01: questions and options keep their order, points may be empty (BR .2, .3), options are
-- plain text (BR .20) and there is no matching type (FRD section 5, Q4, Q5).

-- Positions, from the order the rows were read in until now.
ALTER TABLE "quiz_questions" ADD COLUMN "position" INTEGER;
UPDATE "quiz_questions" q SET "position" = n."position"
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "quizId" ORDER BY "id") - 1 AS "position" FROM "quiz_questions") n
WHERE q."id" = n."id";
ALTER TABLE "quiz_questions" ALTER COLUMN "position" SET NOT NULL;

ALTER TABLE "quiz_question_options" ADD COLUMN "position" INTEGER;
UPDATE "quiz_question_options" o SET "position" = n."position"
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "questionId" ORDER BY "id") - 1 AS "position" FROM "quiz_question_options") n
WHERE o."id" = n."id";
ALTER TABLE "quiz_question_options" ALTER COLUMN "position" SET NOT NULL;

-- Options written with the editor become plain text: its tags go (a space where a block or a line
-- ends), then the entities are read once, `&amp;` last. Text such as "x < 5" has no tag and stays.
UPDATE "quiz_question_options" o SET "option" = btrim(
  replace(replace(replace(replace(replace(replace(
    CASE WHEN t."stripped" = o."option" THEN o."option" ELSE regexp_replace(t."stripped", '\s+', ' ', 'g') END,
  '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&nbsp;', ' '), '&amp;', '&'),
  E' \t\n\r\u00a0')
FROM (
  SELECT "id", regexp_replace(
    regexp_replace(
      regexp_replace("option", '<!--.*?-->', '', 'g'),
      '</?(p|h[1-6]|br|hr|div|ul|ol|li|blockquote|pre|table|colgroup|col|tbody|thead|tr|th|td)(\s+[a-z_:][-a-z0-9_:.]*\s*=\s*("[^"]*"|''[^'']*''|[^\s"''<>=`]+))*\s*/?>',
      ' ', 'gi'),
    '</?(strong|em|u|s|code|mark|a|span|b|i|sub|sup|del|strike|font|small|big|img)(\s+[a-z_:][-a-z0-9_:.]*\s*=\s*("[^"]*"|''[^'']*''|[^\s"''<>=`]+))*\s*/?>',
    '', 'gi') AS "stripped"
  FROM "quiz_question_options"
) t
WHERE o."id" = t."id";

-- Matching questions become written answers. Options that an answer points to are kept.
DELETE FROM "quiz_question_options" o
USING "quiz_questions" q
WHERE o."questionId" = q."id" AND q."type" = 'MATCH'
  AND NOT EXISTS (SELECT 1 FROM "_QuizQuestionOptionToQuizSubmissionQuestion" s WHERE s."A" = o."id");

ALTER TYPE "QuizQuestionType" RENAME TO "QuizQuestionType_old";
CREATE TYPE "QuizQuestionType" AS ENUM ('TEXT', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE');
ALTER TABLE "quiz_questions" ALTER COLUMN "type" TYPE "QuizQuestionType"
  USING (CASE "type"::text WHEN 'MATCH' THEN 'TEXT' ELSE "type"::text END)::"QuizQuestionType";
DROP TYPE "QuizQuestionType_old";

-- True or false: two options that say so, in either order, become TRUE then FALSE, keeping their ids
-- and which one is correct. Any other question of that type becomes single choice, untouched.
CREATE TEMPORARY TABLE "aca004_true_false" AS
WITH words AS (
  SELECT o."id", o."questionId", lower(translate(o."option", 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) AS "word"
  FROM "quiz_question_options" o
  JOIN "quiz_questions" q ON q."id" = o."questionId" AND q."type" = 'TRUE_FALSE'
), pairs ("yes", "no") AS (
  VALUES ('verdadero', 'falso'), ('true', 'false'), ('v', 'f'), ('si', 'no'), ('cierto', 'falso')
)
SELECT t."questionId", t."id" AS "trueId", f."id" AS "falseId"
FROM pairs p
JOIN words t ON t."word" = p."yes"
JOIN words f ON f."word" = p."no" AND f."questionId" = t."questionId"
WHERE (SELECT COUNT(*) FROM words w WHERE w."questionId" = t."questionId") = 2;

UPDATE "quiz_question_options" o SET "option" = 'TRUE', "position" = 0
FROM "aca004_true_false" c WHERE o."id" = c."trueId";
UPDATE "quiz_question_options" o SET "option" = 'FALSE', "position" = 1
FROM "aca004_true_false" c WHERE o."id" = c."falseId";
UPDATE "quiz_questions" q SET "type" = 'SINGLE_CHOICE'
WHERE q."type" = 'TRUE_FALSE' AND NOT EXISTS (SELECT 1 FROM "aca004_true_false" c WHERE c."questionId" = q."id");

DROP TABLE "aca004_true_false";

-- Points: nothing for 0 or less, otherwise the nearest 0.5 between 0.5 and 100.
ALTER TABLE "quiz_questions" RENAME COLUMN "value" TO "points";
ALTER TABLE "quiz_questions" ALTER COLUMN "points" DROP NOT NULL;
UPDATE "quiz_questions" SET "points" = CASE
  WHEN "points" <= 0 THEN NULL
  ELSE LEAST(100, GREATEST(0.5, ROUND("points" * 2) / 2))
END;
ALTER TABLE "quiz_questions" ALTER COLUMN "points" TYPE DECIMAL(5,1);

ALTER TABLE "quiz_questions" DROP COLUMN "timeLimit";
ALTER TABLE "quizzes" ALTER COLUMN "details" SET DEFAULT '';

CREATE INDEX "quiz_questions_quizId_position_idx" ON "quiz_questions"("quizId", "position");
CREATE INDEX "quiz_question_options_questionId_position_idx" ON "quiz_question_options"("questionId", "position");
