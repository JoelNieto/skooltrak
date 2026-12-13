-- STO-001-S08: buy for a child, with delivery per child.

-- BR .12: a guardian's cart line always has a child, and old lines don't. Carts are short-lived, so those lines go;
-- lines of teachers and staff (who are not linked as a guardian) stay as "Para mí".
DELETE FROM "store_cart_items" WHERE "userId" IN (SELECT "userId" FROM "parents" WHERE "userId" IS NOT NULL);

-- AlterTable
ALTER TABLE "store_cart_items" ADD COLUMN "studentId" TEXT;

-- AlterTable
ALTER TABLE "store_orders" ADD COLUMN "studentId" TEXT,
ADD COLUMN "classGroupName" TEXT;

-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN "classroomDeliveryEnabled" BOOLEAN NOT NULL DEFAULT false;

-- DropIndex
DROP INDEX "store_cart_items_userId_variantId_key";

-- CreateIndex
CREATE INDEX "store_cart_items_studentId_idx" ON "store_cart_items"("studentId");

-- AddForeignKey
ALTER TABLE "store_cart_items" ADD CONSTRAINT "store_cart_items_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A line is unique per user, size and child; and per user and size when there is no child (a plain composite unique
-- treats NULLs as different, so it would allow duplicates). Prisma can't declare partial unique indexes, so they live
-- only here; `migrate diff` ignores them.
CREATE UNIQUE INDEX "store_cart_items_user_variant_student_key" ON "store_cart_items"("userId", "variantId", "studentId") WHERE "studentId" IS NOT NULL;
CREATE UNIQUE INDEX "store_cart_items_user_variant_nostudent_key" ON "store_cart_items"("userId", "variantId") WHERE "studentId" IS NULL;
