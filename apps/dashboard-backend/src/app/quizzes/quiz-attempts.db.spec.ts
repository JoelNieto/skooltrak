import { PrismaClient } from '@generated/prisma';
import { ConflictException, Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { assertNoQuizAttempts } from './quiz-delete-guard';
import { gradePending } from './quiz-grading';
import { QuizGradingService } from './quiz-grading.service';
import { QuizResultsService } from './quiz-results.service';
import { QUIZ_STATES, quizState, quizStateWhere } from './quiz-state';
import { admin, session } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * The grading of an attempt (BR-ACA-004.10) and its races against a real Postgres (BR-ACA-004.8, .9, .13). Runs only when
 * QUIZ_ATTEMPTS_TEST_DATABASE_URL points at a migrated database whose name contains "e2e" or "test";
 * skipped otherwise. It writes its own school and removes it.
 */
const url = process.env['QUIZ_ATTEMPTS_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;
/** Names this file's connections, so `waiting` doesn't count another spec's, running beside it. */
const connection = { connectionString: url, application_name: 'aca-attempts-spec' };

// Away from UTC, so that a time written or read on the session's clock shows.
const options = '-c timezone=America/Panama';

describeDb('quiz attempts against Postgres', () => {
  const tag = `aca-s04-${Date.now()}`;
  const org = `${tag}-org`;
  const quizId = `${tag}-quiz`;
  const questionId = `${tag}-question`;
  const STUDENTS = 40;
  // A year before the other specs' dates: the job this file runs hands in over the whole table, so its clock
  // must stay behind their deadlines, and they run beside it on the same database.
  const OPENS = new Date('2026-01-10T13:00:00.000Z');
  const CLOSES = new Date('2026-01-10T15:00:00.000Z');
  const START = new Date('2026-01-10T14:00:00.000Z');
  let now = START;
  const clock = { now: () => now };

  let prisma: PrismaClient;
  let holder: Client;
  let watcher: Client;
  let students: StudentQuizzesService;
  let teacher: QuizzesService;
  let job: QuizDeadlinesService;
  let results: QuizResultsService;
  let courseId: string;
  const group = `${tag}-group`;

  const user = (n: number) => session(`${tag}-u${n}`, 'STUDENT', org);
  const staff = { ...admin, userId: `${tag}-admin`, organizationId: org };
  const attempts = () => prisma.quizAttempt.findMany({ where: { quizId }, include: { answers: true } });

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ ...connection, options }) });
    holder = new Client(connection);
    watcher = new Client(connection);
    await Promise.all([holder.connect(), watcher.connect()]);
    students = new StudentQuizzesService(prisma as never, clock);
    teacher = new QuizzesService(prisma as never, clock);
    job = new QuizDeadlinesService(prisma as never, clock);
    results = new QuizResultsService(prisma as never, clock);

    await prisma.organization.create({ data: { id: org, name: tag, description: '' } });
    const school = await prisma.school.create({
      data: {
        organizationId: org,
        name: tag,
        shortName: 'S',
        logo: '',
        address: '',
        city: '',
        state: '',
        zip: '',
        country: '',
        email: '',
        phone: '',
        website: '',
        timezone: 'America/Panama',
      },
    });
    const at = { schoolId: school.id };
    const degree = await prisma.degree.create({ data: { ...at, name: tag, shortName: 'D' } });
    const subject = await prisma.subject.create({ data: { organizationId: org, name: tag, code: 'M' } });
    const plan = await prisma.studyPlan.create({
      data: { ...at, degreeId: degree.id, name: tag, shortName: 'P', level: 7 },
    });
    const course = await prisma.course.create({
      data: {
        ...at,
        organizationId: org,
        name: tag,
        code: 'M7',
        shortName: 'M7',
        subjectId: subject.id,
        studyPlanId: plan.id,
      },
    });
    courseId = course.id;
    await prisma.user.create({
      data: { id: staff.userId, email: `${tag}@e2e.test`, firstName: 'Ana', lastName: 'Ríos', password: 'x' },
    });
    const classGroup = await prisma.classGroup.create({
      data: { ...at, id: group, organizationId: org, name: '7 A', studyPlanId: plan.id, active: true },
    });
    const household = await prisma.household.create({ data: { organizationId: org, name: tag } });
    for (let n = 0; n < STUDENTS; n++) {
      await prisma.user.create({
        data: { id: `${tag}-u${n}`, email: `${tag}-${n}@e2e.test`, firstName: 'E', lastName: 'E', password: 'x' },
      });
      await prisma.student.create({
        data: {
          ...at,
          userId: `${tag}-u${n}`,
          organizationId: org,
          classGroupId: classGroup.id,
          householdId: household.id,
          firstName: 'E',
          fatherName: 'E',
          studentCode: `E-${n}`,
          documentId: `${n}`,
          birthDate: new Date('2014-01-01'),
          gender: 'FEMALE',
          courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } },
        },
      });
    }
    await prisma.quiz.create({
      data: { id: quizId, title: tag, organizationId: org, courseId: course.id },
    });
    await prisma.quizQuestion.create({
      data: { id: questionId, quizId, type: 'TEXT', question: '<p>a</p>', points: 1, position: 0 },
    });
  }, 120_000);

  beforeEach(async () => {
    now = START;
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    await prisma.quiz.update({ where: { id: quizId }, data: { timeLimitMinutes: null, oneAtATime: false } });
    await prisma.quizSchedule.deleteMany({ where: { quizId } });
    await prisma.quizSchedule.create({
      data: { quizId, classGroupId: `${tag}-group`, opensAt: OPENS, closesAt: CLOSES },
    });
  });

  afterAll(async () => {
    await prisma.quizAttempt.deleteMany({ where: { quiz: { organizationId: org } } });
    await prisma.quiz.deleteMany({ where: { organizationId: org } });
    await prisma.student.deleteMany({ where: { organizationId: org } });
    await prisma.course.deleteMany({ where: { organizationId: org } });
    await prisma.organization.delete({ where: { id: org } });
    await prisma.user.deleteMany({ where: { id: { startsWith: tag } } });
    await prisma.$disconnect();
    await Promise.all([holder.end(), watcher.end()]);
  }, 60_000);

  /** Resolves once `count` statements of this database are waiting for a lock. */
  const waiting = async (count: number) => {
    for (let tries = 0; tries < 200; tries++) {
      const { rows } = await watcher.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = current_setting('application_name')
          AND wait_event_type = 'Lock'`,
      );
      if (rows[0].n >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`Nothing waited for a lock`);
  };
  /** Its outcome, without rejecting while it isn't awaited yet. */
  const settled = <T>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ value, error: undefined }),
      (error: Error) => ({ value: undefined, error }),
    );

  it('refuses deleting what an attempt hangs from, and nothing else @BR-ACA-004.6', async () => {
    await students.start(user(0), quizId);
    const quiz = await prisma.quiz.findUniqueOrThrow({
      where: { id: quizId },
      include: { course: { include: { studyPlan: true } } },
    });
    const { id: courseId, studyPlanId, schoolId, subjectId, studyPlan } = quiz.course;
    const under = [
      ['course', courseId],
      ['classGroup', `${tag}-group`],
      ['studyPlan', studyPlanId],
      ['school', schoolId],
      ['subject', subjectId],
      ['degree', studyPlan.degreeId],
    ] as const;
    for (const [holder, id] of under) {
      await expect(assertNoQuizAttempts(prisma, holder, id)).rejects.toThrow(ConflictException);
      await expect(assertNoQuizAttempts(prisma, holder, `${tag}-other`)).resolves.toBeUndefined();
    }
  });

  it('gives one attempt to many simultaneous starts of one student', async () => {
    const started = await Promise.all(Array.from({ length: 10 }, () => students.start(user(0), quizId)));
    expect(new Set(started.map((s) => s.attempt?.id)).size).toBe(1);
    expect(await attempts()).toHaveLength(1);
  });

  it('lets 40 students start and save at once', async () => {
    const started = await Promise.all(Array.from({ length: STUDENTS }, (_, n) => students.start(user(n), quizId)));
    const durations: number[] = [];
    for (let round = 0; round < 3; round++) {
      await Promise.all(
        started.map(async (quiz, n) => {
          const from = performance.now();
          await students.saveAnswer(user(n), quiz.attempt?.id as string, questionId, { text: `${round}` });
          durations.push(performance.now() - from);
        }),
      );
    }
    durations.sort((a, b) => a - b);
    expect(durations[Math.floor(durations.length * 0.95)]).toBeLessThan(500);
    const rows = await attempts();
    expect(rows).toHaveLength(STUDENTS);
    expect(rows.every((a) => a.answers[0]?.text === '2')).toBe(true);
  }, 60_000);

  it('writes and reads the times as instants, whatever the session’s clock', async () => {
    await prisma.quiz.update({ where: { id: quizId }, data: { timeLimitMinutes: 30 } });
    const { attempt } = await students.start(user(0), quizId);
    const deadline = new Date('2026-01-10T14:30:00.000Z');
    expect(attempt).toMatchObject({ startedAt: START, deadlineAt: deadline });
    now = new Date(deadline.getTime() + 10_000);
    await expect(students.saveAnswer(user(0), attempt?.id as string, questionId, { text: 'a' })).resolves.toMatchObject({
      deadlineAt: deadline,
    });
    expect(await job.handInOutOfTime()).toBe(0);
    expect((await students.submit(user(0), attempt?.id as string)).attempt).toMatchObject({
      submittedAt: deadline,
      autoSubmitted: true,
    });

    now = START;
    const other = (await students.start(user(1), quizId)).attempt;
    // The school is in Panama: 09:20 there is 14:20 UTC, and 12:00 is 17:00.
    const closing = (closesAt: string) =>
      teacher.schedule(staff, quizId, { classGroupIds: [`${tag}-group`], opensAt: '2026-01-10T08:00', closesAt });
    const deadlineOf = async () =>
      (await prisma.quizAttempt.findUniqueOrThrow({ where: { id: other?.id } })).deadlineAt;
    await closing('2026-01-10T09:20');
    expect(await deadlineOf()).toEqual(new Date('2026-01-10T14:20:00.000Z'));
    await closing('2026-01-10T12:00');
    expect(await deadlineOf()).toEqual(deadline);
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    await prisma.quiz.update({ where: { id: quizId }, data: { timeLimitMinutes: null } });
    const free = (await students.start(user(2), quizId)).attempt;
    await closing('2026-01-10T13:00');
    expect((await prisma.quizAttempt.findUniqueOrThrow({ where: { id: free?.id } })).deadlineAt).toEqual(
      new Date('2026-01-10T18:00:00.000Z'),
    );
    now = new Date('2026-01-10T14:00:00.000Z');
    expect((await students.submit(user(2), free?.id as string)).attempt).toMatchObject({
      submittedAt: now,
      autoSubmitted: false,
    });
  });

  it('makes a start wait for the teacher’s save, and read what it left', async () => {
    await holder.query('BEGIN');
    // What the teacher's writes do first.
    await holder.query('UPDATE quizzes SET "updatedAt" = now() WHERE id = $1', [quizId]);
    const start = settled(students.start(user(0), quizId));
    await waiting(1);
    expect(await attempts()).toHaveLength(0);
    await holder.query('UPDATE quiz_schedules SET "closesAt" = $2 WHERE "quizId" = $1', [
      quizId,
      '2026-01-10 14:00:00',
    ]);
    await holder.query('COMMIT');
    expect((await start).error?.message).toBe('Este quiz ya cerró');
    expect(await attempts()).toHaveLength(0);
  });

  it('makes the teacher’s save wait for a start, and find the quiz started', async () => {
    await holder.query('BEGIN');
    // What a start holds while it inserts.
    await holder.query('SELECT id FROM quizzes WHERE id = $1 FOR SHARE', [quizId]);
    const save = settled(teacher.update(staff, quizId, { oneAtATime: true }));
    await waiting(1);
    // Another start shares the row, so it doesn't wait.
    await students.start(user(0), quizId);
    await holder.query('COMMIT');
    expect((await save).error?.message).toContain('ya no puedes cambiar cómo se muestran');
  });

  /** Holds the only attempt, runs both in that order while they wait for it, and releases it. */
  const queued = async <A, B>(id: string, first: () => Promise<A>, second: () => Promise<B>) => {
    await holder.query('BEGIN');
    await holder.query('SELECT id FROM quiz_attempts WHERE id = $1 FOR UPDATE', [id]);
    const one = settled(first());
    await waiting(1);
    const two = settled(second());
    await waiting(2);
    await holder.query('COMMIT');
    return [await one, await two] as const;
  };

  it('keeps an answer saved before the hand-in, and refuses one that comes after', async () => {
    const id = (await students.start(user(0), quizId)).attempt?.id as string;
    const save = (text: string) => students.saveAnswer(user(0), id, questionId, { text });
    const [saved, handed] = await queued(id, () => save('antes'), () => students.submit(user(0), id));
    expect([saved.error, handed.error]).toEqual([undefined, undefined]);
    expect(handed.value?.attempt?.answeredCount).toBe(1);

    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    const next = (await students.start(user(0), quizId)).attempt?.id as string;
    const [, late] = await queued(
      next,
      () => students.submit(user(0), next),
      () => students.saveAnswer(user(0), next, questionId, { text: 'después' }),
    );
    expect(late.error?.message).toBe('Ya entregaste este quiz');
    expect((await attempts())[0].answers).toEqual([]);
  });

  it('doesn’t undo a hand-in with the job, nor the job with a hand-in', async () => {
    const id = (await students.start(user(0), quizId)).attempt?.id as string;
    const past = new Date(CLOSES.getTime() + 60_000);
    // The student hands in just in time; the job, a minute late, comes after.
    const [, ran] = await queued(
      id,
      () => students.submit(user(0), id),
      async () => {
        now = past;
        return job.handInOutOfTime();
      },
    );
    expect(ran.value).toBe(0);
    expect((await attempts())[0]).toMatchObject({ submittedAt: START, autoSubmitted: false });

    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    now = START;
    const next = (await students.start(user(0), quizId)).attempt?.id as string;
    now = past;
    const [first, second] = await queued(next, () => job.handInOutOfTime(), () => students.submit(user(0), next));
    expect([first.value, second.error]).toEqual([1, undefined]);
    expect((await attempts())[0]).toMatchObject({ submittedAt: CLOSES, autoSubmitted: true });
  });

  describe('grading (ACA-004-S05)', () => {
    const graded = `${tag}-graded`;
    /** Each question is worth 2: the ids of its options, the correct ones first. */
    const QUESTIONS = [
      { key: 'single', type: 'SINGLE_CHOICE', options: 3, correct: 1 },
      { key: 'many', type: 'MULTIPLE_CHOICE', options: 4, correct: 2 },
      { key: 'tf', type: 'TRUE_FALSE', options: 2, correct: 1 },
      { key: 'text', type: 'TEXT', options: 0, correct: 0 },
    ] as const;
    const question = (key: string) => `${graded}-${key}`;
    const option = (key: string, n: number) => `${graded}-${key}-${n}`;
    const attemptOf = (quiz: string, n = 0) =>
      prisma.quizAttempt.findFirstOrThrow({
        where: { quizId: quiz, studentId: ids[n] },
        include: { answers: { orderBy: { questionId: 'asc' } } },
      });
    const score = async (n = 0) => {
      const { score, gradedAt } = await attemptOf(graded, n);
      return [score === null ? null : Number(score), gradedAt];
    };
    let ids: string[];

    /** Student `n`, with these answers and not handed in. */
    const answer = async (n: number, answers: Record<string, { optionIds?: string[]; text?: string }>) => {
      const id = (await students.start(user(n), graded)).attempt?.id as string;
      for (const [key, { optionIds, text }] of Object.entries(answers)) {
        await students.saveAnswer(user(n), id, question(key), {
          ...(optionIds && { optionIds }),
          ...(text !== undefined && { text }),
        });
      }
      return id;
    };
    const right = { single: { optionIds: [option('single', 0)] } };
    const closed = () => (now = new Date(CLOSES.getTime() + 60_000));

    beforeAll(async () => {
      ids = await Promise.all(
        Array.from({ length: STUDENTS }, (_, n) =>
          prisma.student.findFirstOrThrow({ where: { userId: `${tag}-u${n}` }, select: { id: true } }).then((s) => s.id),
        ),
      );
      await prisma.quiz.create({ data: { id: graded, title: graded, organizationId: org, courseId } });
      for (const [position, { key, type, options, correct }] of QUESTIONS.entries()) {
        await prisma.quizQuestion.create({
          data: {
            id: question(key),
            quizId: graded,
            type,
            question: '<p>a</p>',
            points: 2,
            position,
            options: {
              create: Array.from({ length: options }, (_, n) => ({
                id: option(key, n),
                option: `${n}`,
                isCorrect: n < correct,
                position: n,
              })),
            },
          },
        });
      }
    });

    beforeEach(async () => {
      await prisma.quizAttempt.deleteMany({ where: { quizId: graded } });
      await prisma.quizSchedule.deleteMany({ where: { quizId: graded } });
      await prisma.quizSchedule.create({ data: { quizId: graded, classGroupId: group, opensAt: OPENS, closesAt: CLOSES } });
    });

    it.each([
      ['single', 'the correct option', { optionIds: [0] }, 2],
      ['single', 'a wrong one', { optionIds: [1] }, 0],
      ['tf', 'the correct one', { optionIds: [0] }, 2],
      ['tf', 'the wrong one', { optionIds: [1] }, 0],
      ['many', 'exactly the correct ones', { optionIds: [1, 0] }, 2],
      ['many', 'only one of them', { optionIds: [0] }, 0],
      ['many', 'them and a wrong one', { optionIds: [0, 1, 2] }, 0],
      ['many', 'one right and one wrong', { optionIds: [0, 2] }, 0],
      ['many', 'every option', { optionIds: [0, 1, 2, 3] }, 0],
      ['many', 'the wrong ones', { optionIds: [2, 3] }, 0],
      ['text', 'a written answer, which waits', { text: 'porque sí' }, null],
    ])('%s: %s', async (key, _name, given: { optionIds?: number[]; text?: string }, points) => {
      const id = await answer(0, {
        [key]: { optionIds: given.optionIds?.map((n) => option(key, n)), text: given.text },
      });
      await students.submit(user(0), id);
      const attempt = await attemptOf(graded);
      expect(attempt.answers.map((a) => (a.points === null ? null : Number(a.points)))).toEqual([points]);
      expect(await score()).toEqual([points, now]);
    });

    it('sums what there is: nothing for the unanswered, and nothing to wait for in a blank written one', async () => {
      await students.submit(user(0), await answer(0, {}));
      expect(await score()).toEqual([0, START]);
      const id = await answer(1, { ...right, tf: { optionIds: [option('tf', 0)] } });
      // No screen leaves a blank answer, and one that is there gives 0.
      await prisma.quizAnswer.create({ data: { attemptId: id, questionId: question('text'), text: ' \n\t ' } });
      await students.submit(user(1), id);
      expect(await score(1)).toEqual([4, START]);
    });

    it('grades once: the same hand-in, job or read again changes nothing', async () => {
      const id = await answer(0, right);
      await students.submit(user(0), id);
      now = new Date(START.getTime() + 60_000);
      await students.submit(user(0), id);
      await job.handInOutOfTime();
      await students.findOne(user(0), graded);
      expect(await score()).toEqual([2, START]);
    });

    it('grades what was handed in before there was grading', async () => {
      const id = await answer(0, right);
      await prisma.quizAttempt.update({ where: { id }, data: { submittedAt: START } });
      await job.handInOutOfTime();
      expect(await score()).toEqual([2, START]);
    });

    it('grades once when the student hands in while the job runs, either first', async () => {
      const past = new Date(CLOSES.getTime() + 60_000);
      for (const jobFirst of [false, true]) {
        await prisma.quizAttempt.deleteMany({ where: { quizId: graded } });
        now = START;
        const id = await answer(0, right);
        now = past;
        const run = () => job.handInOutOfTime();
        const hand = () => students.submit(user(0), id);
        const [first, second] = await queued<unknown, unknown>(id, jobFirst ? run : hand, jobFirst ? hand : run);
        expect([first.error, second.error]).toEqual([undefined, undefined]);
        expect(await score()).toEqual([2, past]);
      }
    });

    it('grades once with two jobs at the same time', async () => {
      const id = await answer(0, right);
      await prisma.quizAttempt.update({ where: { id }, data: { submittedAt: START } });
      const [first, second] = await queued(id, () => job.handInOutOfTime(), () => job.handInOutOfTime());
      expect([first.error, second.error]).toEqual([undefined, undefined]);
      expect(await score()).toEqual([2, START]);
    });

    it('hands in and grades the others when one can’t be graded, and it later', async () => {
      const broken = await answer(0, right);
      await answer(1, right);
      await prisma.$executeRawUnsafe(`CREATE FUNCTION aca_s05_fail() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN IF NEW."attemptId" = '${broken}' THEN RAISE EXCEPTION 'broken'; END IF; RETURN NEW; END $$`);
      await prisma.$executeRawUnsafe(
        'CREATE TRIGGER aca_s05_fail BEFORE UPDATE ON quiz_answers FOR EACH ROW EXECUTE FUNCTION aca_s05_fail()',
      );
      closed();
      const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        expect(await job.handInOutOfTime()).toBe(2);
        expect(await score(0)).toEqual([null, null]);
        expect(await score(1)).toEqual([2, now]);
        expect(log.mock.calls.flat()).toEqual([expect.stringContaining(`Grading attempt ${broken} failed`)]);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER aca_s05_fail ON quiz_answers');
        await prisma.$executeRawUnsafe('DROP FUNCTION aca_s05_fail()');
        log.mockRestore();
      }
      await gradePending(prisma, now);
      expect(await score(0)).toEqual([2, now]);
    });

    it('lets 40 students hand in at the same second', async () => {
      const started = await Promise.all(Array.from({ length: STUDENTS }, (_, n) => answer(n, right)));
      const durations: number[] = [];
      await Promise.all(
        started.map(async (id, n) => {
          const from = performance.now();
          await students.submit(user(n), id);
          durations.push(performance.now() - from);
        }),
      );
      durations.sort((a, b) => a - b);
      expect(durations[Math.floor(durations.length * 0.95)]).toBeLessThan(2_000);
      const rows = await prisma.quizAttempt.findMany({ where: { quizId: graded } });
      expect(rows.map((a) => Number(a.score))).toEqual(Array(STUDENTS).fill(2));
    }, 60_000);

    it('gives the results of a group, and publishes them', async () => {
      await students.submit(user(0), await answer(0, { ...right, text: { text: ' ' } }));
      closed();
      const page = await results.results(staff, graded);
      expect(page).toMatchObject({
        totalPoints: 8,
        average: 2,
        totals: { students: STUDENTS, handedIn: 1, notStarted: STUDENTS - 1 },
        publish: { canPublish: true },
      });
      expect(page.questions.map((q) => q.correctShare)).toEqual([1, 0, 0, 0]);
      const published = await results.publish(staff, graded, group);
      expect(published.publish).toMatchObject({ published: true, publishedAt: now, publishedBy: 'Ana Ríos' });
      expect((await students.findOne(user(0), graded)).review?.[0]).toMatchObject({ earned: 2 });
    });

    it('makes publishing wait for the teacher’s new closing time, and refuse', async () => {
      closed();
      await holder.query('BEGIN');
      await holder.query('UPDATE quizzes SET "updatedAt" = now() WHERE id = $1', [graded]);
      const publish = settled(results.publish(staff, graded, group));
      await waiting(1);
      await holder.query(`UPDATE quiz_schedules SET "closesAt" = '2026-01-11 00:00:00' WHERE "quizId" = $1`, [graded]);
      await holder.query('COMMIT');
      expect((await publish).error?.message).toContain('todavía no ha cerrado');
    });

    it('makes a new closing time wait for publishing, and find the group published', async () => {
      closed();
      await holder.query('BEGIN');
      // What publishing does first, and then what it writes.
      await holder.query('UPDATE quizzes SET "updatedAt" = now() WHERE id = $1', [graded]);
      await holder.query(`UPDATE quiz_schedules SET "resultsPublishedAt" = now() WHERE "quizId" = $1`, [graded]);
      const move = settled(
        teacher.schedule(staff, graded, { classGroupIds: [group], opensAt: '2026-01-10T08:00', closesAt: '2026-01-12T12:00' }),
      );
      await waiting(1);
      await holder.query('COMMIT');
      expect((await move).error?.message).toContain('ya están publicados');
    });

    it('filters by state as the state is worked out', async () => {
      const times = [
        [OPENS, CLOSES],
        [CLOSES, new Date('2026-01-10T18:00:00Z')],
        [new Date('2026-01-10T18:00:00Z'), new Date('2026-01-10T20:00:00Z')],
      ];
      const each = times.flatMap(([opensAt, closesAt]) =>
        [null, START].map((resultsPublishedAt) => ({ opensAt, closesAt, resultsPublishedAt })),
      );
      const second = await prisma.classGroup.findUniqueOrThrow({ where: { id: group } });
      const other = await prisma.classGroup.create({
        data: { ...second, id: `${group}-b`, name: '7 B', createdAt: undefined, updatedAt: undefined },
      });
      const mixes = [[], ...each.map((a) => [a]), ...each.flatMap((a) => each.map((b) => [a, b]))];
      now = new Date('2026-01-10T16:00:00Z');
      const expected: [string, string][] = [];
      for (const written of [false, true]) {
        for (const [n, mix] of mixes.entries()) {
          const id = `${tag}-mix-${written}-${n}`;
          await prisma.quiz.create({
            data: {
              id,
              title: id,
              organizationId: org,
              courseId,
              questions: {
                create: { type: written ? 'TEXT' : 'SINGLE_CHOICE', question: 'a', points: 1, position: 0 },
              },
              schedules: {
                create: mix.map((schedule, i) => ({ ...schedule, classGroupId: i ? other.id : group })),
              },
            },
          });
          expected.push([id, quizState(mix, written, now)]);
        }
      }
      const found = new Map<string, string[]>();
      for (const state of QUIZ_STATES) {
        const quizzes = await prisma.quiz.findMany({
          where: { id: { startsWith: `${tag}-mix-` }, AND: [quizStateWhere(state, now)] },
          select: { id: true },
        });
        for (const { id } of quizzes) found.set(id, [...(found.get(id) ?? []), state]);
      }
      expect(expected.map(([id]) => [id, found.get(id)])).toEqual(expected.map(([id, state]) => [id, [state]]));
    }, 60_000);
  });

  describe('grading by hand and the answer key (ACA-004-S06)', () => {
    const quiz = `${tag}-marked`;
    const single = `${quiz}-single`;
    const many = `${quiz}-many`;
    const written = `${quiz}-text`;
    const option = (question: string, n: number) => `${question}-${n}`;
    let grading: QuizGradingService;
    let ids: string[];

    const attemptOf = (n = 0) =>
      prisma.quizAttempt.findFirstOrThrow({
        where: { quizId: quiz, studentId: ids[n] },
        include: { answers: { include: { revisions: { orderBy: { createdAt: 'asc' } } } } },
      });
    const answerOf = async (question: string, n = 0) => {
      const answer = (await attemptOf(n)).answers.find((a) => a.questionId === question)!;
      return { ...answer, points: answer.points === null ? null : Number(answer.points) };
    };
    const scoreOf = async (n = 0) => {
      const { score } = await attemptOf(n);
      return score === null ? null : Number(score);
    };
    const version = async (question: string, n = 0) => {
      const detail = await results.attempt(staff, quiz, (await attemptOf(n)).id);
      return detail.questions.find((q) => q.id === question)!.version as string;
    };
    /** The call, ready to make: the version is read before anyone holds a lock. */
    const grade = async (question: string, points: number, reason?: string, n = 0) => {
      const [{ id }, read] = [await answerOf(question, n), await version(question, n)];
      return () => grading.grade(staff, id, { points, reason, version: read });
    };
    const correct = (ids: string[], reason?: string, question = single) =>
      grading.correctKey(staff, quiz, question, { correctOptionIds: ids, reason });

    /** Student `n` answers, by default the first option and a written answer, and doesn't hand in. */
    const answer = async (n: number, choice = 0, text: string | null = 'porque sí') => {
      const id = (await students.start(user(n), quiz)).attempt?.id as string;
      await students.saveAnswer(user(n), id, single, { optionIds: [option(single, choice)] });
      if (text !== null) await students.saveAnswer(user(n), id, written, { text });
      return id;
    };
    const handIn = async (n: number, choice = 0, text: string | null = 'porque sí') =>
      students.submit(user(n), await answer(n, choice, text));
    const closed = () => (now = new Date(CLOSES.getTime() + 60_000));

    /** Holds the quiz's row as a write of the teacher does, queues both in that order, and lets go. */
    const behindTheQuiz = async <A, B>(first: () => Promise<A>, second: () => Promise<B>) => {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM quizzes WHERE id = $1 FOR UPDATE', [quiz]);
      const one = settled(first());
      await waiting(1);
      const two = settled(second());
      await waiting(2);
      await holder.query('COMMIT');
      return [await one, await two] as const;
    };

    beforeAll(async () => {
      grading = new QuizGradingService(prisma as never, clock);
      ids = await Promise.all(
        Array.from({ length: STUDENTS }, (_, n) =>
          prisma.student.findFirstOrThrow({ where: { userId: `${tag}-u${n}` }, select: { id: true } }).then((s) => s.id),
        ),
      );
      await prisma.quiz.create({ data: { id: quiz, title: quiz, organizationId: org, courseId } });
      const questions = [
        { id: single, type: 'SINGLE_CHOICE', options: 3, correct: 1 },
        { id: many, type: 'MULTIPLE_CHOICE', options: 4, correct: 2 },
        { id: written, type: 'TEXT', options: 0, correct: 0 },
      ] as const;
      for (const [position, { id, type, options, correct }] of questions.entries()) {
        await prisma.quizQuestion.create({
          data: {
            id,
            quizId: quiz,
            type,
            question: '<p>a</p>',
            points: 2,
            position,
            options: {
              create: Array.from({ length: options }, (_, n) => ({
                id: option(id, n),
                option: `${n}`,
                isCorrect: n < correct,
                position: n,
              })),
            },
          },
        });
      }
    });

    beforeEach(async () => {
      await prisma.quizAttempt.deleteMany({ where: { quizId: quiz } });
      await prisma.quizSchedule.deleteMany({ where: { quizId: quiz } });
      await prisma.quizSchedule.create({ data: { quizId: quiz, classGroupId: group, opensAt: OPENS, closesAt: CLOSES } });
      for (const [question, right] of [
        [single, [0]],
        [many, [0, 1]],
      ] as const) {
        await prisma.quizQuestionOption.updateMany({ where: { questionId: question }, data: { isCorrect: false } });
        await prisma.quizQuestionOption.updateMany({
          where: { id: { in: right.map((n) => option(question, n)) } },
          data: { isCorrect: true },
        });
      }
    });

    it('lists, grades, works out the score and keeps who did what', async () => {
      await handIn(0);
      await handIn(1, 1, null);
      const page = await grading.toGrade(staff, quiz);
      expect(page).toMatchObject({ classGroupId: group, leftToGrade: 1, questionId: written });
      expect(page.answers).toHaveLength(1);
      const saved = await grading.grade(staff, page.answers[0].id, {
        points: 1.5,
        comment: 'Bien',
        version: page.answers[0].version,
      });
      expect(saved).toMatchObject({ score: 3.5, gradedBy: 'Ana Ríos', leftToGrade: { question: 0, group: 0 } });
      expect(await scoreOf()).toBe(3.5);
      const given = await answerOf(written);
      expect(given).toMatchObject({ points: 1.5, comment: 'Bien', gradedById: staff.userId, gradedAt: now });
      expect(given.revisions).toMatchObject([{ previous: null, reason: null, authorId: staff.userId, createdAt: now }]);
      expect((await grading.toGrade(staff, quiz)).answers[0]).toMatchObject({ points: 1.5, version: saved.version });
    });

    it('grades a closed question again in every attempt, but not what was set by hand', async () => {
      // 0 and 1 chose the right option, 2 and 3 another; 4 has no answer to it and 5 is still answering.
      await handIn(0);
      await handIn(1, 0, null);
      await handIn(2, 1, null);
      await handIn(3, 2, null);
      await students.submit(user(4), (await students.start(user(4), quiz)).attempt?.id as string);
      await answer(5, 1, null);
      await (await grade(single, 1.5, undefined, 1))();

      // The quiz has written questions and nothing is published: no reason is needed yet.
      const effect = { changed: 2, up: 1, down: 1, keptByHand: 1, reasonRequired: false };
      expect(await grading.previewKey(staff, quiz, single, { correctOptionIds: [option(single, 1)] })).toEqual(effect);
      expect(await correct([option(single, 1)], 'Era la segunda')).toEqual(effect);

      expect([await scoreOf(0), await scoreOf(1), await scoreOf(2), await scoreOf(3), await scoreOf(4)]).toEqual([
        // Waiting for the written answer.
        null,
        1.5,
        2,
        0,
        0,
      ]);
      expect((await answerOf(single, 0)).revisions).toMatchObject([{ reason: 'Era la segunda', authorId: staff.userId }]);
      expect(Number((await answerOf(single, 2)).revisions[0].previous)).toBe(0);
      expect((await answerOf(single, 3)).revisions).toEqual([]);
      expect((await answerOf(single, 1)).points).toBe(1.5);
      expect((await answerOf(single, 5)).points).toBeNull();
      expect(await correct([option(single, 1)])).toMatchObject({ changed: 0 });
      await students.submit(user(5), (await attemptOf(5)).id);
      expect((await answerOf(single, 5)).points).toBe(2);
    });

    it('takes exactly the correct options of a multiple choice', async () => {
      const chosen = [[0, 1], [0], [1, 2], [2, 3]];
      for (const [n, options] of chosen.entries()) {
        const id = (await students.start(user(n), quiz)).attempt?.id as string;
        await students.saveAnswer(user(n), id, many, { optionIds: options.map((o) => option(many, o)) });
        await students.submit(user(n), id);
      }
      const key = [option(many, 1), option(many, 2)];
      expect(await correct(key, undefined, many)).toMatchObject({ changed: 2, up: 1, down: 1 });
      expect([await scoreOf(0), await scoreOf(1), await scoreOf(2), await scoreOf(3)]).toEqual([0, 0, 2, 0]);
    });

    it('lets one of two graders of the same answer save, and tells the other', async () => {
      await handIn(0);
      const [first, second] = await behindTheQuiz(await grade(written, 1), await grade(written, 2));
      expect(first.error).toBeUndefined();
      expect(second.error?.message).toContain('cambió mientras la calificabas');
      expect((await answerOf(written)).points).toBe(1);
      expect((await answerOf(written)).revisions).toHaveLength(1);
    });

    it('keeps a grade by hand that comes before the key correction, and refuses one that comes after', async () => {
      await handIn(0);
      const [graded, corrected] = await behindTheQuiz(await grade(single, 1), () => correct([option(single, 1)]));
      expect([graded.error, corrected.error]).toEqual([undefined, undefined]);
      expect(corrected.value).toMatchObject({ changed: 0, keptByHand: 1 });
      expect((await answerOf(single)).points).toBe(1);

      // The key is now the second option: who chose the first has 0, and 2 once it is put back.
      await handIn(1);
      const late = await grade(single, 1, undefined, 1);
      const [, refused] = await behindTheQuiz(() => correct([option(single, 0)]), late);
      expect(refused.error?.message).toContain('cambió mientras la calificabas');
      expect((await answerOf(single, 1)).points).toBe(2);
    });

    it('never leaves an attempt graded with the old key, whoever comes first', async () => {
      const past = new Date(CLOSES.getTime() + 60_000);
      // The correction was sent before the time ran out, so it doesn't hand the attempt in itself.
      const early = new QuizGradingService(prisma as never, { now: () => START });
      for (const [name, run] of [
        ['the student handing in', (id: string) => students.submit(user(0), id)],
        ['the job', () => job.handInOutOfTime()],
      ] as const) {
        for (const correctionFirst of [true, false]) {
          await prisma.quizAttempt.deleteMany({ where: { quizId: quiz } });
          await prisma.quizQuestionOption.updateMany({
            where: { questionId: single },
            data: { isCorrect: false },
          });
          await prisma.quizQuestionOption.update({ where: { id: option(single, 0) }, data: { isCorrect: true } });
          now = START;
          const id = await answer(0, 0, null);
          if (name === 'the job') now = past;
          const hand = () => run(id);
          const sent = correctionFirst ? early : grading;
          const fix = () =>
            sent.correctKey(staff, quiz, single, { correctOptionIds: [option(single, 1)], reason: 'Era la segunda' });
          let outcomes: readonly { error?: Error }[];
          if (correctionFirst) {
            outcomes = await behindTheQuiz<unknown, unknown>(fix, hand);
          } else {
            // Grading holds the quiz's row, shared, and waits for the answer; then the correction waits.
            await holder.query('BEGIN');
            await holder.query('SELECT id FROM quiz_answers WHERE "attemptId" = $1 FOR UPDATE', [id]);
            const first = settled<unknown>(hand());
            await waiting(1);
            const second = settled<unknown>(fix());
            await waiting(2);
            await holder.query('COMMIT');
            outcomes = [await first, await second];
          }
          expect(outcomes.map((o) => o.error)).toEqual([undefined, undefined]);
          expect([name, correctionFirst, (await answerOf(single)).points, await scoreOf()]).toEqual([
            name,
            correctionFirst,
            0,
            0,
          ]);
        }
      }
    });

    it('asks for a reason by the state the change commits with, around publishing and taking back', async () => {
      await handIn(0, 0, ' x ');
      await (await grade(written, 1))();
      closed();
      const publish = () => results.publish(staff, quiz, group);
      const unpublish = () => results.unpublish(staff, quiz, group);

      // Publishing first: the change, which saw nothing published when it was sent, needs a reason.
      const [, refused] = await behindTheQuiz(publish, await grade(written, 2));
      expect(refused.error?.message).toContain('Escribe el motivo');
      expect((await answerOf(written)).points).toBe(1);
      const [, keyRefused] = await behindTheQuiz(publish, () => correct([option(single, 1)]));
      expect(keyRefused.error?.message).toContain('Escribe el motivo');
      // Nobody answered the multiple choice, so no score moves and no reason is asked for.
      const still = await grading.previewKey(staff, quiz, many, { correctOptionIds: [option(many, 2)] });
      expect(still).toMatchObject({ changed: 0, reasonRequired: false });
      await expect(correct([option(many, 2)], undefined, many)).resolves.toEqual(still);

      // Taking them back first: no reason needed.
      const [, saved] = await behindTheQuiz(unpublish, await grade(written, 2));
      expect(saved.error).toBeUndefined();
      await publish();
      const [, keyed] = await behindTheQuiz(unpublish, () => correct([option(single, 1)]));
      expect(keyed.error).toBeUndefined();

      // The change first: publishing then carries it.
      const [change, published] = await behindTheQuiz(await grade(written, 0.5), publish);
      expect([change.error, published.error]).toEqual([undefined, undefined]);
      expect((await students.findOne(user(0), quiz)).result).toMatchObject({ status: 'SCORED', score: 0.5 });
    });

    it('corrects the key of 40 attempts while they are handed in, without deadlocks', async () => {
      const started = await Promise.all(Array.from({ length: STUDENTS }, (_, n) => answer(n)));
      await Promise.all(started.slice(0, 20).map((id, n) => students.submit(user(n), id)));
      const rest = started.slice(20).map((id, n) => students.submit(user(n + 20), id));
      await Promise.all([...rest, correct([option(single, 1)], 'Era la segunda'), job.handInOutOfTime()]);
      const rows = await prisma.quizAnswer.findMany({ where: { questionId: single, attempt: { quizId: quiz } } });
      expect(rows.map((a) => Number(a.points))).toEqual(Array(STUDENTS).fill(0));
    }, 60_000);
  });
});
