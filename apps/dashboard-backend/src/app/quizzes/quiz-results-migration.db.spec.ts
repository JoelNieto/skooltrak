import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S05 migration does with the rows written before it. Runs only when
 * QUIZ_MIGRATION_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; skipped
 * otherwise. It works in a schema of its own, which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_results_test';
const TARGET = '20270106120000_aca004_quiz_results';
const ROOT = join(__dirname, '../../../../..');
const MIGRATIONS = join(ROOT, 'prisma/migrations');
const migration = (name: string) =>
  readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');
const names = () => readdirSync(MIGRATIONS).filter((name) => statSync(join(MIGRATIONS, name)).isDirectory());

describeDb('the ACA-004-S05 migration against Postgres', () => {
  const db = new Client({ connectionString: url });
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows;
  const kept = async () => ({
    quizzes: await rows('SELECT id, title, "oneAtATime" FROM quizzes ORDER BY id'),
    schedules: await rows('SELECT id, "opensAt", "closesAt" FROM quiz_schedules ORDER BY id'),
    attempts: await rows('SELECT id, "submittedAt", "autoSubmitted" FROM quiz_attempts ORDER BY id'),
    answers: await rows('SELECT id, "questionId", text FROM quiz_answers ORDER BY id'),
    chosen: await rows('SELECT * FROM "_QuizAnswerToQuizQuestionOption"'),
  });

  let before: Awaited<ReturnType<typeof kept>>;

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    for (const name of names().filter((n) => n < TARGET).sort()) await db.query(migration(name));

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
      INSERT INTO quiz_questions (id, question, "quizId", type, position, points)
        VALUES ('question', 'a', 'quiz', 'SINGLE_CHOICE', 0, 1);
      INSERT INTO quiz_question_options (id, option, "questionId", "isCorrect", position)
        VALUES ('option', 'a', 'question', true, 0);
      INSERT INTO quiz_schedules (id, "quizId", "classGroupId", "opensAt", "closesAt", "updatedAt")
        VALUES ('schedule', 'quiz', 'group', now(), now(), now());
      INSERT INTO quiz_attempts (id, "quizId", "scheduleId", "studentId", "startedAt", "deadlineAt", "submittedAt", "updatedAt")
        VALUES ('handed-in', 'quiz', 'schedule', 'st', now(), now(), now(), now()),
               ('in-progress', 'quiz', 'schedule', 'st-2', now(), now(), NULL, now());
      INSERT INTO quiz_answers (id, "attemptId", "questionId", "updatedAt")
        VALUES ('answer', 'handed-in', 'question', now());
      INSERT INTO "_QuizAnswerToQuizQuestionOption" ("A", "B") VALUES ('answer', 'option');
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

  it('keeps every row, with the right answers shown and nothing graded or published', async () => {
    expect(await kept()).toEqual(before);
    expect(await rows('SELECT "showAnswers" FROM quizzes')).toEqual([{ showAnswers: true }]);
    expect(await rows('SELECT "resultsPublishedAt", "resultsPublishedById" FROM quiz_schedules')).toEqual([
      { resultsPublishedAt: null, resultsPublishedById: null },
    ]);
    expect(await rows('SELECT DISTINCT score, "gradedAt" FROM quiz_attempts')).toEqual([{ score: null, gradedAt: null }]);
    expect(await rows('SELECT points FROM quiz_answers')).toEqual([{ points: null }]);
  });

  it('holds the largest score, and keeps the publishing when who published is deleted', async () => {
    // 100 questions of 100 points.
    await db.query(`UPDATE quiz_attempts SET score = 10000 WHERE id = 'handed-in'`);
    await db.query(`UPDATE quiz_answers SET points = 100`);
    await db.query(
      `INSERT INTO users (id, email, "firstName", "lastName", password, "updatedAt")
       VALUES ('u', 'u@e2e.test', 'A', 'B', 'x', now())`,
    );
    await db.query(`UPDATE quiz_schedules SET "resultsPublishedAt" = now(), "resultsPublishedById" = 'u'`);
    await db.query(`DELETE FROM users WHERE id = 'u'`);
    expect(
      await rows(`SELECT "resultsPublishedAt" IS NOT NULL AS published, "resultsPublishedById" AS by FROM quiz_schedules`),
    ).toEqual([{ published: true, by: null }]);
  });

  it('leaves the database as the Prisma schema describes it', async () => {
    for (const name of names().filter((n) => n > TARGET).sort()) await db.query(migration(name));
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
