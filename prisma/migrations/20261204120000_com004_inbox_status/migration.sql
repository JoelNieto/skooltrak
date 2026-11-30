-- COM-004-S04: resolving and reopening school inbox conversations.
-- AlterEnum
ALTER TYPE "DirectInboxEventType" ADD VALUE 'RESOLVED';
ALTER TYPE "DirectInboxEventType" ADD VALUE 'REOPENED';

-- CreateEnum
CREATE TYPE "DirectInboxStatus" AS ENUM ('OPEN', 'RESOLVED');

-- AlterTable
ALTER TABLE "direct_conversations" ADD COLUMN "status" "DirectInboxStatus" NOT NULL DEFAULT 'OPEN',
ADD COLUMN "resolvedAt" TIMESTAMP(3),
ADD COLUMN "resolvedById" TEXT;

-- AddForeignKey
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
