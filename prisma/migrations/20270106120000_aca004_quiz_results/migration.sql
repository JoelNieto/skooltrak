-- ACA-004-S05: the score of an attempt and of each answer, the publishing of a group’s results, and
-- the choice of showing the right answers. Attempts handed in before are graded by the application.

-- AlterTable
ALTER TABLE "quiz_answers" ADD COLUMN     "points" DECIMAL(5,1);

-- AlterTable
ALTER TABLE "quiz_attempts" ADD COLUMN     "gradedAt" TIMESTAMP(3),
ADD COLUMN     "score" DECIMAL(6,1);

-- AlterTable
ALTER TABLE "quiz_schedules" ADD COLUMN     "resultsPublishedAt" TIMESTAMP(3),
ADD COLUMN     "resultsPublishedById" TEXT;

-- AlterTable
ALTER TABLE "quizzes" ADD COLUMN     "showAnswers" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "quiz_attempts_gradedAt_submittedAt_idx" ON "quiz_attempts"("gradedAt", "submittedAt");

-- AddForeignKey
ALTER TABLE "quiz_schedules" ADD CONSTRAINT "quiz_schedules_resultsPublishedById_fkey" FOREIGN KEY ("resultsPublishedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

