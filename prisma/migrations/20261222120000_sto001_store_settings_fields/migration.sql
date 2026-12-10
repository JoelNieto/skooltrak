-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "cardEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "name" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "openedAt" TIMESTAMP(3),
ADD COLUMN     "pauseMessage" TEXT,
ADD COLUMN     "pickupEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pickupHours" TEXT,
ADD COLUMN     "pickupLocation" TEXT,
ADD COLUMN     "reopensAt" TIMESTAMP(3);

-- STO-001-S02 backfill: the stores S01 migrated as OPEN get the default name ("Tienda " + shortName, or the
-- school's name when it has no shortName) and count as opened when the row was created.
UPDATE "store_settings" ss
SET "name" = CASE
      WHEN btrim(s."shortName") <> '' THEN 'Tienda ' || btrim(s."shortName")
      ELSE s."name"
    END,
    "openedAt" = CASE WHEN ss."status" = 'OPEN' THEN ss."createdAt" ELSE NULL END
FROM "schools" s
WHERE s."id" = ss."schoolId" AND ss."name" = '';
