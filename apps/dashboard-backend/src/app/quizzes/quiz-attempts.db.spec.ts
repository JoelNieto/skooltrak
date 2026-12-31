import { PrismaClient } from '@generated/prisma';
import { ConflictException } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { assertNoQuizAttempts } from './quiz-delete-guard';
import { admin, session } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * The races of an attempt against a real Postgres (BR-ACA-004.8, .9). Runs only when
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

  const user = (n: number) => session(`${tag}-u${n}`, 'STUDENT', org);
  const staff = { ...admin, organizationId: org };
  const attempts = () => prisma.quizAttempt.findMany({ where: { quizId }, include: { answers: true } });

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, options }) });
    holder = new Client({ connectionString: url });
    watcher = new Client({ connectionString: url });
    await Promise.all([holder.connect(), watcher.connect()]);
    students = new StudentQuizzesService(prisma as never, clock);
    teacher = new QuizzesService(prisma as never, clock);
    job = new QuizDeadlinesService(prisma as never, clock);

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
    const group = await prisma.classGroup.create({
      data: { ...at, id: `${tag}-group`, organizationId: org, name: '7 A', studyPlanId: plan.id, active: true },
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
          classGroupId: group.id,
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
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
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
});
