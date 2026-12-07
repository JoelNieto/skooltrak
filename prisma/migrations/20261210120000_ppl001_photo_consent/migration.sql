-- PPL-001-S04: image consent of students. No backfill: a student without a row is PENDING.
-- CreateEnum
CREATE TYPE "PhotoConsentStatus" AS ENUM ('GRANTED', 'DENIED', 'PENDING');

-- CreateTable
CREATE TABLE "student_photo_consents" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "PhotoConsentStatus" NOT NULL,
    "grantedByParentId" TEXT,
    "grantedAt" TIMESTAMP(3),
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_photo_consents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "student_photo_consents_studentId_key" ON "student_photo_consents"("studentId");

-- AddForeignKey
ALTER TABLE "student_photo_consents" ADD CONSTRAINT "student_photo_consents_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_photo_consents" ADD CONSTRAINT "student_photo_consents_grantedByParentId_fkey" FOREIGN KEY ("grantedByParentId") REFERENCES "parents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_photo_consents" ADD CONSTRAINT "student_photo_consents_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

