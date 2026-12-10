-- CreateEnum
CREATE TYPE "StoreStatus" AS ENUM ('OFF', 'DRAFT', 'OPEN', 'PAUSED');

-- CreateTable
CREATE TABLE "store_settings" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "status" "StoreStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "store_settings_schoolId_key" ON "store_settings"("schoolId");

-- AddForeignKey
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- STO-001 Q1: stores that already sell keep selling. A school with a store link (slug) and at least one
-- active product gets an OPEN store; every other school gets no row, so its store is OFF.
INSERT INTO "store_settings" ("id", "schoolId", "status", "createdAt", "updatedAt")
SELECT 'sto_' || md5(s."id"), s."id", 'OPEN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "schools" s
WHERE s."slug" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "store_products" p WHERE p."schoolId" = s."id" AND p."active" = true);
