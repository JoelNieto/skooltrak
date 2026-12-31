import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S03 migration does with the schedules written before it. Runs only when
 * QUIZ_MIGRATION_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; skipped
 * otherwise. It works in a schema of its own, which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_schedules_test';
const TARGET = '20270104120000_aca004_quiz_schedules';
const ROOT = join(__dirname, '../../../../..');
const MIGRATIONS = join(ROOT, 'prisma/migrations');
const migration = (name: string) =>
  readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');

describeDb('the ACA-004-S03 migration against Postgres', () => {
  const db = new Client({ connectionString: url });
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows;

  /** `[id, quiz, group, opening day, closing day, day it was created]`, in January 2027. */
  const SCHEDULES: [string, string, string, number, number, number][] = [
    // Three of one quiz and group: the oldest isn't the first by id, the earliest or the latest.
    ['a-newer', 'quiz', 'g1', 3, 20, 5],
    ['b-oldest', 'quiz', 'g1', 6, 8, 1],
    ['c-middle', 'quiz', 'g1', 9, 10, 3],
    // Two created at once: the first id stays.
    ['e-tie', 'quiz-2', 'g1', 2, 4, 1],
    ['d-tie', 'quiz-2', 'g1', 3, 5, 1],
    // Alone: untouched.
    ['other-group', 'quiz', 'g2', 11, 12, 2],
    ['other-quiz', 'quiz-2', 'g2', 13, 14, 2],
  ];
  const day = (n: number) => new Date(Date.UTC(2027, 0, n));
  const stamp = (n: number) => day(n).toISOString();

  /** The foreign keys set aside for the rows, to put back before comparing with the Prisma schema. */
  let foreignKeys: { table: string; name: string; definition: string }[] = [];

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    const earlier = readdirSync(MIGRATIONS)
      .filter((name) => statSync(join(MIGRATIONS, name)).isDirectory() && name < TARGET)
      .sort();
    for (const name of earlier) await db.query(migration(name));

    // Only the quiz tables matter here, without the school around them.
    foreignKeys = await rows(
      `SELECT c.relname AS table, k.conname AS name, pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE k.contype = 'f' AND n.nspname = $1 AND (c.relname LIKE 'quiz%')`,
      SCHEMA,
    );
    for (const { table, name } of foreignKeys) {
      await db.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
    }

    await db.query(
      `INSERT INTO quizzes (id, title, "organizationId", "courseId", "updatedAt")
       VALUES ('quiz', 'Q', 'org', 'course', now()), ('quiz-2', 'Q2', 'org', 'course', now())`,
    );
    for (const [id, quizId, groupId, opens, closes, created] of SCHEDULES) {
      await db.query(
        `INSERT INTO quiz_schedules (id, "quizId", "classGroupId", "startDate", "dueDate", published, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, true, $6, $6)`,
        [id, quizId, groupId, stamp(opens), stamp(closes), stamp(created)],
      );
    }
    await db.query(
      `INSERT INTO quiz_submissions (id, "quizId", "studentId", "classGroupId", score, "updatedAt")
       VALUES ('s', 'quiz', 'st', 'g1', 1, now())`,
    );

    await db.query(migration(TARGET));
  }, 60_000);

  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  const schedules = async () =>
    rows(
      `SELECT id, "quizId", "classGroupId",
         to_char("opensAt", 'DD') AS opens, to_char("closesAt", 'DD') AS closes
       FROM quiz_schedules ORDER BY id`,
    );

  it('makes one schedule of each quiz and group, the oldest row, from the earliest to the latest', async () => {
    expect((await schedules()).map((r) => [r.id, r.quizId, r.classGroupId, r.opens, r.closes])).toEqual([
      ['b-oldest', 'quiz', 'g1', '03', '20'],
      ['d-tie', 'quiz-2', 'g1', '02', '05'],
      ['other-group', 'quiz', 'g2', '11', '12'],
      ['other-quiz', 'quiz-2', 'g2', '13', '14'],
    ]);
  });

  it('renames the columns, drops `published` and allows one schedule per quiz and group', async () => {
    const columns = (
      await rows(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'quiz_schedules'`,
        SCHEMA,
      )
    ).map((c) => c.column_name);
    expect(columns).toEqual(expect.arrayContaining(['opensAt', 'closesAt']));
    expect(columns).not.toEqual(expect.arrayContaining(['published']));
    expect(columns).not.toContain('startDate');
    expect(columns).not.toContain('dueDate');
    await expect(
      db.query(
        `INSERT INTO quiz_schedules (id, "quizId", "classGroupId", "opensAt", "closesAt", "updatedAt")
         VALUES ('again', 'quiz', 'g2', now(), now(), now())`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('adds an empty time limit, and keeps the quizzes and submissions', async () => {
    expect(await rows('SELECT id, title, "timeLimitMinutes" FROM quizzes ORDER BY id')).toEqual([
      { id: 'quiz', title: 'Q', timeLimitMinutes: null },
      { id: 'quiz-2', title: 'Q2', timeLimitMinutes: null },
    ]);
    expect(await rows('SELECT id FROM quiz_submissions')).toEqual([{ id: 's' }]);
  });

  it('leaves the database as the Prisma schema describes it', async () => {
    // The rows above have no school around them, so the keys come back without checking them.
    for (const { table, name, definition } of foreignKeys) {
      await db.query(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${definition} NOT VALID`);
    }
    const later = readdirSync(MIGRATIONS)
      .filter((name) => statSync(join(MIGRATIONS, name)).isDirectory() && name > TARGET)
      .sort();
    for (const name of later) await db.query(migration(name));
    // Every migration so far is applied to this schema, which the diff reads as the database.
    const target = new URL(url as string);
    target.searchParams.set('schema', SCHEMA);
    const script = execFileSync(
      'bun',
      ['prisma', 'migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script'],
      { cwd: ROOT, env: { ...process.env, DATABASE_URL: target.toString() }, encoding: 'utf8' },
    );
    const statements = script
      .split('\n')
      .filter((line) => line.trim() && !line.startsWith('--') && !line.startsWith('Loaded'));
    expect(statements).toEqual([]);
  }, 60_000);
});
