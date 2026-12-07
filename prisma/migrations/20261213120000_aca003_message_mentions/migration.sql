-- ACA-003-S02: assignment mentions in messages (FR .6, .7; BR .8-.10).
-- A mention is the key found in a message, resolved once as the author. `assignmentId` is cleared when
-- the assignment is deleted. Exactly one of the three message ids is set.

-- CreateTable
CREATE TABLE "message_mentions" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT,
    "key" TEXT NOT NULL,
    "channelPostId" TEXT,
    "channelReplyId" TEXT,
    "directMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_mentions_pkey" PRIMARY KEY ("id"),
    -- Prisma can't express this: a mention belongs to exactly one message.
    CONSTRAINT "message_mentions_one_message" CHECK (num_nonnulls("channelPostId", "channelReplyId", "directMessageId") = 1)
);

-- CreateIndex
CREATE INDEX "message_mentions_assignmentId_idx" ON "message_mentions"("assignmentId");

-- CreateIndex
CREATE INDEX "message_mentions_channelPostId_idx" ON "message_mentions"("channelPostId");

-- CreateIndex
CREATE INDEX "message_mentions_channelReplyId_idx" ON "message_mentions"("channelReplyId");

-- CreateIndex
CREATE INDEX "message_mentions_directMessageId_idx" ON "message_mentions"("directMessageId");

-- AddForeignKey
ALTER TABLE "message_mentions" ADD CONSTRAINT "message_mentions_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_mentions" ADD CONSTRAINT "message_mentions_channelPostId_fkey" FOREIGN KEY ("channelPostId") REFERENCES "channel_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_mentions" ADD CONSTRAINT "message_mentions_channelReplyId_fkey" FOREIGN KEY ("channelReplyId") REFERENCES "channel_replies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_mentions" ADD CONSTRAINT "message_mentions_directMessageId_fkey" FOREIGN KEY ("directMessageId") REFERENCES "direct_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
