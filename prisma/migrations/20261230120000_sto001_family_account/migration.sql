-- STO-001-S09: charge a store order to the family account.

-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN "chargeToAccountEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "charges" ADD COLUMN "storeOrderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "charges_storeOrderId_key" ON "charges"("storeOrderId");

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "store_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
