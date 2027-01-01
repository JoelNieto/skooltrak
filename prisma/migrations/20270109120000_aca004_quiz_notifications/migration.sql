-- ACA-004-S08: the quiz schedule a notification is about, so that it goes with the schedule. Nothing is
-- removed.

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "quizScheduleId" TEXT;

-- CreateIndex
CREATE INDEX "notifications_quizScheduleId_idx" ON "notifications"("quizScheduleId");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_quizScheduleId_fkey" FOREIGN KEY ("quizScheduleId") REFERENCES "quiz_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
