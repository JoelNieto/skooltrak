-- PPL-003-S03: title, education, employee code, hire date and the sectioned admin form.

-- Renames keep the data: about -> bio, memberSince -> hiredAt (BR .1, FR .7).
ALTER TABLE "teachers" RENAME COLUMN "about" TO "bio";
ALTER TABLE "teachers" RENAME COLUMN "memberSince" TO "hiredAt";

-- The middle and mother names become optional; existing empty strings stay as they are.
ALTER TABLE "teachers" ALTER COLUMN "middleName" DROP NOT NULL,
ALTER COLUMN "motherName" DROP NOT NULL;

-- New columns: both optional.
ALTER TABLE "teachers" ADD COLUMN "title" TEXT,
ADD COLUMN "employeeCode" TEXT;

-- BR .3: unique per organization. Teachers without a code don't collide (NULLs are distinct in a unique index).
CREATE UNIQUE INDEX "teachers_organizationId_employeeCode_key" ON "teachers"("organizationId", "employeeCode");

-- CreateTable
CREATE TABLE "teacher_education" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "degree" TEXT NOT NULL,
    "institution" TEXT NOT NULL DEFAULT '',
    "year" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_education_pkey" PRIMARY KEY ("id")
);

-- CreateTable: the report of bios cut to 280 characters, for the school to review.
CREATE TABLE "teacher_bio_truncations" (
    "teacherId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "original" TEXT NOT NULL,
    "truncatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_bio_truncations_pkey" PRIMARY KEY ("teacherId")
);

-- CreateIndex
CREATE INDEX "teacher_education_teacherId_position_idx" ON "teacher_education"("teacherId", "position");

-- CreateIndex
CREATE INDEX "teacher_bio_truncations_organizationId_idx" ON "teacher_bio_truncations"("organizationId");

-- AddForeignKey
ALTER TABLE "teacher_education" ADD CONSTRAINT "teacher_education_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_bio_truncations" ADD CONSTRAINT "teacher_bio_truncations_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- BR .1: a bio longer than 280 characters is cut to 280. The original text goes to the report first,
-- so nothing is lost: the school reads `teacher_bio_truncations`, rewrites the bios and deletes the rows.
INSERT INTO "teacher_bio_truncations" ("teacherId", "organizationId", "original")
SELECT "id", "organizationId", "bio" FROM "teachers" WHERE char_length("bio") > 280;

UPDATE "teachers" SET "bio" = left("bio", 280) WHERE char_length("bio") > 280;
