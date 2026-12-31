-- ACA-004-S04: how a quiz shows its questions (FR .23), and the attempts and answers that replace
-- the submissions, which no screen could fill (FRD section 5).

-- DropForeignKey
ALTER TABLE "_QuizQuestionOptionToQuizSubmissionQuestion" DROP CONSTRAINT "_QuizQuestionOptionToQuizSubmissionQuestion_A_fkey";

-- DropForeignKey
ALTER TABLE "_QuizQuestionOptionToQuizSubmissionQuestion" DROP CONSTRAINT "_QuizQuestionOptionToQuizSubmissionQuestion_B_fkey";

-- DropForeignKey
ALTER TABLE "quiz_submission_questions" DROP CONSTRAINT "quiz_submission_questions_quizQuestionId_fkey";

-- DropForeignKey
ALTER TABLE "quiz_submission_questions" DROP CONSTRAINT "quiz_submission_questions_quizSubmissionId_fkey";

-- DropForeignKey
ALTER TABLE "quiz_submissions" DROP CONSTRAINT "quiz_submissions_classGroupId_fkey";

-- DropForeignKey
ALTER TABLE "quiz_submissions" DROP CONSTRAINT "quiz_submissions_quizId_fkey";

-- DropForeignKey
ALTER TABLE "quiz_submissions" DROP CONSTRAINT "quiz_submissions_studentId_fkey";

-- AlterTable
ALTER TABLE "quizzes" ADD COLUMN     "oneAtATime" BOOLEAN NOT NULL DEFAULT false;

-- DropTable
DROP TABLE "_QuizQuestionOptionToQuizSubmissionQuestion";

-- DropTable
DROP TABLE "quiz_submission_questions";

-- DropTable
DROP TABLE "quiz_submissions";

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "autoSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_answers" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "text" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_QuizAnswerToQuizQuestionOption" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_QuizAnswerToQuizQuestionOption_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "quiz_attempts_submittedAt_deadlineAt_idx" ON "quiz_attempts"("submittedAt", "deadlineAt");

-- CreateIndex
CREATE INDEX "quiz_attempts_scheduleId_idx" ON "quiz_attempts"("scheduleId");

-- CreateIndex
CREATE INDEX "quiz_attempts_studentId_idx" ON "quiz_attempts"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempts_quizId_studentId_number_key" ON "quiz_attempts"("quizId", "studentId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_answers_attemptId_questionId_key" ON "quiz_answers"("attemptId", "questionId");

-- CreateIndex
CREATE INDEX "_QuizAnswerToQuizQuestionOption_B_index" ON "_QuizAnswerToQuizQuestionOption"("B");

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "quiz_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "quiz_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_QuizAnswerToQuizQuestionOption" ADD CONSTRAINT "_QuizAnswerToQuizQuestionOption_A_fkey" FOREIGN KEY ("A") REFERENCES "quiz_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_QuizAnswerToQuizQuestionOption" ADD CONSTRAINT "_QuizAnswerToQuizQuestionOption_B_fkey" FOREIGN KEY ("B") REFERENCES "quiz_question_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

