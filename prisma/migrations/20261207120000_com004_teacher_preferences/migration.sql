-- COM-004-S07: teachers choose whether parents may start conversations with them, and show office hours.
-- AlterTable
ALTER TABLE "teachers" ADD COLUMN "acceptsParentMessages" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "officeHours" TEXT;
