/**
 * Seeds a demo organization with a simulated 2026 school year (Primaria + Premedia, ~150
 * students): attendance, assignments and hand-ins, grades, quizzes, habit evaluations, channels,
 * parent–teacher conversations, the school inbox, family accounts with payments, and store orders.
 * Everything up to a cutoff ("now" by default) has happened; later work is not created yet.
 *
 * The same seed always produces the same year, so a reset and re-seed gives back the same people.
 * Edit names, stories and amounts in `demo/fixtures.ts`.
 *
 * Usage:
 *   DEMO_PASSWORD='...' bun run prisma/scripts/seed-demo.ts [--until=2026-11-30] [--fresh] [--yes]
 *   bun run prisma/scripts/seed-demo.ts --reset [--yes]
 *
 *   --until   Simulated "now": YYYY-MM-DD (2:00 p.m. that day) or YYYY-MM-DDTHH:mm, school time.
 *   --fresh   Remove an existing demo first, then seed.
 *   --reset   Only remove the demo organization, its users and its placeholder files.
 *   --yes     Required when DATABASE_URL is not a local database.
 *
 * Env: DATABASE_URL, DEMO_PASSWORD (shared by every demo login, ≥ 10 chars; never commit it),
 *      DEMO_EMAIL_DOMAIN (default demo.skooltrak.com; use a domain you control),
 *      CLOUDFLARE_R2_* (optional: uploads the placeholder hand-in files).
 *
 * Requires the roles seed (seed-roles-permissions.ts), which every deploy runs.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import 'dotenv/config';
import { PrismaClient } from '../../generated/prisma/client.js';
import { buildAttendance, buildCoursework, buildHabits, buildQuizzes, buildReminders } from './demo/academics';
import { at, localDay, localTime, termOf } from './demo/calendar';
import { buildChannels, buildDirect, buildInbox } from './demo/communication';
import type { Ctx } from './demo/context';
import { preparePlaceholders, removePlaceholders } from './demo/files';
import { buildFinance, buildStore } from './demo/finance';
import { ORGANIZATION, SCHOOL, TERMS, YEAR_END } from './demo/fixtures';
import { Rng } from './demo/rng';
import { buildFamilies, buildGroupsAndCourses, buildStaff, buildStructure } from './demo/school';
import { World } from './demo/world';
import { findDemoOrg, removeDemo, writeWorld } from './demo/write';

const ROLES = ['ORG_ADMIN', 'STAFF', 'TEACHER', 'STUDENT', 'PARENT'];
const SEED = 2026;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const log = (line = '') => console.log(line);

function parseCutoff(): Date {
  const raw = option('until');
  let cutoff = new Date();
  if (raw) {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/);
    if (!m) throw new Error(`--until must be YYYY-MM-DD or YYYY-MM-DDTHH:mm, got "${raw}"`);
    cutoff = at(m[1], m[2] ?? '14:00');
  }
  const first = at(TERMS[0].start, '12:00');
  if (cutoff < first) throw new Error(`The simulated year starts on ${TERMS[0].start}; pick a later --until.`);
  const last = at(YEAR_END, '18:00');
  return cutoff > last ? last : cutoff;
}

function assertTarget(url: string): void {
  const host = new URL(url).hostname;
  const local = ['localhost', '127.0.0.1', '::1', 'postgres', 'db'].includes(host);
  log(`Database: ${host}${local ? ' (local)' : ''}`);
  if (!local && !flag('yes')) {
    throw new Error('DATABASE_URL is not a local database. Re-run with --yes to write the demo organization there.');
  }
}

async function main() {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('Set DATABASE_URL.');
  assertTarget(databaseUrl);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

  try {
    if (flag('reset')) {
      const removed = await removeDemo(prisma, log);
      const files = await removePlaceholders();
      log(removed ? `Demo removed${files ? ` (and ${files} placeholder files)` : ''}.` : 'No demo organization found.');
      return;
    }

    const password = process.env['DEMO_PASSWORD'];
    if (!password || password.length < 10) throw new Error('Set DEMO_PASSWORD (at least 10 characters). Every demo login uses it.');
    const domain = (process.env['DEMO_EMAIL_DOMAIN'] ?? 'demo.skooltrak.com').toLowerCase();

    if (await findDemoOrg(prisma)) {
      if (!flag('fresh')) throw new Error(`"${ORGANIZATION.name}" already exists. Use --fresh to replace it or --reset to remove it.`);
      await removeDemo(prisma, log);
    }

    const roles = await prisma.role.findMany({ where: { name: { in: ROLES }, organizationId: null }, select: { id: true, name: true } });
    const roleIds = Object.fromEntries(roles.map((r) => [r.name, r.id]));
    const missing = ROLES.filter((r) => !roleIds[r]);
    if (missing.length) throw new Error(`Missing global roles ${missing.join(', ')}. Run prisma/scripts/seed-roles-permissions.ts first.`);
    const clash = await prisma.user.findFirst({ where: { email: { endsWith: `@${domain}` } }, select: { email: true } });
    if (clash) throw new Error(`${clash.email} already exists. Use another DEMO_EMAIL_DOMAIN or remove those users.`);

    const cutoff = parseCutoff();
    const term = termOf(localDay(cutoff));
    log(`Simulating ${SCHOOL.name} up to ${localDay(cutoff)} ${localTime(cutoff)} (${term?.name ?? 'receso'}).`);

    const placeholders = await preparePlaceholders();
    log(placeholders.uploaded ? 'Placeholder files uploaded to R2.' : 'CLOUDFLARE_R2_* not set: hand-in files will be listed but not downloadable.');

    const rng = new Rng(SEED);
    const ctx: Ctx = {
      world: new World(rng),
      rng,
      cutoff,
      cutoffDay: localDay(cutoff),
      domain,
      passwordHash: await bcrypt.hash(password, 10),
      roleIds,
      orgId: crypto.randomUUID(),
      schoolId: crypto.randomUUID(),
      periods: {} as Ctx['periods'],
      degrees: {} as Ctx['degrees'],
      studyPlans: new Map(),
      subjects: new Map(),
      habitMetricIds: [],
      teachers: new Map(),
      groups: [],
      courses: [],
      students: [],
      families: [],
      admin: undefined as unknown as Ctx['admin'],
      secretary: undefined as unknown as Ctx['secretary'],
      personas: [],
      placeholderFiles: placeholders.files,
    };

    const t0 = Date.now();
    buildStructure(ctx);
    buildStaff(ctx);
    buildGroupsAndCourses(ctx);
    buildFamilies(ctx);
    const attendance = buildAttendance(ctx);
    const assignments = buildCoursework(ctx, attendance);
    buildQuizzes(ctx);
    buildHabits(ctx);
    buildReminders(ctx);
    buildChannels(ctx, assignments);
    buildDirect(ctx);
    buildInbox(ctx);
    buildFinance(ctx);
    buildStore(ctx);
    log(`Simulated in ${((Date.now() - t0) / 1000).toFixed(1)}s. Writing…`);

    const t1 = Date.now();
    try {
      await writeWorld(prisma, ctx.world, log);
    } catch (e) {
      log('\nWrite failed; removing the partial demo…');
      await removeDemo(prisma, log).catch(() => undefined);
      throw e;
    }
    log(`Written in ${((Date.now() - t1) / 1000).toFixed(1)}s.\n`);

    log('Log in as (every account uses DEMO_PASSWORD):\n');
    for (const p of ctx.personas) {
      log(`  ${p.role.padEnd(9)} ${p.email.padEnd(40)} ${p.who}`);
      if (p.story) log(`  ${''.padEnd(9)} ${''.padEnd(40)} ↳ ${p.story}`);
    }
    log(`\n${ctx.students.length} students, ${ctx.families.length} families, ${ctx.teachers.size} teachers. Remove with --reset.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  const message = e instanceof Error ? e.message : String(e);
  console.error(`\n✗ ${message.length > 2000 ? `…${message.slice(-2000)}` : message}`);
  process.exit(1);
});
