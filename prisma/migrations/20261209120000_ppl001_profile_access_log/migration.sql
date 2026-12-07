-- PPL-001-S02: append-only log of sensitive profile reads.
-- CreateEnum
CREATE TYPE "ProfileSubjectType" AS ENUM ('STUDENT', 'TEACHER');

-- CreateTable
CREATE TABLE "profile_access_logs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subjectType" "ProfileSubjectType" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profile_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "profile_access_logs_organizationId_subjectType_subjectId_cr_idx" ON "profile_access_logs"("organizationId", "subjectType", "subjectId", "createdAt");

-- AddForeignKey
ALTER TABLE "profile_access_logs" ADD CONSTRAINT "profile_access_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_access_logs" ADD CONSTRAINT "profile_access_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
