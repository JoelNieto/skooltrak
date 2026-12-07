-- PPL-002-S03: emergency contacts as an ordered list (1-5 per student, BR .5).

-- CreateTable
CREATE TABLE "emergency_contacts" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "emergency_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "emergency_contacts_studentId_priority_key" ON "emergency_contacts"("studentId", "priority");

-- AddForeignKey
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "emergency_contacts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: each student's single contact (a name or a phone present) becomes priority 1, with no relationship.
INSERT INTO "emergency_contacts" ("id", "studentId", "name", "relationship", "phone", "priority", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", btrim("emergencyContactName"), '', btrim("emergencyContactPhone"), 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "students"
WHERE btrim("emergencyContactName") <> '' OR btrim("emergencyContactPhone") <> '';

-- "students"."emergencyContactName" / "emergencyContactPhone" stay for now but are no longer read or written;
-- a later migration drops them.
