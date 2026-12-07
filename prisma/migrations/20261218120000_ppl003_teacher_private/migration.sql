-- PPL-003-S01: a teacher's personal details move to `teacher_private` (BR .5, .6).

-- CreateTable
CREATE TABLE "teacher_private" (
    "teacherId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "birthDate" TIMESTAMP(3) NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "phoneNumber" TEXT NOT NULL DEFAULT '',
    "personalEmail" TEXT NOT NULL DEFAULT '',
    "shareBirthday" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teacher_private_pkey" PRIMARY KEY ("teacherId")
);

-- CreateIndex
CREATE INDEX "teacher_private_documentId_idx" ON "teacher_private"("documentId");

-- AddForeignKey
ALTER TABLE "teacher_private" ADD CONSTRAINT "teacher_private_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy: every teacher gets exactly one row, with the five columns as they are (empty values included)
-- and nobody sharing a birthday until they opt in.
INSERT INTO "teacher_private" ("teacherId", "documentId", "birthDate", "address", "phoneNumber", "personalEmail", "shareBirthday", "createdAt", "updatedAt")
SELECT "id", "documentId", "birthDate", "address", "phoneNumber", "personalEmail", false, "createdAt", "updatedAt"
FROM "teachers";

-- AlterTable: only now, after the copy.
ALTER TABLE "teachers" DROP COLUMN "address",
DROP COLUMN "birthDate",
DROP COLUMN "documentId",
DROP COLUMN "personalEmail",
DROP COLUMN "phoneNumber";
