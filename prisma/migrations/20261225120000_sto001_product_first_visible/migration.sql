-- STO-001-S05 BR .18: when a product first became visible (the *Nuevo* badge).
-- AlterTable
ALTER TABLE "store_products" ADD COLUMN "firstVisibleAt" TIMESTAMP(3);

-- Backfill: products that are active today were visible since they were created.
UPDATE "store_products" SET "firstVisibleAt" = "createdAt" WHERE "active" = true;
