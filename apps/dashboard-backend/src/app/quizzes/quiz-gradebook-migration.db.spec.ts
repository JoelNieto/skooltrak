import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S07 migration does with the rows written before it. Runs only when
 * QUIZ_MIGRATION_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; skipped
 * otherwise. It works in a schema of its own, which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_gradebook_test';
const TARGET = '20270108120000_aca004_quiz_gradebook';
const ROOT = join(__dirname, '../../../../..');
const MIGRATIONS = join(ROOT, 'prisma/migrations');
const migration = (name: string) =>
  readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');
const names = () => readdirSync(MIGRATIONS).filter((name) => statSync(join(MIGRATIONS, name)).isDirectory());

describeDb('the ACA-004-S07 migration against Postgres', () => {
  const db = new Client({ connectionString: url });
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows;
  const kept = async () => ({
    quizzes: await rows('SELECT id, title, "courseId", "updatedAt" FROM quizzes ORDER BY id'),
    grades: await rows('SELECT id, title, "assignmentId", published, "updatedAt" FROM grades ORDER BY id'),
  });

  let before: Awaited<ReturnType<typeof kept>>;

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    for (const name of names()
      .filter((n) => n < TARGET)
      .sort())
      await db.query(migration(name));

    // Only quizzes and columns matter here: their keys to the school around them come back unchecked.
    const keys = await rows(
      `SELECT c.relname AS table, k.conname AS name, pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE k.contype = 'f' AND n.nspname = $1 AND c.relname IN ('quizzes', 'grades')`,
      SCHEMA,
    );
    for (const { table, name } of keys) await db.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
    await db.query(`
      INSERT INTO quizzes (id, title, "organizationId", "courseId", "updatedAt")
        VALUES ('quiz', 'Q', 'org', 'course', now()), ('other', 'R', 'org', 'course', now());
      INSERT INTO grades (id, title, "courseId", "bucketId", "periodId", date, "assignmentId", "updatedAt")
        VALUES ('plain', 'a', 'course', 'bucket', 'period', now(), NULL, now()),
               ('linked', 'b', 'course', 'bucket', 'period', now(), 'assignment', now());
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

  it('keeps every row, with no quiz counting and no column of a quiz @FR-ACA-004.18', async () => {
    expect(await kept()).toEqual(before);
    expect(await rows('SELECT DISTINCT counts, "bucketId", "periodId" FROM quizzes')).toEqual([
      { counts: false, bucketId: null, periodId: null },
    ]);
    expect(await rows('SELECT DISTINCT "quizId" FROM grades')).toEqual([{ quizId: null }]);
  });

  it('gives a quiz one column at most, and a column an assignment or a quiz @FR-ACA-004.18', async () => {
    await db.query(`UPDATE grades SET "quizId" = 'quiz' WHERE id = 'plain'`);
    await expect(db.query(`UPDATE grades SET "quizId" = 'other' WHERE id = 'linked'`)).rejects.toThrow(
      'grades_assignment_or_quiz_check',
    );
    await expect(db.query(`UPDATE grades SET "assignmentId" = 'second' WHERE id = 'plain'`)).rejects.toThrow(
      'grades_assignment_or_quiz_check',
    );
    await expect(
      db.query(`UPDATE grades SET "assignmentId" = NULL, "quizId" = 'quiz' WHERE id = 'linked'`),
    ).rejects.toThrow('grades_quizId_key');
  });

  it('keeps the column when its quiz is deleted @FR-ACA-004.18', async () => {
    await db.query(`DELETE FROM quizzes WHERE id = 'quiz'`);
    expect(await rows(`SELECT id, "quizId" FROM grades WHERE id = 'plain'`)).toEqual([{ id: 'plain', quizId: null }]);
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
