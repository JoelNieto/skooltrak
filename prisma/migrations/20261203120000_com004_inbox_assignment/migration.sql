-- COM-004-S03: assigning school inbox conversations, with their history.
-- CreateEnum
CREATE TYPE "DirectInboxEventType" AS ENUM ('ASSIGNED', 'UNASSIGNED');

-- AlterTable
ALTER TABLE "direct_conversations" ADD COLUMN "assigneeUserId" TEXT;

-- CreateTable
CREATE TABLE "direct_inbox_events" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "type" "DirectInboxEventType" NOT NULL,
    "actorId" TEXT,
    "assigneeUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direct_inbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "direct_conversations_assigneeUserId_idx" ON "direct_conversations"("assigneeUserId");
CREATE INDEX "direct_inbox_events_conversationId_createdAt_idx" ON "direct_inbox_events"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_assigneeUserId_fkey" FOREIGN KEY ("assigneeUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "direct_inbox_events" ADD CONSTRAINT "direct_inbox_events_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "direct_inbox_events" ADD CONSTRAINT "direct_inbox_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "direct_inbox_events" ADD CONSTRAINT "direct_inbox_events_assigneeUserId_fkey" FOREIGN KEY ("assigneeUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
