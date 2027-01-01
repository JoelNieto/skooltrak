import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S09 migration does with the rows written before it. Runs only when
 * QUIZ_MIGRATION_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; skipped
 * otherwise. It works in a schema of its own, which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_extensions_test';
const TARGET = '20270110120000_aca004_quiz_extensions';
const ROOT = join(__dirname, '../../../../..');
const MIGRATIONS = join(ROOT, 'prisma/migrations');
const migration = (name: string) =>
  readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');
const names = () => readdirSync(MIGRATIONS).filter((name) => statSync(join(MIGRATIONS, name)).isDirectory());

describeDb('the ACA-004-S09 migration against Postgres', () => {
  const db = new Client({ connectionString: url, application_name: 'aca-extensions-migration-spec' });
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows;
  const kept = () => rows('SELECT id, "submittedAt", "deadlineAt", score, "gradedAt", "updatedAt" FROM quiz_attempts');

  let before: Awaited<ReturnType<typeof kept>>;

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    for (const name of names()
      .filter((n) => n < TARGET)
      .sort())
      await db.query(migration(name));

    // Only the quiz tables matter here: their keys to the school around them come back unchecked.
    const keys = await rows(
      `SELECT c.relname AS table, k.conname AS name, pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_class r ON r.oid = k.confrelid
       WHERE k.contype = 'f' AND n.nspname = $1 AND c.relname LIKE '%uiz%' AND r.relname NOT LIKE '%uiz%'`,
      SCHEMA,
    );
    for (const { table, name } of keys) await db.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
    await db.query(`
      INSERT INTO quizzes (id, title, "organizationId", "courseId", "updatedAt")
        VALUES ('quiz', 'Q', 'org', 'course', now());
      INSERT INTO quiz_schedules (id, "quizId", "classGroupId", "opensAt", "closesAt", "updatedAt")
        VALUES ('schedule', 'quiz', 'group', now(), now(), now());
      INSERT INTO quiz_attempts (id, "quizId", "scheduleId", "studentId", "startedAt", "deadlineAt", "submittedAt", score, "gradedAt", "updatedAt")
        VALUES ('graded', 'quiz', 'schedule', 'st', now(), now(), now(), 1, now(), now());
    `);
    for (const { table, name, definition } of keys) {
      await db.query(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${definition} NOT VALID`);
    }
    before = await kept();
    await db.query(migration(TARGET));
  }, 60_000);

  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  it('keeps every attempt, none of them replaced, and nobody with an extension', async () => {
    expect(await kept()).toEqual(before);
    expect(await rows('SELECT "supersededAt" FROM quiz_attempts')).toEqual([{ supersededAt: null }]);
    expect(await rows('SELECT * FROM quiz_extensions')).toEqual([]);
  });

  it('leaves the database as the Prisma schema describes it', async () => {
    for (const name of names()
      .filter((n) => n > TARGET)
      .sort())
      await db.query(migration(name));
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
