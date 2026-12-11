-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "notifyManagers" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "store_managers" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_managers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_managers_userId_idx" ON "store_managers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "store_managers_schoolId_userId_key" ON "store_managers"("schoolId", "userId");

-- AddForeignKey
ALTER TABLE "store_managers" ADD CONSTRAINT "store_managers_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_managers" ADD CONSTRAINT "store_managers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_managers" ADD CONSTRAINT "store_managers_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
