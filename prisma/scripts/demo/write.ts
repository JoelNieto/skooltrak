/**
 * Writes the simulated world in dependency order, and removes it again.
 */
import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import { ORG_SLUG } from './fixtures';
import { JOIN_TABLES, TABLES, type World } from './world';

const CHUNK = 2000;

export async function writeWorld(prisma: PrismaClient, world: World, log: (line: string) => void): Promise<void> {
  for (const table of TABLES) {
    const rows = world.rows.get(table)!;
    if (!rows.length) continue;
    const delegate = (prisma as unknown as Record<string, { createMany(args: { data: unknown[] }): Promise<{ count: number }> }>)[table];
    for (let i = 0; i < rows.length; i += CHUNK) {
      await delegate.createMany({ data: rows.slice(i, i + CHUNK) });
    }
    log(`  ${table.padEnd(28)} ${rows.length.toLocaleString('en-US').padStart(8)}`);
  }
  for (const table of JOIN_TABLES) {
    const pairs = world.joins.get(table)!;
    for (let i = 0; i < pairs.length; i += CHUNK) {
      const values = Prisma.join(pairs.slice(i, i + CHUNK).map(([a, b]) => Prisma.sql`(${a}, ${b})`));
      await prisma.$executeRaw`INSERT INTO ${Prisma.raw(`"${table}"`)} ("A", "B") VALUES ${values} ON CONFLICT DO NOTHING`;
    }
    if (pairs.length) log(`  ${table.padEnd(28)} ${pairs.length.toLocaleString('en-US').padStart(8)}`);
  }
}

export async function findDemoOrg(prisma: PrismaClient) {
  return prisma.organization.findUnique({ where: { slug: ORG_SLUG }, select: { id: true, name: true } });
}

/**
 * Deletes the demo organization and every user that belongs only to it. Users are collected first:
 * deleting the organization sets their `organizationId` to null instead of removing them.
 */
export async function removeDemo(prisma: PrismaClient, log: (line: string) => void): Promise<boolean> {
  const org = await findDemoOrg(prisma);
  if (!org) return false;
  const members = await prisma.member.findMany({ where: { organizationId: org.id }, select: { userId: true } });
  const userIds = members.map((m) => m.userId);
  // Users who also belong to another organization are kept (never the case for demo users).
  const shared = await prisma.member.findMany({ where: { userId: { in: userIds }, organizationId: { not: org.id } }, select: { userId: true } });
  const keep = new Set(shared.map((s) => s.userId));
  const doomed = userIds.filter((id) => !keep.has(id));

  await prisma.$transaction(
    async (tx) => {
      // Children of RESTRICT foreign keys go first; the organization's cascade removes the rest.
      const school = { schoolId: { in: (await tx.school.findMany({ where: { organizationId: org.id }, select: { id: true } })).map((s) => s.id) } };
      await tx.quizSubmissionQuestion.deleteMany({ where: { quizSubmission: { quiz: { organizationId: org.id } } } });
      await tx.quizSubmission.deleteMany({ where: { quiz: { organizationId: org.id } } });
      await tx.attendanceSession.deleteMany({ where: { organizationId: org.id } });
      await tx.directConversation.deleteMany({ where: { organizationId: org.id } });
      await tx.creditEntry.deleteMany({ where: { account: school } });
      await tx.paymentAllocation.deleteMany({ where: { payment: school } });
      await tx.payment.deleteMany({ where: school });
      await tx.charge.deleteMany({ where: school });
      await tx.storeOrderItem.deleteMany({ where: { order: school } });
      await tx.organization.delete({ where: { id: org.id } });
      await tx.notification.deleteMany({ where: { recipientId: { in: doomed } } });
      await tx.user.deleteMany({ where: { id: { in: doomed } } });
    },
    { timeout: 120_000 },
  );
  log(`Removed "${org.name}" and ${doomed.length} demo users.`);
  return true;
}
