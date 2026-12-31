import { PrismaClient } from '@generated/prisma';
import { ConflictException, Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { assertNoQuizAttempts } from './quiz-delete-guard';
import { gradePending } from './quiz-grading';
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

// Away from UTC, so that a time written or read on the session's clock shows.
const options = '-c timezone=America/Panama';

describeDb('quiz attempts against Postgres', () => {
  const tag = `aca-s04-${Date.now()}`;
  const org = `${tag}-org`;
  const quizId = `${tag}-quiz`;
  const questionId = `${tag}-question`;
  const STUDENTS = 40;
  const OPENS = new Date('2027-01-10T13:00:00.000Z');
  const CLOSES = new Date('2027-01-10T15:00:00.000Z');
  const START = new Date('2027-01-10T14:00:00.000Z');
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
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, options }) });
    holder = new Client({ connectionString: url });
    watcher = new Client({ connectionString: url });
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
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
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
    const deadline = new Date('2027-01-10T14:30:00.000Z');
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
      teacher.schedule(staff, quizId, { classGroupIds: [`${tag}-group`], opensAt: '2027-01-10T08:00', closesAt });
    const deadlineOf = async () =>
      (await prisma.quizAttempt.findUniqueOrThrow({ where: { id: other?.id } })).deadlineAt;
    await closing('2027-01-10T09:20');
    expect(await deadlineOf()).toEqual(new Date('2027-01-10T14:20:00.000Z'));
    await closing('2027-01-10T12:00');
    expect(await deadlineOf()).toEqual(deadline);
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    await prisma.quiz.update({ where: { id: quizId }, data: { timeLimitMinutes: null } });
    const free = (await students.start(user(2), quizId)).attempt;
    await closing('2027-01-10T13:00');
    expect((await prisma.quizAttempt.findUniqueOrThrow({ where: { id: free?.id } })).deadlineAt).toEqual(
      new Date('2027-01-10T18:00:00.000Z'),
    );
    now = new Date('2027-01-10T14:00:00.000Z');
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
      '2027-01-10 14:00:00',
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
      await holder.query(`UPDATE quiz_schedules SET "closesAt" = '2027-01-11 00:00:00' WHERE "quizId" = $1`, [graded]);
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
        teacher.schedule(staff, graded, { classGroupIds: [group], opensAt: '2027-01-10T08:00', closesAt: '2027-01-12T12:00' }),
      );
      await waiting(1);
      await holder.query('COMMIT');
      expect((await move).error?.message).toContain('ya están publicados');
    });

    it('filters by state as the state is worked out', async () => {
      const times = [
        [OPENS, CLOSES],
        [CLOSES, new Date('2027-01-10T18:00:00Z')],
        [new Date('2027-01-10T18:00:00Z'), new Date('2027-01-10T20:00:00Z')],
      ];
      const each = times.flatMap(([opensAt, closesAt]) =>
        [null, START].map((resultsPublishedAt) => ({ opensAt, closesAt, resultsPublishedAt })),
      );
      const second = await prisma.classGroup.findUniqueOrThrow({ where: { id: group } });
      const other = await prisma.classGroup.create({
        data: { ...second, id: `${group}-b`, name: '7 B', createdAt: undefined, updatedAt: undefined },
      });
      const mixes = [[], ...each.map((a) => [a]), ...each.flatMap((a) => each.map((b) => [a, b]))];
      now = new Date('2027-01-10T16:00:00Z');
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
});
