-- ACA-004-S07: whether a quiz counts for the grade, with its category and period, and the gradebook
-- column a quiz fills. Nothing is removed.

-- AlterTable
ALTER TABLE "grades" ADD COLUMN     "quizId" TEXT;

-- AlterTable
ALTER TABLE "quizzes" ADD COLUMN     "bucketId" TEXT,
ADD COLUMN     "counts" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "periodId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "grades_quizId_key" ON "grades"("quizId");

-- CreateIndex
CREATE INDEX "quizzes_bucketId_idx" ON "quizzes"("bucketId");

-- CreateIndex
CREATE INDEX "quizzes_periodId_idx" ON "quizzes"("periodId");

-- A column takes its scores from an assignment or from a quiz, never both.
ALTER TABLE "grades" ADD CONSTRAINT "grades_assignment_or_quiz_check" CHECK ("assignmentId" IS NULL OR "quizId" IS NULL);

-- AddForeignKey
ALTER TABLE "grades" ADD CONSTRAINT "grades_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_bucketId_fkey" FOREIGN KEY ("bucketId") REFERENCES "grade_buckets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE SET NULL ON UPDATE CASCADE;
