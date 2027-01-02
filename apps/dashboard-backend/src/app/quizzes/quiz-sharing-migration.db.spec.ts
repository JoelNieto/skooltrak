import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S10 migration does with the quizzes written before it. Runs only when
 * QUIZ_MIGRATION_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; skipped
 * otherwise. It works in a schema of its own, which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_sharing_test';
const TARGET = '20270111120000_aca004_quiz_sharing';
const MIGRATIONS = join(__dirname, '../../../../../prisma/migrations');
const migration = (name: string) =>
  readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');
const names = () => readdirSync(MIGRATIONS).filter((name) => statSync(join(MIGRATIONS, name)).isDirectory());

describeDb('the ACA-004-S10 migration against Postgres @FR-ACA-004.24', () => {
  const db = new Client({ connectionString: url });
  const rows = async (sql: string) => (await db.query(sql)).rows;
  const kept = () => rows('SELECT id, title, "courseId", "showAnswers", "updatedAt" FROM quizzes ORDER BY id');

  let before: Awaited<ReturnType<typeof kept>>;

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    for (const name of names().filter((n) => n < TARGET).sort()) await db.query(migration(name));
    // Only the quiz matters here: the school around it isn't written.
    const keys = await rows(
      `SELECT k.conname AS name FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE k.contype = 'f' AND n.nspname = '${SCHEMA}' AND c.relname = 'quizzes'`,
    );
    for (const { name } of keys) await db.query(`ALTER TABLE quizzes DROP CONSTRAINT "${name}"`);
    await db.query(
      `INSERT INTO quizzes (id, title, "organizationId", "courseId", "updatedAt")
       VALUES ('quiz', 'Q', 'org', 'course', now())`,
    );
    before = await kept();
    await db.query(migration(TARGET));
  }, 60_000);

  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  it('keeps the quizzes as they were, every one private', async () => {
    expect(await kept()).toEqual(before);
    expect(await rows('SELECT "sharedAt" FROM quizzes')).toEqual([{ sharedAt: null }]);
  });

  it('adds only the one optional column', async () => {
    expect(
      await rows(
        `SELECT data_type, is_nullable, column_default FROM information_schema.columns
         WHERE table_schema = '${SCHEMA}' AND table_name = 'quizzes' AND column_name = 'sharedAt'`,
      ),
    ).toEqual([{ data_type: 'timestamp without time zone', is_nullable: 'YES', column_default: null }]);
    expect(migration(TARGET).match(/ADD COLUMN|CREATE|DROP|UPDATE/g)).toEqual(['ADD COLUMN']);
  });
});
