import { PrismaClient } from '@generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import { nextAssignmentKey } from './assignment-key';

/**
 * Concurrency check against a real Postgres (BR-ACA-003.2, @FR-ACA-003.1). Runs only when
 * ASSIGNMENT_KEY_TEST_DATABASE_URL points at a migrated database whose name contains "e2e" or
 * "test"; the suite is skipped otherwise.
 */
const url = process.env['ASSIGNMENT_KEY_TEST_DATABASE_URL'];
const safe = !!url && /e2e|test/i.test(url);
const describeDb = safe ? describe : describe.skip;

describeDb('nextAssignmentKey against Postgres', () => {
  let prisma: PrismaClient;
  const schoolId = `key-test-${Date.now()}`;

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });

  afterAll(async () => {
    await prisma.$executeRaw`DELETE FROM "assignment_key_sequences" WHERE "schoolId" = ${schoolId}`;
    await prisma.$disconnect();
  });

  it('gives concurrent transactions distinct consecutive keys', async () => {
    // The foreign key to schools is bypassed by running each transaction with replication role replica.
    const create = () =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
        return nextAssignmentKey(tx, schoolId, 'MAT7');
      });
    const results = await Promise.all(Array.from({ length: 10 }, create));
    const numbers = results.map((r) => r.keyNumber).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(results.map((r) => r.key)).size).toBe(10);
  });
});
