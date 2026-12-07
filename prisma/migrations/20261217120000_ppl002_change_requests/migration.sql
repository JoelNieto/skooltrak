-- PPL-002-S07: guardian change requests (FR .13, BR .6).
-- CreateEnum
CREATE TYPE "StudentChangeSection" AS ENUM ('PERSONAL', 'HOUSEHOLD', 'EMERGENCY_CONTACTS', 'HEALTH');

-- CreateEnum
CREATE TYPE "StudentChangeRequestStatus" AS ENUM ('OPEN', 'APPLIED', 'REJECTED', 'REPLACED');

-- CreateTable
CREATE TABLE "student_change_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "section" "StudentChangeSection" NOT NULL,
    "status" "StudentChangeRequestStatus" NOT NULL DEFAULT 'OPEN',
    "payload" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,
    "note" TEXT,
    "reason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_change_requests_organizationId_status_createdAt_idx" ON "student_change_requests"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "student_change_requests_studentId_parentId_section_status_idx" ON "student_change_requests"("studentId", "parentId", "section", "status");

-- AddForeignKey
ALTER TABLE "student_change_requests" ADD CONSTRAINT "student_change_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_change_requests" ADD CONSTRAINT "student_change_requests_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_change_requests" ADD CONSTRAINT "student_change_requests_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "parents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_change_requests" ADD CONSTRAINT "student_change_requests_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One OPEN request per student, section and guardian (a newer request first moves the open one to REPLACED).
-- Prisma can't declare a partial unique index, so it lives only here; `migrate diff` ignores it.
CREATE UNIQUE INDEX "student_change_requests_open_key" ON "student_change_requests"("studentId", "parentId", "section") WHERE "status" = 'OPEN';
