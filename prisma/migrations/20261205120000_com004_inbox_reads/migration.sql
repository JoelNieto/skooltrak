-- COM-004-S05: per-handler read state of school inbox conversations.
-- CreateTable
CREATE TABLE "direct_inbox_reads" (
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "direct_inbox_reads_pkey" PRIMARY KEY ("conversationId","userId")
);

-- CreateIndex
CREATE INDEX "direct_inbox_reads_userId_idx" ON "direct_inbox_reads"("userId");

-- AddForeignKey
ALTER TABLE "direct_inbox_reads" ADD CONSTRAINT "direct_inbox_reads_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "direct_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "direct_inbox_reads" ADD CONSTRAINT "direct_inbox_reads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
