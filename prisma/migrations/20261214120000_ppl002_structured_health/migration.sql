-- PPL-002-S04: structured health record (blood type, medications, emergency plan) and its allergy/condition items.

-- CreateEnum
CREATE TYPE "HealthItemKind" AS ENUM ('ALLERGY', 'CONDITION');

-- CreateEnum
CREATE TYPE "HealthSeverity" AS ENUM ('LEVE', 'MODERADA', 'SEVERA');

-- CreateTable
CREATE TABLE "student_health" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "bloodType" TEXT NOT NULL DEFAULT '',
    "medications" TEXT NOT NULL DEFAULT '',
    "emergencyPlanKey" TEXT,
    "emergencyPlanName" TEXT,
    "emergencyPlanMime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_health_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_health_items" (
    "id" TEXT NOT NULL,
    "healthId" TEXT NOT NULL,
    "kind" "HealthItemKind" NOT NULL,
    "name" TEXT NOT NULL,
    "severity" "HealthSeverity" NOT NULL,
    "showInClassroom" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_health_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "student_health_studentId_key" ON "student_health"("studentId");

-- CreateIndex
CREATE INDEX "student_health_items_healthId_position_idx" ON "student_health_items"("healthId", "position");

-- AddForeignKey
ALTER TABLE "student_health" ADD CONSTRAINT "student_health_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_health_items" ADD CONSTRAINT "student_health_items_healthId_fkey" FOREIGN KEY ("healthId") REFERENCES "student_health"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: a record for each student with any old health text. The old bloodType is copied; the old
-- allergies become one Alergia item (Moderada, shown in the classroom) and the old medicalNotes one Condición
-- item (Moderada, not shown in the classroom). The school reviews both (decided 2026-12-07).
INSERT INTO "student_health" ("id", "studentId", "bloodType", "medications", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", btrim("bloodType"), '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "students"
WHERE btrim("bloodType") <> '' OR btrim("allergies") <> '' OR btrim("medicalNotes") <> '';

INSERT INTO "student_health_items" ("id", "healthId", "kind", "name", "severity", "showInClassroom", "position", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, h."id", 'ALLERGY', btrim(s."allergies"), 'MODERADA', true, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "students" s
JOIN "student_health" h ON h."studentId" = s."id"
WHERE btrim(s."allergies") <> '';

INSERT INTO "student_health_items" ("id", "healthId", "kind", "name", "severity", "showInClassroom", "position", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, h."id", 'CONDITION', btrim(s."medicalNotes"), 'MODERADA', false,
       CASE WHEN btrim(s."allergies") <> '' THEN 1 ELSE 0 END, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "students" s
JOIN "student_health" h ON h."studentId" = s."id"
WHERE btrim(s."medicalNotes") <> '';

-- "students"."bloodType" / "allergies" / "medicalNotes" stay for now but are no longer read or written;
-- a later migration drops them.
