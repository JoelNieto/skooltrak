-- CreateEnum
CREATE TYPE "StoreDeliveryMethod" AS ENUM ('PICKUP', 'CLASSROOM', 'DIGITAL');

-- CreateEnum
CREATE TYPE "StorePaymentMethod" AS ENUM ('FAMILY_ACCOUNT', 'CARD', 'COUNTER');

-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "orderSequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable: number and pickupCode start nullable so existing orders can be backfilled
ALTER TABLE "store_orders" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" TEXT,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "deliveredById" TEXT,
ADD COLUMN     "deliveryMethod" "StoreDeliveryMethod" NOT NULL DEFAULT 'PICKUP',
ADD COLUMN     "number" INTEGER,
ADD COLUMN     "paymentMethod" "StorePaymentMethod" NOT NULL DEFAULT 'CARD',
ADD COLUMN     "pickupCode" TEXT,
ADD COLUMN     "readyAt" TIMESTAMP(3);

-- STO-001-S04 Q1: existing orders get consecutive numbers per school in creation order (PICKUP and CARD are the
-- column defaults) and a random 4-digit pickup code each.
UPDATE "store_orders" o
SET "number" = n."rn",
    "pickupCode" = lpad(floor(random() * 10000)::int::text, 4, '0')
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "schoolId" ORDER BY "createdAt", "id") AS "rn"
  FROM "store_orders"
) n
WHERE o."id" = n."id";

-- A school with orders but no StoreSettings row gets an OFF row to keep its sequence.
INSERT INTO "store_settings" ("id", "schoolId", "status", "createdAt", "updatedAt")
SELECT 'sto_' || md5(o."schoolId"), o."schoolId", 'OFF', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "schoolId" FROM "store_orders") o
WHERE NOT EXISTS (SELECT 1 FROM "store_settings" ss WHERE ss."schoolId" = o."schoolId");

-- Each school's sequence is its highest number.
UPDATE "store_settings" ss
SET "orderSequence" = m."maxNumber"
FROM (SELECT "schoolId", max("number") AS "maxNumber" FROM "store_orders" GROUP BY "schoolId") m
WHERE ss."schoolId" = m."schoolId";

-- AlterTable
ALTER TABLE "store_orders" ALTER COLUMN "number" SET NOT NULL,
ALTER COLUMN "pickupCode" SET NOT NULL;

-- CreateIndex
CREATE INDEX "store_orders_schoolId_status_createdAt_idx" ON "store_orders"("schoolId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "store_orders_schoolId_number_key" ON "store_orders"("schoolId", "number");

-- AddForeignKey
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_deliveredById_fkey" FOREIGN KEY ("deliveredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
