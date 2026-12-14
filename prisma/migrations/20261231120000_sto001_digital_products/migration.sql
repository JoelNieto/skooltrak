-- STO-001-S10: digital products (event tickets) and their codes.

-- CreateEnum
CREATE TYPE "StoreFulfillment" AS ENUM ('PICKUP', 'DIGITAL');

-- AlterTable
ALTER TABLE "store_products" ADD COLUMN "fulfillment" "StoreFulfillment" NOT NULL DEFAULT 'PICKUP',
ADD COLUMN "eventAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "store_tickets" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_tickets_orderItemId_idx" ON "store_tickets"("orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "store_tickets_schoolId_code_key" ON "store_tickets"("schoolId", "code");

-- AddForeignKey
ALTER TABLE "store_tickets" ADD CONSTRAINT "store_tickets_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_tickets" ADD CONSTRAINT "store_tickets_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "store_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
