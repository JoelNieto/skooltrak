-- ASM-002-S02: closing and reopening a school's period.
-- CreateEnum
CREATE TYPE "PeriodClosureAction" AS ENUM ('CLOSE', 'REOPEN');

-- CreateTable
CREATE TABLE "school_period_closures" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedById" TEXT,

    CONSTRAINT "school_period_closures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "period_closure_events" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "action" "PeriodClosureAction" NOT NULL,
    "reason" TEXT,
    "byId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "period_closure_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "school_period_closures_schoolId_periodId_key" ON "school_period_closures"("schoolId", "periodId");

-- CreateIndex
CREATE INDEX "period_closure_events_schoolId_periodId_createdAt_idx" ON "period_closure_events"("schoolId", "periodId", "createdAt");

-- AddForeignKey
ALTER TABLE "school_period_closures" ADD CONSTRAINT "school_period_closures_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_period_closures" ADD CONSTRAINT "school_period_closures_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_period_closures" ADD CONSTRAINT "school_period_closures_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_closure_events" ADD CONSTRAINT "period_closure_events_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_closure_events" ADD CONSTRAINT "period_closure_events_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_closure_events" ADD CONSTRAINT "period_closure_events_byId_fkey" FOREIGN KEY ("byId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
