-- PPL-002-S02: preferred name, student code (per-organization sequence), enrollment date, optional middle name / maternal surname / phone.

-- CreateTable
CREATE TABLE "student_code_sequences" (
    "organizationId" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "student_code_sequences_pkey" PRIMARY KEY ("organizationId")
);

-- AddForeignKey
ALTER TABLE "student_code_sequences" ADD CONSTRAINT "student_code_sequences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: the code is added nullable, backfilled, then made required.
ALTER TABLE "students" ADD COLUMN "preferredName" TEXT,
ADD COLUMN "studentCode" TEXT,
ADD COLUMN "enrolledAt" TIMESTAMP(3),
ALTER COLUMN "middleName" DROP NOT NULL,
ALTER COLUMN "motherName" DROP NOT NULL,
ALTER COLUMN "phone" DROP NOT NULL;

-- Backfill: per organization in creation order (id breaks ties); the year is the one the student was created in.
-- The number is at least 4 digits ("ALU-2026-0001"), longer only past 9999.
UPDATE "students" s
SET "studentCode" = 'ALU-' || EXTRACT(YEAR FROM s."createdAt")::int::text || '-'
  || repeat('0', GREATEST(4 - length(n.seq::text), 0)) || n.seq::text
FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "organizationId" ORDER BY "createdAt", "id") AS seq
    FROM "students"
) n
WHERE n."id" = s."id";

-- Each organization's sequence continues after its existing students.
INSERT INTO "student_code_sequences" ("organizationId", "lastValue")
SELECT "organizationId", COUNT(*)::int
FROM "students"
GROUP BY "organizationId";

-- AlterTable
ALTER TABLE "students" ALTER COLUMN "studentCode" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "students_organizationId_studentCode_key" ON "students"("organizationId", "studentCode");
