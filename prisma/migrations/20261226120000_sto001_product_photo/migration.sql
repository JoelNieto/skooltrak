-- STO-001-S15: the uploaded photo of a product (object key); imageUrl stays as the legacy link.
-- AlterTable
ALTER TABLE "store_products" ADD COLUMN "imageKey" TEXT;
