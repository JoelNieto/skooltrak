import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S04 migration does. Runs only when QUIZ_MIGRATION_TEST_DATABASE_URL points at a
 * database whose name contains "e2e" or "test"; skipped otherwise. It works in a schema of its own,
 * which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_attempts_test';
const TARGET = '20270105120000_aca004_quiz_attempts';
const ROOT = join(__dirname, '../../../../..');
const MIGRATIONS = join(ROOT, 'prisma/migrations');
const migration = (name: string) =>
  readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');

describeDb('the ACA-004-S04 migration against Postgres', () => {
  const db = new Client({ connectionString: url });
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows;
  const tables = async () =>
    (await rows('SELECT table_name FROM information_schema.tables WHERE table_schema = $1', SCHEMA)).map(
      (t) => t.table_name,
    );
  const kept = async () => ({
    quizzes: await rows('SELECT id, title, "timeLimitMinutes" FROM quizzes ORDER BY id'),
    questions: await rows('SELECT * FROM quiz_questions ORDER BY id'),
    options: await rows('SELECT * FROM quiz_question_options ORDER BY id'),
    schedules: await rows('SELECT * FROM quiz_schedules ORDER BY id'),
  });
  const attempt = (id: string, quiz = 'quiz', schedule = 'schedule', number = 1) =>
    db.query(
      `INSERT INTO quiz_attempts (id, "quizId", "scheduleId", "studentId", number, "startedAt", "deadlineAt", "updatedAt")
       VALUES ($1, $2, $3, 'st', $4, now(), now(), now())`,
      [id, quiz, schedule, number],
    );
  const answer = (id: string, attemptId = 'attempt', question = 'question') =>
    db.query(`INSERT INTO quiz_answers (id, "attemptId", "questionId", "updatedAt") VALUES ($1, $2, $3, now())`, [
      id,
      attemptId,
      question,
    ]);

  let before: Awaited<ReturnType<typeof kept>>;

  /** Removes the quiz tables' keys to the school's tables, and returns how to put them back unchecked. */
  const setAside = async () => {
    const keys = await rows(
      `SELECT c.relname AS table, k.conname AS name, pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_class r ON r.oid = k.confrelid
       WHERE k.contype = 'f' AND n.nspname = $1 AND c.relname LIKE '%uiz%' AND r.relname NOT LIKE '%uiz%'`,
      SCHEMA,
    );
    for (const { table, name } of keys) await db.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
    return async () => {
      for (const { table, name, definition } of keys) {
        await db.query(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${definition} NOT VALID`);
      }
    };
  };

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    const earlier = readdirSync(MIGRATIONS)
      .filter((name) => statSync(join(MIGRATIONS, name)).isDirectory() && name < TARGET)
      .sort();
    for (const name of earlier) await db.query(migration(name));
    const restore = await setAside();

    await db.query(`
      INSERT INTO quizzes (id, title, "organizationId", "courseId", "timeLimitMinutes", "updatedAt")
        VALUES ('quiz', 'Q', 'org', 'course', 30, now());
      INSERT INTO quiz_questions (id, question, "quizId", type, position, points)
        VALUES ('question', 'a', 'quiz', 'SINGLE_CHOICE', 0, 1);
      INSERT INTO quiz_question_options (id, option, "questionId", "isCorrect", position)
        VALUES ('option', 'a', 'question', true, 0);
      INSERT INTO quiz_schedules (id, "quizId", "classGroupId", "opensAt", "closesAt", "updatedAt")
        VALUES ('schedule', 'quiz', 'group', now(), now(), now());
      INSERT INTO quiz_submissions (id, "quizId", "studentId", "classGroupId", score, "updatedAt")
        VALUES ('s', 'quiz', 'st', 'group', 1, now());
      INSERT INTO quiz_submission_questions (id, "quizSubmissionId", "quizQuestionId", answer, "isCorrect", score)
        VALUES ('sq', 's', 'question', 'a', false, 0);
      INSERT INTO "_QuizQuestionOptionToQuizSubmissionQuestion" ("A", "B") VALUES ('option', 'sq');
    `);
    await restore();
    before = await kept();
    await db.query(migration(TARGET));
    // There is no student behind the attempts below.
    await db.query('ALTER TABLE quiz_attempts DROP CONSTRAINT "quiz_attempts_studentId_fkey"');
  }, 60_000);

  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  it('removes the old submissions and leaves the quizzes, questions and schedules', async () => {
    const found = await tables();
    expect(found).toEqual(expect.arrayContaining(['quiz_attempts', 'quiz_answers', '_QuizAnswerToQuizQuestionOption']));
    for (const gone of ['quiz_submissions', 'quiz_submission_questions', '_QuizQuestionOptionToQuizSubmissionQuestion']) {
      expect(found).not.toContain(gone);
    }
    expect(await kept()).toEqual(before);
    expect(await rows('SELECT "oneAtATime" FROM quizzes')).toEqual([{ oneAtATime: false }]);
  });

  it('allows one attempt per student, quiz and number, and one answer per question', async () => {
    await attempt('attempt');
    await expect(attempt('again')).rejects.toMatchObject({ code: '23505' });
    await attempt('second', 'quiz', 'schedule', 2);
    expect(await rows(`SELECT number, "autoSubmitted", "submittedAt" FROM quiz_attempts WHERE id = 'attempt'`)).toEqual([
      { number: 1, autoSubmitted: false, submittedAt: null },
    ]);
    await answer('answer');
    await expect(answer('twice')).rejects.toMatchObject({ code: '23505' });
    await db.query(`INSERT INTO "_QuizAnswerToQuizQuestionOption" ("A", "B") VALUES ('answer', 'option')`);
  });

  it('keeps a quiz, schedule or question with answers from being deleted', async () => {
    for (const statement of [
      `DELETE FROM quizzes WHERE id = 'quiz'`,
      `DELETE FROM quiz_schedules WHERE id = 'schedule'`,
      `DELETE FROM quiz_questions WHERE id = 'question'`,
    ]) {
      // 23001 is RESTRICT, 23503 the same refusal in older servers' words.
      await expect(db.query(statement)).rejects.toMatchObject({ code: expect.stringMatching(/^23(001|503)$/) });
    }
    await db.query(`DELETE FROM quiz_attempts WHERE id = 'attempt'`);
    expect(await rows('SELECT id FROM quiz_answers')).toEqual([]);
    expect(await rows('SELECT * FROM "_QuizAnswerToQuizQuestionOption"')).toEqual([]);
  });

  it('leaves the database as the Prisma schema describes it', async () => {
    await db.query('DELETE FROM quiz_attempts');
    await db.query(
      `ALTER TABLE quiz_attempts ADD CONSTRAINT "quiz_attempts_studentId_fkey" FOREIGN KEY ("studentId")
       REFERENCES students(id) ON DELETE CASCADE ON UPDATE CASCADE`,
    );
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
