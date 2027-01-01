import { PrismaClient } from '@generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { TeacherHomeService } from '../home/teacher-home.service';
import { QuizExtensionInput } from './dto/quiz.input';
import { QuizExtensionsService } from './quiz-extensions.service';
import { QuizGradingService } from './quiz-grading.service';
import { QuizResultsService } from './quiz-results.service';
import { admin, session } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * More time and another chance (ACA-004-S09) against a real Postgres: the races with the student, the
 * statements in SQL and the cascades. Runs only when QUIZ_ATTEMPTS_TEST_DATABASE_URL points at a migrated
 * database whose name contains "e2e" or "test"; skipped otherwise. It writes its own school and removes it.
 */
const url = process.env['QUIZ_ATTEMPTS_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;
/** Names this file's connections, so `waiting` doesn't count another spec's, running beside it. */
const connection = { connectionString: url, application_name: 'aca-extensions-spec' };

describeDb('more time and another chance against Postgres @FR-ACA-004.22', () => {
  const tag = `aca-s09-${Date.now()}`;
  const org = `${tag}-org`;
  const quizId = `${tag}-quiz`;
  const single = `${tag}-single`;
  const written = `${tag}-written`;
  const group = `${tag}-group`;
  const OPENS = new Date('2027-01-10T13:00:00.000Z');
  /** 10:00 in Panama. */
  const CLOSES = new Date('2027-01-10T15:00:00.000Z');
  const START = new Date('2027-01-10T14:00:00.000Z');
  const TOMORROW = '2027-01-11T10:00';
  const TOMORROW_AT = new Date('2027-01-11T15:00:00.000Z');
  const minutes = (from: Date, n: number) => new Date(from.getTime() + n * 60_000);
  let now = START;
  const clock = { now: () => now };

  let prisma: PrismaClient;
  let holder: Client;
  let watcher: Client;
  let students: StudentQuizzesService;
  let teacher: QuizzesService;
  let results: QuizResultsService;
  let grading: QuizGradingService;
  let extensions: QuizExtensionsService;
  let schoolId: string;
  let planId: string;
  let courseId: string;
  let householdId: string;
  let studentId: string;

  const user = session(`${tag}-u0`, 'STUDENT', org);
  const staff = { ...admin, userId: `${tag}-admin`, organizationId: org };
  const attempts = () =>
    prisma.quizAttempt.findMany({ where: { quizId }, include: { answers: true }, orderBy: { number: 'asc' } });
  const saved = () => prisma.quizExtension.findMany({ where: { quizId } });
  const told = (type?: string) =>
    prisma.notification.findMany({ where: { organizationId: org, recipientId: user.userId, ...(type && { type }) } });

  const newStudent = async (n: number) => {
    await prisma.user.create({
      data: { id: `${tag}-u${n}`, email: `${tag}-${n}@e2e.test`, firstName: 'E', lastName: 'E', password: 'x' },
    });
    const student = await prisma.student.create({
      data: {
        schoolId,
        userId: `${tag}-u${n}`,
        organizationId: org,
        classGroupId: group,
        householdId,
        firstName: 'E',
        fatherName: `${n}`,
        studentCode: `E-${n}`,
        documentId: `${n}`,
        birthDate: new Date('2014-01-01'),
        gender: 'FEMALE',
        courseEnrollments: { create: { courseId, source: 'PLAN' } },
      },
    });
    return student.id;
  };

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ ...connection, options: '-c timezone=America/Panama' }) });
    holder = new Client(connection);
    watcher = new Client(connection);
    await Promise.all([holder.connect(), watcher.connect()]);
    students = new StudentQuizzesService(prisma as never, clock);
    teacher = new QuizzesService(prisma as never, clock);
    results = new QuizResultsService(prisma as never, clock);
    grading = new QuizGradingService(prisma as never, clock);
    extensions = new QuizExtensionsService(prisma as never, results, clock);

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
    schoolId = school.id;
    const degree = await prisma.degree.create({ data: { schoolId, name: tag, shortName: 'D' } });
    const subject = await prisma.subject.create({ data: { organizationId: org, name: tag, code: 'M' } });
    const plan = await prisma.studyPlan.create({
      data: { schoolId, degreeId: degree.id, name: tag, shortName: 'P', level: 7 },
    });
    planId = plan.id;
    await prisma.user.create({
      data: { id: staff.userId, email: `${tag}@e2e.test`, firstName: 'Ana', lastName: 'Ríos', password: 'x' },
    });
    const owner = await prisma.teacher.create({
      data: { organizationId: org, firstName: 'Ana', fatherName: 'Ríos', gender: 'FEMALE', userId: staff.userId },
    });
    courseId = (
      await prisma.course.create({
        data: {
          schoolId,
          organizationId: org,
          name: tag,
          code: 'M7',
          shortName: 'M7',
          subjectId: subject.id,
          studyPlanId: planId,
          teacherId: owner.id,
        },
      })
    ).id;
    await prisma.classGroup.create({
      data: { id: group, schoolId, organizationId: org, name: '7 A', studyPlanId: planId, active: true },
    });
    householdId = (await prisma.household.create({ data: { organizationId: org, name: tag } })).id;
    studentId = await newStudent(0);
  }, 120_000);

  /** One single choice and, if asked, a written question, for the group. */
  const seed = async ({ limit = null as number | null, text = false } = {}) => {
    await prisma.quiz.create({
      data: { id: quizId, title: tag, organizationId: org, courseId, timeLimitMinutes: limit },
    });
    await prisma.quizQuestion.create({
      data: {
        id: single,
        quizId,
        type: 'SINGLE_CHOICE',
        question: '<p>a</p>',
        points: 1,
        position: 0,
        options: {
          create: [
            { id: `${single}-0`, option: 'a', isCorrect: true, position: 0 },
            { id: `${single}-1`, option: 'b', isCorrect: false, position: 1 },
          ],
        },
      },
    });
    if (text) {
      await prisma.quizQuestion.create({
        data: { id: written, quizId, type: 'TEXT', question: '<p>b</p>', points: 1, position: 1 },
      });
    }
    await prisma.quizSchedule.create({ data: { quizId, classGroupId: group, opensAt: OPENS, closesAt: CLOSES } });
  };

  const clear = async () => {
    await prisma.quizAttempt.deleteMany({ where: { quiz: { organizationId: org } } });
    await prisma.quiz.deleteMany({ where: { organizationId: org } });
  };

  beforeEach(async () => {
    now = START;
    await clear();
  });

  afterAll(async () => {
    await clear();
    await prisma.student.deleteMany({ where: { organizationId: org } });
    await prisma.course.deleteMany({ where: { organizationId: org } });
    await prisma.organization.delete({ where: { id: org } });
    await prisma.user.deleteMany({ where: { id: { startsWith: tag } } });
    await prisma.$disconnect();
    await Promise.all([holder.end(), watcher.end()]);
  }, 60_000);

  const give = (change: Partial<QuizExtensionInput> = {}) =>
    extensions.give(staff, quizId, {
      classGroupId: group,
      studentId,
      number: 1,
      closesAt: null,
      extraMinutes: 10,
      reason: 'Motivo',
      ...change,
    });
  const start = () => students.start(user, quizId);
  const save = (id: string, text: string) => students.saveAnswer(user, id, written, { text });
  const takeAll = async (text?: string) => {
    const id = (await start()).attempt?.id as string;
    await students.saveAnswer(user, id, single, { optionIds: [`${single}-0`] });
    if (text) await save(id, text);
    await students.submit(user, id);
    return id;
  };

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
  const settled = <T>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ value, error: undefined }),
      (error: Error) => ({ value: undefined, error }),
    );
  /** Holds a row, queues both in that order behind it, and lets go. */
  const queued = async <A, B>(
    table: 'quizzes' | 'quiz_attempts',
    id: string,
    first: () => Promise<A>,
    second: () => Promise<B>,
  ) => {
    await holder.query('BEGIN');
    await holder.query(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    const one = settled(first());
    await waiting(1);
    const two = settled(second());
    await waiting(2);
    await holder.query('COMMIT');
    return [await one, await two] as const;
  };

  it.each([
    ['the teacher', true],
    ['the student', false],
  ])('gives more time while the student saves, %s first, and loses nothing', async (_name, teacherFirst) => {
    await seed({ limit: 20, text: true });
    const id = (await start()).attempt?.id as string;
    // In the seconds of grace: the most it can be crossed.
    now = new Date(minutes(START, 20).getTime() + 5_000);
    const runs: [() => Promise<unknown>, () => Promise<unknown>] = [() => give(), () => save(id, 'al final')];
    if (!teacherFirst) runs.reverse();
    const outcomes = await queued('quiz_attempts', id, ...runs);

    expect(outcomes.map((o) => o.error)).toEqual([undefined, undefined]);
    const [attempt] = await attempts();
    expect(attempt).toMatchObject({ deadlineAt: minutes(START, 30), submittedAt: null });
    expect(attempt.answers).toMatchObject([{ text: 'al final' }]);
  });

  it.each([
    ['the teacher', true],
    ['the student', false],
  ])('never brings back what ran out of time, with a late save and %s first', async (_name, teacherFirst) => {
    await seed({ limit: 20, text: true });
    const id = (await start()).attempt?.id as string;
    now = minutes(START, 21);
    const runs: [() => Promise<unknown>, () => Promise<unknown>] = [() => give(), () => save(id, 'tarde')];
    if (!teacherFirst) runs.reverse();
    const outcomes = await queued('quiz_attempts', id, ...runs);
    const errors = teacherFirst
      ? outcomes.map((o) => o.error?.message)
      : outcomes.map((o) => o.error?.message).reverse();

    expect(errors).toEqual([
      'El estudiante comenzó o entregó mientras tanto; revisa antes de guardar',
      'Se acabó el tiempo',
    ]);
    expect(await saved()).toEqual([]);
    expect((await attempts())[0]).toMatchObject({ submittedAt: minutes(START, 20), autoSubmitted: true });
  });

  it('gives more time while the student hands in, in both orders', async () => {
    await seed({ limit: 20 });
    const first = (await start()).attempt?.id as string;
    const [given, handed] = await queued(
      'quiz_attempts',
      first,
      () => give(),
      () => students.submit(user, first),
    );
    expect([given.error, handed.error]).toEqual([undefined, undefined]);
    expect((await attempts())[0].submittedAt).toEqual(now);
    expect((await attempts())[0].deadlineAt).toEqual(minutes(START, 30));

    await prisma.quizExtension.deleteMany({ where: { quizId } });
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    const next = (await start()).attempt?.id as string;
    const [submitted, late] = await queued(
      'quiz_attempts',
      next,
      () => students.submit(user, next),
      () => give(),
    );
    expect(submitted.error).toBeUndefined();
    expect(late.error?.message).toContain('comenzó o entregó mientras tanto');
    expect(await saved()).toEqual([]);
    expect((await attempts())[0].deadlineAt).toEqual(minutes(START, 20));
  });

  it.each([
    ['the teacher', true],
    ['the student', false],
  ])('gives more time while the student starts, %s first', async (_name, teacherFirst) => {
    await seed({ limit: 20 });
    const runs: [() => Promise<unknown>, () => Promise<unknown>] = [() => give(), start];
    if (!teacherFirst) runs.reverse();
    const outcomes = await queued('quizzes', quizId, ...runs);

    expect(outcomes.map((o) => o.error)).toEqual([undefined, undefined]);
    expect(await attempts()).toMatchObject([{ number: 1, deadlineAt: minutes(START, 30) }]);
  });

  it('gives one second attempt to many simultaneous starts, and replaces the first', async () => {
    await seed();
    await takeAll();
    await give({ number: 2, closesAt: TOMORROW, extraMinutes: 0 });
    const started = await Promise.all(Array.from({ length: 10 }, start));

    expect(new Set(started.map((s) => s.attempt?.id)).size).toBe(1);
    const rows = await attempts();
    expect(rows.map((a) => [a.number, a.supersededAt])).toEqual([
      [1, START],
      [2, null],
    ]);
    expect(rows[1].deadlineAt).toEqual(TOMORROW_AT);
  });

  it('keeps one of two extensions given at once, and tells the student once', async () => {
    await seed({ limit: 20 });
    await Promise.all([give({ extraMinutes: 5 }), give({ extraMinutes: 15, closesAt: TOMORROW })]);

    expect(await saved()).toHaveLength(1);
    expect(await told()).toHaveLength(1);
    const [{ extraMinutes }] = await saved();
    expect((await told())[0].params).toMatchObject({ minutes: 20 + extraMinutes });
  });

  it('moves each deadline with its own minutes and later closing', async () => {
    await seed({ limit: 60 });
    const other = await newStudent(1);
    const second = session(`${tag}-u1`, 'STUDENT', org);
    await give({ extraMinutes: 30, closesAt: TOMORROW });
    await start();
    await students.start(second, quizId);
    const schedule = (closesAt: string) =>
      teacher.schedule(staff, quizId, { classGroupIds: [group], opensAt: '2027-01-10T08:00', closesAt });
    const deadlines = async () => {
      const rows = await prisma.quizAttempt.findMany({ where: { quizId } });
      return [studentId, other].map((id) => rows.find((a) => a.studentId === id)?.deadlineAt);
    };

    await schedule('2027-01-10T09:30');
    expect(await deadlines()).toEqual([minutes(START, 90), minutes(START, 30)]);
    await schedule('2027-01-12T09:00');
    expect(await deadlines()).toEqual([minutes(START, 90), minutes(START, 60)]);
    await prisma.student.delete({ where: { id: other } });
    await prisma.user.delete({ where: { id: second.userId } });
  });

  it('takes nothing of an extension left on another group’s schedule', async () => {
    await seed({ limit: 60 });
    const other = `${tag}-group-b`;
    await prisma.classGroup.create({
      data: { id: other, schoolId, organizationId: org, name: '7 B', studyPlanId: planId, active: true },
    });
    const left = await prisma.quizSchedule.create({
      data: { quizId, classGroupId: other, opensAt: OPENS, closesAt: minutes(START, -5) },
    });
    await prisma.quizExtension.create({
      data: { quizId, scheduleId: left.id, studentId, number: 1, extraMinutes: 30, reason: 'abc' },
    });
    await start();
    // The one of the other schedule has ended: theirs is this group's.
    await teacher.schedule(staff, quizId, {
      classGroupIds: [group],
      opensAt: '2027-01-10T08:00',
      closesAt: '2027-01-12T09:00',
    });
    expect((await attempts())[0].deadlineAt).toEqual(minutes(START, 60));
    await prisma.quizSchedule.delete({ where: { id: left.id } });
    await prisma.classGroup.delete({ where: { id: other } });
  });

  it('counts only the attempts that stand, in the results, the home and the key', async () => {
    await seed({ text: true });
    await takeAll('primera');
    const home = new TeacherHomeService(prisma as never, clock);
    const left = async () =>
      (await home.summary({ ...staff, permissions: ['MANAGE_QUIZZES'] }, schoolId)).quizzes?.answersToGrade;
    expect(await left()).toBe(1);
    await give({ number: 2, closesAt: TOMORROW, extraMinutes: 0 });
    // Until it starts, the first one counts.
    expect(await left()).toBe(1);
    await start();

    expect(await left()).toBe(0);
    const page = await results.results(staff, quizId);
    expect(page.totals).toMatchObject({ handedIn: 0, inProgress: 1, leftToGrade: 0 });
    expect(page.students[0]).toMatchObject({ attemptNumber: 2, earlier: [{ number: 1, score: null }] });
    expect((await grading.toGrade(staff, quizId)).answers).toEqual([]);
    const key = { correctOptionIds: [`${single}-1`] };
    expect(await grading.previewKey(staff, quizId, single, key)).toMatchObject({ changed: 0, down: 0 });
    await grading.correctKey(staff, quizId, single, key);
    const [first] = await attempts();
    expect(first.answers.map((a) => Number(a.points ?? -1)).sort()).toEqual([-1, 0]);
  });

  it('publishes without the one with more time, and tells them once their score is ready', async () => {
    await seed({ text: true });
    await give({ closesAt: TOMORROW, extraMinutes: 0 });
    const id = (await start()).attempt?.id as string;
    await save(id, 'porque sí');
    now = minutes(CLOSES, 1);
    await expect(results.publish(staff, quizId, group)).resolves.toMatchObject({ publish: { published: true } });
    expect(await told('QUIZ_RESULTS')).toEqual([]);

    await students.submit(user, id);
    expect(await told('QUIZ_RESULTS')).toEqual([]);
    const [answer] = (await grading.toGrade(staff, quizId)).answers;
    expect(answer.reasonRequired).toBe(false);
    await grading.grade(staff, answer.id, { points: 1, version: answer.version });
    expect(await told('QUIZ_RESULTS')).toHaveLength(1);

    // A later one with nothing to grade: told as it is graded.
    await give({ number: 2, closesAt: TOMORROW, extraMinutes: 0 });
    await takeAll();
    expect(await told('QUIZ_RESULTS')).toHaveLength(1);
    expect((await students.findOne(user, quizId)).result).toMatchObject({ status: 'SCORED', score: 1 });
  });

  it('opens a closed quiz on the home with the own closing', async () => {
    await seed();
    now = minutes(CLOSES, 60);
    const soon = async () => (await students.findAll(user, true)).data;
    expect(await soon()).toEqual([]);
    await give({ closesAt: TOMORROW, extraMinutes: 0 });
    expect(await soon()).toMatchObject([{ status: 'OPEN', closesAt: TOMORROW_AT }]);
    await takeAll();
    expect(await soon()).toEqual([]);
  });

  it.each([
    ['the student', () => prisma.student.delete({ where: { id: studentId } })],
    ['the schedule', () => prisma.quizSchedule.deleteMany({ where: { quizId } })],
    ['the quiz', () => prisma.quiz.delete({ where: { id: quizId } })],
  ])('goes with %s', async (what, remove) => {
    await seed();
    await give({ closesAt: TOMORROW, extraMinutes: 0 });
    expect(await saved()).toHaveLength(1);
    await remove();
    expect(await saved()).toEqual([]);
    if (what === 'the student') studentId = await newStudentAgain();
  });

  /** The first student is used by every test: back as it was. */
  const newStudentAgain = async () => {
    await prisma.user.delete({ where: { id: user.userId } });
    return newStudent(0);
  };
});
