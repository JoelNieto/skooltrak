-- COM-004-S06: school inbox categories.
-- AlterEnum
ALTER TYPE "DirectInboxEventType" ADD VALUE 'CATEGORY_CHANGED';

-- AlterTable
ALTER TABLE "direct_conversations" ADD COLUMN "categoryId" TEXT;
ALTER TABLE "direct_inbox_events" ADD COLUMN "categoryId" TEXT;

-- CreateTable
CREATE TABLE "school_inbox_categories" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "defaultAssigneeUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_inbox_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "school_inbox_categories_schoolId_position_idx" ON "school_inbox_categories"("schoolId", "position");
CREATE UNIQUE INDEX "school_inbox_categories_schoolId_name_key" ON "school_inbox_categories"("schoolId", "name");

-- AddForeignKey
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "school_inbox_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "direct_inbox_events" ADD CONSTRAINT "direct_inbox_events_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "school_inbox_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "school_inbox_categories" ADD CONSTRAINT "school_inbox_categories_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_inbox_categories" ADD CONSTRAINT "school_inbox_categories_defaultAssigneeUserId_fkey" FOREIGN KEY ("defaultAssigneeUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
