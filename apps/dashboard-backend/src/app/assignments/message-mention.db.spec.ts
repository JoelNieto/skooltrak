import { PrismaClient } from '@generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * The CHECK constraint of `message_mentions` (ACA-003-S02): exactly one message id is set. Runs only
 * when ASSIGNMENT_KEY_TEST_DATABASE_URL points at a migrated database whose name contains "e2e" or
 * "test"; skipped otherwise.
 */
const url = process.env['ASSIGNMENT_KEY_TEST_DATABASE_URL'];
const safe = !!url && /e2e|test/i.test(url);
const describeDb = safe ? describe : describe.skip;

describeDb('message_mentions constraint against Postgres', () => {
  let prisma: PrismaClient;
  const tag = `mm-test-${Date.now()}`;

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });

  afterAll(async () => {
    await prisma.$executeRaw`DELETE FROM "message_mentions" WHERE "key" = ${tag}`;
    await prisma.$disconnect();
  });

  // The foreign keys are bypassed with replication role replica; CHECK constraints still apply.
  const insert = (post: string | null, reply: string | null, direct: string | null) =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.$executeRaw`INSERT INTO "message_mentions" ("id", "key", "channelPostId", "channelReplyId", "directMessageId")
        VALUES (${`${tag}-${Math.random()}`}, ${tag}, ${post}, ${reply}, ${direct})`;
    });

  it('accepts a mention of exactly one message', async () => {
    await expect(insert('p1', null, null)).resolves.toBeUndefined();
    await expect(insert(null, 'r1', null)).resolves.toBeUndefined();
    await expect(insert(null, null, 'd1')).resolves.toBeUndefined();
  });

  it('refuses a mention of no message, or of two', async () => {
    await expect(insert(null, null, null)).rejects.toThrow();
    await expect(insert('p1', 'r1', null)).rejects.toThrow();
    await expect(insert('p1', 'r1', 'd1')).rejects.toThrow();
  });
});
