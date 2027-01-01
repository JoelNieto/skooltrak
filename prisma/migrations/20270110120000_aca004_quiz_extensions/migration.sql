-- ACA-004-S09: more time or another chance for one student, and the attempt that a later one replaced.
-- Nothing is removed.

-- AlterTable
ALTER TABLE "quiz_attempts" ADD COLUMN     "supersededAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "quiz_extensions" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "closesAt" TIMESTAMP(3),
    "extraMinutes" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quiz_extensions_scheduleId_idx" ON "quiz_extensions"("scheduleId");

-- CreateIndex
CREATE INDEX "quiz_extensions_studentId_idx" ON "quiz_extensions"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_extensions_quizId_studentId_number_key" ON "quiz_extensions"("quizId", "studentId", "number");

-- AddForeignKey
ALTER TABLE "quiz_extensions" ADD CONSTRAINT "quiz_extensions_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_extensions" ADD CONSTRAINT "quiz_extensions_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "quiz_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_extensions" ADD CONSTRAINT "quiz_extensions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_extensions" ADD CONSTRAINT "quiz_extensions_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
