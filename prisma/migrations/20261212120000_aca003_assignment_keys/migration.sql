-- ACA-003-S01: assignment keys `{PREFIX}-{n}` (BR .1-.5).
-- The prefix is the course's code, accents dropped, upper case, letters and digits only; `T` when nothing is left.
-- The SQL below must match keyPrefix() in apps/dashboard-backend/src/app/assignments/assignment-key.ts.

-- AlterTable: nullable until the backfill has run.
ALTER TABLE "assignments" ADD COLUMN "key" TEXT,
ADD COLUMN "keyNumber" INTEGER;

-- CreateTable
CREATE TABLE "assignment_key_sequences" (
    "schoolId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "assignment_key_sequences_pkey" PRIMARY KEY ("schoolId","prefix")
);

-- AddForeignKey
ALTER TABLE "assignment_key_sequences" ADD CONSTRAINT "assignment_key_sequences_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill (BR .4): per school and prefix, in createdAt (then id) order.
WITH prefixed AS (
    SELECT
        a."id",
        a."schoolId",
        a."createdAt",
        COALESCE(
            NULLIF(
                regexp_replace(
                    upper(translate(
                        c."code",
                        'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
                        'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC'
                    )),
                    '[^A-Z0-9]', '', 'g'
                ),
                ''
            ),
            'T'
        ) AS "prefix"
    FROM "assignments" a
    JOIN "courses" c ON c."id" = a."courseId"
),
numbered AS (
    SELECT
        "id",
        "prefix",
        row_number() OVER (PARTITION BY "schoolId", "prefix" ORDER BY "createdAt", "id") AS "n"
    FROM prefixed
)
UPDATE "assignments" a
SET "key" = numbered."prefix" || '-' || numbered."n",
    "keyNumber" = numbered."n"
FROM numbered
WHERE a."id" = numbered."id";

-- Seed each sequence with the highest number given.
INSERT INTO "assignment_key_sequences" ("schoolId", "prefix", "last")
SELECT "schoolId", regexp_replace("key", '-[0-9]+$', ''), max("keyNumber")
FROM "assignments"
GROUP BY "schoolId", regexp_replace("key", '-[0-9]+$', '');

-- Keys are mandatory from now on.
ALTER TABLE "assignments" ALTER COLUMN "key" SET NOT NULL,
ALTER COLUMN "keyNumber" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "assignments_schoolId_key_key" ON "assignments"("schoolId", "key");
