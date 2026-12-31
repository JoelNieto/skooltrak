-- ACA-004-S06: who graded an answer by hand and the comment, the changes to the points of an answer,
-- and an index to grade a question again when its answer key is corrected. Nothing is removed.

-- AlterTable
ALTER TABLE "quiz_answers" ADD COLUMN     "comment" TEXT,
ADD COLUMN     "gradedAt" TIMESTAMP(3),
ADD COLUMN     "gradedById" TEXT;

-- CreateTable
CREATE TABLE "quiz_score_revisions" (
    "id" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "previous" DECIMAL(5,1),
    "points" DECIMAL(5,1) NOT NULL,
    "reason" TEXT,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_score_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quiz_score_revisions_answerId_idx" ON "quiz_score_revisions"("answerId");

-- CreateIndex
CREATE INDEX "quiz_answers_questionId_idx" ON "quiz_answers"("questionId");

-- AddForeignKey
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_score_revisions" ADD CONSTRAINT "quiz_score_revisions_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "quiz_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_score_revisions" ADD CONSTRAINT "quiz_score_revisions_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

