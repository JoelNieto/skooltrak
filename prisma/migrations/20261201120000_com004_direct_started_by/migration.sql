-- COM-004-S01: who opened a direct conversation (staff or the parent).
-- AlterTable
ALTER TABLE "direct_conversations" ADD COLUMN "startedById" TEXT;

-- Every conversation before COM-004 was started by staff (BR-COM-003.1).
UPDATE "direct_conversations" SET "startedById" = "staffUserId" WHERE "startedById" IS NULL;

-- AddForeignKey
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
