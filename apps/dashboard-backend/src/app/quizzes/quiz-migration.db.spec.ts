import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * What the ACA-004-S01 migration does with quizzes written before it (FRD section 5). Runs only when
 * QUIZ_MIGRATION_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; skipped
 * otherwise. It works in a schema of its own, which it creates and drops.
 */
const url = process.env['QUIZ_MIGRATION_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

const SCHEMA = 'aca004_migration_test';
const TARGET = '20270103120000_aca004_quiz_questions';
const MIGRATIONS = join(__dirname, '../../../../../prisma/migrations');
const migration = (name: string) => readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').replace(/"public"\./g, '');

describeDb('the ACA-004-S01 migration against Postgres', () => {
  const db = new Client({ connectionString: url });

  /** Inserts a question with its options; ids are `<id>-<n>`, the correct ones marked with `*`. */
  const question = async (id: string, type: string, value: number, options: string[] = [], quizId = 'quiz') => {
    await db.query(
      'INSERT INTO quiz_questions (id, question, "quizId", value, type, "timeLimit") VALUES ($1, $2, $3, $4, $5, 30)',
      [id, `<p>${id}</p>`, quizId, value, type],
    );
    for (const [n, option] of options.entries()) {
      await db.query(
        'INSERT INTO quiz_question_options (id, option, "questionId", "isCorrect") VALUES ($1, $2, $3, $4)',
        [`${id}-${n}`, option.replace(/^\*/, ''), id, option.startsWith('*')],
      );
    }
  };
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rows;
  const questionRow = async (id: string) =>
    (await rows('SELECT type::text, points::text, position FROM quiz_questions WHERE id = $1', id))[0];
  const optionRows = async (id: string) =>
    (
      await rows(
        'SELECT id, option, "isCorrect", position FROM quiz_question_options WHERE "questionId" = $1 ORDER BY position, id',
        id,
      )
    ).map((o) => [o.position, o.id, o.option, o.isCorrect]);

  const POINTS: [string, number, string | null][] = [
    ['p-zero', 0, null],
    ['p-negative', -3, null],
    ['p-tiny', 0.1, '0.5'],
    ['p-down', 1.2, '1.0'],
    ['p-half', 1.25, '1.5'],
    ['p-up', 2.8, '3.0'],
    ['p-kept', 7.5, '7.5'],
    ['p-over', 250, '100.0'],
    ['p-huge', 1000000, '100.0'],
  ];
  const TEXTS: [string, string][] = [
    ['<p>Uno</p>', 'Uno'],
    ['<p>Uno</p><p>dos</p>', 'Uno dos'],
    ['<p>Uno<br>dos<br/>tres</p>', 'Uno dos tres'],
    ['<ul><li><p>a</p></li><li><p>b</p></li></ul>', 'a b'],
    ['<p><strong>Ne</strong>gr<em>ita</em></p>', 'Negrita'],
    ['<p style="text-align: center;"><a href="https://x.test/?a=1">enlace</a></p>', 'enlace'],
    ['<p>x &lt; 5 &amp; y &gt; 2 &quot;z&quot; &#39;w&#39;&nbsp;fin</p>', 'x < 5 & y > 2 "z" \'w\' fin'],
    ['<p>&amp;lt;b&amp;gt;</p>', '&lt;b&gt;'],
    ['<p>&lt;p&gt;</p>', '<p>'],
    ['<p></p>', ''],
    ['x < 5', 'x < 5'],
    ['x<5 y y>2', 'x<5 y y>2'],
    ['<a, b>', '<a, b>'],
    ['a <b and c> d', 'a <b and c> d'],
    ['AT&T', 'AT&T'],
    ['  dos  espacios  ', 'dos  espacios'],
    ['1 &lt; 2', '1 < 2'],
  ];
  const TRUE_FALSE: [string, string[]][] = [
    ['tf-es', ['Verdadero', '*Falso']],
    ['tf-reversed', ['<p>FALSO</p>', '*<p>VERDADERO</p>']],
    ['tf-en', ['*true', 'False']],
    ['tf-letters', ['V', '*F']],
    ['tf-si', ['NO', '*SÍ']],
    ['tf-cierto', ['*Cierto', 'falso']],
    ['tf-canonical', ['*TRUE', 'FALSE']],
  ];
  const NOT_TRUE_FALSE: [string, string[]][] = [
    ['other-words', ['*Sol', 'Luna']],
    ['mixed-pair', ['*Verdadero', 'False']],
    ['three', ['*Verdadero', 'Falso', 'Tal vez']],
    ['one', ['*Verdadero']],
    ['same', ['*Falso', 'Falso']],
  ];

  beforeAll(async () => {
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    const earlier = readdirSync(MIGRATIONS)
      .filter((name) => statSync(join(MIGRATIONS, name)).isDirectory() && name < TARGET)
      .sort();
    for (const name of earlier) await db.query(migration(name));

    // Only the quiz tables matter here, without the school around them.
    for (const { table, name } of await rows(
      `SELECT c.relname AS table, k.conname AS name FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE k.contype = 'f' AND n.nspname = $1 AND (c.relname LIKE 'quiz%')`,
      SCHEMA,
    )) {
      await db.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
    }

    await db.query(
      `INSERT INTO quizzes (id, title, details, "organizationId", "courseId", "updatedAt")
       VALUES ('quiz', 'Q', 'd', 'org', 'course', now()), ('quiz-2', 'Q2', '', 'org', 'course', now())`,
    );
    // Inserted out of id order: positions follow the ids.
    await question('o-b', 'SINGLE_CHOICE', 1, ['*uno', 'dos']);
    await question('o-a', 'SINGLE_CHOICE', 1);
    await question('o-c', 'TEXT', 1, [], 'quiz-2');
    for (const [id, value] of POINTS) await question(id, 'TEXT', value);
    await question('texts', 'MULTIPLE_CHOICE', 1);
    for (const [n, [html]] of TEXTS.entries()) {
      await db.query(
        'INSERT INTO quiz_question_options (id, option, "questionId", "isCorrect") VALUES ($1, $2, $3, false)',
        [`texts-${String(n).padStart(2, '0')}`, html, 'texts'],
      );
    }
    for (const [id, options] of [...TRUE_FALSE, ...NOT_TRUE_FALSE]) await question(id, 'TRUE_FALSE', 1, options);
    await question('two-correct', 'SINGLE_CHOICE', 1, ['*a', '*b']);
    await question('match', 'MATCH', 2, ['a - 1', 'b - 2']);
    await question('match-answered', 'MATCH', 2, ['a - 1', 'b - 2']);
    await db.query(
      `INSERT INTO quiz_submissions (id, "quizId", "studentId", "classGroupId", score, "updatedAt")
         VALUES ('s', 'quiz', 'st', 'g', 1, now());
       INSERT INTO quiz_submission_questions (id, "quizSubmissionId", "quizQuestionId", answer, "isCorrect", score)
         VALUES ('sq', 's', 'match-answered', 'a', false, 0);
       INSERT INTO "_QuizQuestionOptionToQuizSubmissionQuestion" ("A", "B") VALUES ('match-answered-1', 'sq')`,
    );

    await db.query(migration(TARGET));
  }, 60_000);

  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  it('numbers questions and options from 0 in id order, quiz by quiz', async () => {
    const ids = await rows(`SELECT id, position FROM quiz_questions WHERE "quizId" = 'quiz' ORDER BY id`);
    expect(ids.map((r) => r.position)).toEqual(ids.map((_, i) => i));
    expect((await questionRow('o-c')).position).toBe(0);
    expect((await optionRows('o-b')).map((o) => o.slice(0, 3))).toEqual([
      [0, 'o-b-0', 'uno'],
      [1, 'o-b-1', 'dos'],
    ]);
  });

  it.each(POINTS)('turns the points of %s (%s) into %s', async (id, _value, points) => {
    expect((await questionRow(id)).points).toBe(points);
  });

  it('turns options into plain text', async () => {
    expect((await optionRows('texts')).map((o) => o[2])).toEqual(TEXTS.map(([, text]) => text));
  });

  it.each(TRUE_FALSE)('makes %s canonical, keeping ids and the correct one', async (id, options) => {
    const truthy = options.findIndex((o) => /v|true|s[ií]|cierto/i.test(o) && !/falso|false|^\*?no$/i.test(o));
    const falsy = 1 - truthy;
    expect((await questionRow(id)).type).toBe('TRUE_FALSE');
    expect(await optionRows(id)).toEqual([
      [0, `${id}-${truthy}`, 'TRUE', options[truthy].startsWith('*')],
      [1, `${id}-${falsy}`, 'FALSE', options[falsy].startsWith('*')],
    ]);
  });

  it.each(NOT_TRUE_FALSE)('makes %s single choice, untouched', async (id, options) => {
    expect((await questionRow(id)).type).toBe('SINGLE_CHOICE');
    expect((await optionRows(id)).map((o) => [o[2], o[3]])).toEqual(
      options.map((o) => [o.replace('*', ''), o.startsWith('*')]),
    );
  });

  it('leaves two correct options in single choice', async () => {
    expect((await optionRows('two-correct')).map((o) => o[3])).toEqual([true, true]);
  });

  it('turns matching into written answers, keeping only the options an answer points to', async () => {
    expect((await questionRow('match')).type).toBe('TEXT');
    expect(await optionRows('match')).toEqual([]);
    expect((await questionRow('match-answered')).type).toBe('TEXT');
    expect((await optionRows('match-answered')).map((o) => o[1])).toEqual(['match-answered-1']);
  });

  it('removes the time limit and the matching type, and defaults the instructions', async () => {
    const columns = await rows(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'quiz_questions'`,
      SCHEMA,
    );
    expect(columns.map((c) => c.column_name)).not.toEqual(expect.arrayContaining(['value', 'timeLimit']));
    expect((await rows('SELECT unnest(enum_range(NULL::"QuizQuestionType"))::text AS v')).map((r) => r.v)).toEqual([
      'TEXT',
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'TRUE_FALSE',
    ]);
    await db.query(
      `INSERT INTO quizzes (id, title, "organizationId", "courseId", "updatedAt") VALUES ('quiz-3', 'Q', 'org', 'c', now())`,
    );
    expect(await rows(`SELECT details FROM quizzes WHERE id = 'quiz-3'`)).toEqual([{ details: '' }]);
  });
});
