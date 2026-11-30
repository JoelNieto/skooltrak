-- COM-004-S02: the school inbox (Personal de la escuela).
-- CreateEnum
CREATE TYPE "DirectConversationKind" AS ENUM ('TEACHER', 'SCHOOL_INBOX');

-- AlterTable: an inbox conversation has no single staff participant.
ALTER TABLE "direct_conversations" ADD COLUMN "kind" "DirectConversationKind" NOT NULL DEFAULT 'TEACHER',
ADD COLUMN "schoolId" TEXT,
ADD COLUMN "subject" TEXT,
ALTER COLUMN "staffUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "school_inbox_handlers" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_inbox_handlers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "direct_conversations_schoolId_kind_lastMessageAt_idx" ON "direct_conversations"("schoolId", "kind", "lastMessageAt");
CREATE UNIQUE INDEX "school_inbox_handlers_schoolId_userId_key" ON "school_inbox_handlers"("schoolId", "userId");
CREATE INDEX "school_inbox_handlers_userId_idx" ON "school_inbox_handlers"("userId");

-- AddForeignKey
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_inbox_handlers" ADD CONSTRAINT "school_inbox_handlers_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_inbox_handlers" ADD CONSTRAINT "school_inbox_handlers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_inbox_handlers" ADD CONSTRAINT "school_inbox_handlers_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
