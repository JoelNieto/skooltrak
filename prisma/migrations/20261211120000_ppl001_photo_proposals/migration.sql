-- PPL-001-S05: guardian photo proposals. One PENDING per guardian and child is enforced in code (BR .9).
-- CreateEnum
CREATE TYPE "PhotoProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "student_photo_proposals" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "photoKey" TEXT NOT NULL,
    "status" "PhotoProposalStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_photo_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_photo_proposals_organizationId_status_createdAt_idx" ON "student_photo_proposals"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "student_photo_proposals_studentId_parentId_status_idx" ON "student_photo_proposals"("studentId", "parentId", "status");

-- AddForeignKey
ALTER TABLE "student_photo_proposals" ADD CONSTRAINT "student_photo_proposals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_photo_proposals" ADD CONSTRAINT "student_photo_proposals_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_photo_proposals" ADD CONSTRAINT "student_photo_proposals_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "parents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_photo_proposals" ADD CONSTRAINT "student_photo_proposals_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

