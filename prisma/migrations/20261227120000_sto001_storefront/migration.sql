-- STO-001-S07: storefront browse. NotificationType is a plain string column, so STORE_REOPENED needs no enum change.

-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN "useSchoolBranding" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "store_reopen_subscriptions" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_reopen_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_reopen_subscriptions_userId_idx" ON "store_reopen_subscriptions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "store_reopen_subscriptions_schoolId_userId_key" ON "store_reopen_subscriptions"("schoolId", "userId");

-- AddForeignKey
ALTER TABLE "store_reopen_subscriptions" ADD CONSTRAINT "store_reopen_subscriptions_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_reopen_subscriptions" ADD CONSTRAINT "store_reopen_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
