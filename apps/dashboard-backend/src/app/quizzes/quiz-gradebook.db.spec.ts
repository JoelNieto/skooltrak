import { PrismaClient } from '@generated/prisma';
import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { GradebookService } from '../gradebook/gradebook.service';
import { GradeAccessService } from '../grades/grade-access.service';
import { QuizGradebookService } from './quiz-gradebook.service';
import { QuizResultsService } from './quiz-results.service';
import { admin } from './quiz-store.fake';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * Sending the scores of a quiz to the gradebook (ACA-004 FR .18, .19) against a real Postgres, alone and
 * against what can happen at the same time. Runs only when QUIZ_ATTEMPTS_TEST_DATABASE_URL points at a
 * migrated database whose name contains "e2e" or "test"; skipped otherwise. It writes its own school and
 * removes it.
 */
const url = process.env['QUIZ_ATTEMPTS_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;
/** Names this file's connections, so `waiting` doesn't count another spec's, running beside it. */
const connection = { connectionString: url, application_name: 'aca-gradebook-spec' };

describeDb('quiz scores to the gradebook against Postgres @FR-ACA-004.18 @FR-ACA-004.19', () => {
  const tag = `aca-s07-${Date.now()}`;
  const org = `${tag}-org`;
  const quizId = `${tag}-quiz`;
  const group = `${tag}-group`;
  const STUDENTS = 40;
  const CHANGED = 'Las notas cambiaron mientras decidías; revísalas antes de enviar';
  const CONFLICT = 'Otra persona cambió estas notas; revisa antes de guardar';
  const now = new Date('2027-01-10T16:00:00.000Z');
  const clock = { now: () => now };
  const staff = { ...admin, userId: `${tag}-admin`, organizationId: org };

  let prisma: PrismaClient;
  let holder: Client;
  let watcher: Client;
  let service: QuizGradebookService;
  let gradebook: GradebookService;
  let results: QuizResultsService;
  let courseId: string;
  let bucketId: string;
  let periodId: string;
  const ids: string[] = [];

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    prisma = new PrismaClient({ adapter: new PrismaPg(connection) });
    holder = new Client(connection);
    watcher = new Client(connection);
    await Promise.all([holder.connect(), watcher.connect()]);
    const access = new GradeAccessService(prisma as never);
    service = new QuizGradebookService(prisma as never, access, clock);
    gradebook = new GradebookService(prisma as never, access, clock, { notifyPublished: jest.fn() } as never);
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
        currentYear: 2027,
      },
    });
    const at = { schoolId: school.id };
    const degree = await prisma.degree.create({ data: { ...at, name: tag, shortName: 'D' } });
    const subject = await prisma.subject.create({ data: { organizationId: org, name: tag, code: 'M' } });
    const metric = await prisma.gradeMetric.create({
      data: { name: tag, minimum: 1, maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
    });
    const plan = await prisma.studyPlan.create({
      data: { ...at, degreeId: degree.id, name: tag, shortName: 'P', level: 7, gradeMetricId: metric.id },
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
    bucketId = (await prisma.gradeBucket.create({ data: { courseId, name: 'Pruebas', weight: 100 } })).id;
    periodId = (
      await prisma.period.create({
        data: {
          ...at,
          year: 2027,
          name: 'Trimestre 1',
          shortName: 'T1',
          startDate: new Date('2027-01-04'),
          endDate: new Date('2027-04-02'),
        },
      })
    ).id;
    await prisma.user.create({
      data: { id: staff.userId, email: `${tag}@e2e.test`, firstName: 'Ana', lastName: 'Ríos', password: 'x' },
    });
    await prisma.classGroup.create({
      data: { ...at, id: group, organizationId: org, name: '7 A', studyPlanId: plan.id, active: true },
    });
    const household = await prisma.household.create({ data: { organizationId: org, name: tag } });
    for (let n = 0; n < STUDENTS; n++) {
      const student = await prisma.student.create({
        data: {
          ...at,
          organizationId: org,
          classGroupId: group,
          householdId: household.id,
          firstName: 'E',
          fatherName: `${n}`.padStart(2, '0'),
          studentCode: `E-${n}`,
          documentId: `${n}`,
          birthDate: new Date('2014-01-01'),
          gender: 'FEMALE',
          courseEnrollments: { create: { courseId, source: 'PLAN' } },
        },
      });
      ids.push(student.id);
    }
    await prisma.quiz.create({
      data: {
        id: quizId,
        title: tag,
        organizationId: org,
        courseId,
        questions: {
          create: [
            { type: 'SINGLE_CHOICE', question: 'a', points: 2, position: 0 },
            { type: 'TEXT', question: 'b', points: 2, position: 1 },
          ],
        },
        schedules: {
          create: { classGroupId: group, opensAt: new Date('2027-01-10T13:00:00Z'), closesAt: new Date('2027-01-10T15:00:00Z') },
        },
      },
    });
  }, 120_000);

  /** Every student handed in with 2 of 4 points, the results are out and there is no column yet. */
  beforeEach(async () => {
    await prisma.grade.deleteMany({ where: { courseId } });
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    await prisma.quiz.update({ where: { id: quizId }, data: { counts: true, bucketId, periodId } });
    const schedule = await prisma.quizSchedule.findFirstOrThrow({ where: { quizId } });
    await prisma.quizSchedule.update({ where: { id: schedule.id }, data: { resultsPublishedAt: now } });
    const at = new Date('2027-01-10T14:00:00Z');
    await prisma.quizAttempt.createMany({
      data: ids.map((studentId) => ({
        quizId,
        scheduleId: schedule.id,
        studentId,
        startedAt: at,
        deadlineAt: at,
        submittedAt: at,
        gradedAt: at,
        score: 2,
      })),
    });
  });

  afterAll(async () => {
    await prisma.grade.deleteMany({ where: { courseId } });
    await prisma.quizAttempt.deleteMany({ where: { quiz: { organizationId: org } } });
    await prisma.quiz.deleteMany({ where: { organizationId: org } });
    await prisma.student.deleteMany({ where: { organizationId: org } });
    await prisma.course.deleteMany({ where: { organizationId: org } });
    await prisma.organization.delete({ where: { id: org } });
    await prisma.gradeMetric.deleteMany({ where: { name: tag } });
    await prisma.user.deleteMany({ where: { id: { startsWith: tag } } });
    await prisma.$disconnect();
    await Promise.all([holder.end(), watcher.end()]);
    jest.restoreAllMocks();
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
  /** Both behind a row held from outside, in this order; then the row is let go. */
  const queued = async (lock: string, id: string, first: () => Promise<unknown>, second: () => Promise<unknown>) => {
    await holder.query('BEGIN');
    await holder.query(lock, [id]);
    const one = settled(first());
    await waiting(1);
    const two = settled(second());
    await waiting(2);
    await holder.query('COMMIT');
    return [await one, await two] as const;
  };
  const QUIZ_ROW = 'SELECT id FROM quizzes WHERE id = $1 FOR UPDATE';
  const COLUMN_ROW = 'SELECT id FROM grades WHERE id = $1 FOR NO KEY UPDATE';
  const CELL_ROW = 'SELECT id FROM student_grades WHERE id = $1 FOR UPDATE';

  const read = () => service.gradebook(staff, quizId);
  /** The sending of what the list shows now, of everyone or of the first `count`. */
  const prepared = async (reason?: string, count = STUDENTS) => {
    const cells = (await read()).cells.slice(0, count).map(({ studentId, grade, version }) => ({ studentId, grade, version }));
    return () => service.send(staff, quizId, { cells, ...(reason && { reason }) });
  };
  const send = async (reason?: string) => (await prepared(reason))();
  const column = () => prisma.grade.findUniqueOrThrow({ where: { quizId }, include: { studentGrades: true } });
  const cellOf = async (studentId: string) =>
    prisma.studentGrade.findFirstOrThrow({
      where: { studentId, grade: { quizId } },
      include: { revisions: true },
    });
  const rescore = (score: number) => prisma.quizAttempt.updateMany({ where: { quizId }, data: { score } });
  /** A save of these students' cells in the gradebook, as its page loads them. */
  const save = async (students: string[], score: number, reason?: string) => {
    const { id, studentGrades } = await column();
    const cells = students.map((studentId) => ({
      gradeId: id,
      studentId,
      score,
      updatedAt: studentGrades.find((row) => row.studentId === studentId)?.updatedAt.toISOString() ?? null,
    }));
    return () => gradebook.saveCells(staff, courseId, { periodId, cells, ...(reason && { reason }) });
  };

  it('makes the column and shows it in the gradebook with its quiz', async () => {
    const state = await send();
    expect(state.cells.map((c) => c.change)).toEqual(Array(STUDENTS).fill('SAME'));
    const made = await column();
    expect(made).toMatchObject({ title: tag, published: false, date: new Date('2027-01-10T12:00:00Z') });
    expect(made.studentGrades.map((row) => Number(row.score))).toEqual(Array(STUDENTS).fill(3));
    const page = await gradebook.gradebook(staff, courseId, { periodId });
    expect(page.buckets[0].columns).toMatchObject([{ quiz: { id: quizId, title: tag }, assignment: null }]);
  });

  it('makes one column when two send at once, and refuses the second', async () => {
    const one = await prepared();
    const two = await prepared();
    const [first, second] = await queued(QUIZ_ROW, quizId, one, two);
    expect([first.error, second.error?.message]).toEqual([undefined, CHANGED]);
    expect(await prisma.grade.count({ where: { courseId } })).toBe(1);
  });

  it('asks for the reason when the column is published first, and keeps the revisions', async () => {
    await send();
    await rescore(3);
    const { id } = await column();
    const publish = () => gradebook.publish(staff, courseId, [id]);
    const [published, refused] = await queued(COLUMN_ROW, id, publish, await prepared());
    expect(published.error).toBeUndefined();
    expect(refused.error?.message).toBe('Indica el motivo del cambio');
    expect(Number((await cellOf(ids[0])).score)).toBe(3);

    await send('Se corrigió la clave');
    const cell = await cellOf(ids[0]);
    expect([Number(cell.score), cell.revisions.map((r) => [Number(r.previousScore), r.reason])]).toEqual([
      4,
      [[3, 'Se corrigió la clave']],
    ]);
  });

  it('publishes with the new scores when they are sent first', async () => {
    await send();
    await rescore(3);
    const { id, studentGrades } = await column();
    const [sent, published] = await queued(CELL_ROW, studentGrades[0].id, await prepared(), () =>
      gradebook.publish(staff, courseId, [id]),
    );
    expect([sent.error, published.error]).toEqual([undefined, undefined]);
    expect(await column()).toMatchObject({ published: true });
    const cell = await cellOf(ids[0]);
    expect([Number(cell.score), cell.revisions]).toEqual([4, []]);
  });

  it.each([true, false])('lets a save of the same cell and a sending cross, save first: %s', async (saveFirst) => {
    await send();
    await rescore(3);
    const saving = await save([ids[0]], 5);
    const sending = await prepared();
    const row = (await cellOf(ids[0])).id;
    const [first, second] = await queued(CELL_ROW, row, saveFirst ? saving : sending, saveFirst ? sending : saving);
    expect([first.error, second.error?.message]).toEqual([undefined, saveFirst ? CHANGED : CONFLICT]);
    // The one that came first is there, whole: a refused sending writes none of its cells.
    expect(Number((await cellOf(ids[0])).score)).toBe(saveFirst ? 5 : 4);
    expect(Number((await cellOf(ids[1])).score)).toBe(saveFirst ? 3 : 4);
  });

  it.each([true, false])('lets the results be taken back around a sending, first: %s', async (unpublishFirst) => {
    const unpublish = () => results.unpublish(staff, quizId, group);
    const sending = await prepared();
    const [first, second] = await queued(
      QUIZ_ROW,
      quizId,
      unpublishFirst ? unpublish : sending,
      unpublishFirst ? sending : unpublish,
    );
    expect([first.error, second.error?.message]).toEqual([undefined, unpublishFirst ? CHANGED : undefined]);
    expect(await prisma.grade.count({ where: { courseId } })).toBe(unpublishFirst ? 0 : 1);
  });

  it('takes sendings, saves, publishing and taking back of 40 students at once without deadlocks', async () => {
    const deadlocks = async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const { rows } = await watcher.query(
        'SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()',
      );
      return rows[0].n as number;
    };
    const before = await deadlocks();
    await send();
    const { id } = await column();
    for (const [round, score] of [3, 1, 4, 0.5].entries()) {
      await rescore(score);
      const sends = await Promise.all([prepared('Otra ronda'), prepared('Otra ronda'), prepared('Otra ronda', 20)]);
      const backwards = await save([...ids].reverse(), 2, 'Desde el libro');
      const outcomes = await Promise.all(
        [
          ...sends,
          backwards,
          ...(round === 1 ? [() => gradebook.publish(staff, courseId, [id])] : []),
          ...(round === 3 ? [() => results.unpublish(staff, quizId, group)] : []),
        ].map((run) => settled<unknown>(run())),
      );
      const unexpected = outcomes
        .map((o) => o.error?.message)
        .filter((message) => message && ![CHANGED, CONFLICT, 'Indica el motivo del cambio'].includes(message));
      expect(unexpected).toEqual([]);
      // Every writer writes all its cells or none: the whole column comes from one of them.
      const scores = (await column()).studentGrades.map((row) => Number(row.score));
      expect(new Set(scores.slice(0, 20)).size).toBe(1);
    }
    expect(await deadlocks()).toBe(before);
  }, 120_000);
});
