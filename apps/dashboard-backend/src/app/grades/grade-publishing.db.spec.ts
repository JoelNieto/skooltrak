import { PrismaClient } from '@generated/prisma';
import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { GradeBucketsService } from '../grade-buckets/grade-buckets.service';
import { GradebookService } from '../gradebook/gradebook.service';
import { admin } from '../quizzes/quiz-store.fake';
import { QuizGradebookService } from '../quizzes/quiz-gradebook.service';
import { StudentGradesService } from '../student-grades/student-grades.service';
import { GradeAccessService } from './grade-access.service';
import { GradesService } from './grades.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * Saving scores while their column is published or their period closed (ASM-001 BR .7 to .9), against a
 * real Postgres. Runs only when QUIZ_ATTEMPTS_TEST_DATABASE_URL points at a migrated database whose name
 * contains "e2e" or "test"; skipped otherwise. It writes its own school and removes it.
 */
const url = process.env['QUIZ_ATTEMPTS_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;
/** Names this file's connections, so `waiting` doesn't count another spec's, running beside it. */
const connection = { connectionString: url, application_name: 'grade-publishing-spec' };

describeDb('saves, publishing and closing at once against Postgres @BR-ASM-001.7 @BR-ASM-001.8', () => {
  const tag = `asm-publishing-${Date.now()}`;
  const org = `${tag}-org`;
  const quizId = `${tag}-quiz`;
  const group = `${tag}-group`;
  const STUDENTS = 30;
  const REASON = 'Indica el motivo del cambio';
  const why = 'Error de transcripción';
  /** Far ahead, so that the period is open for the services that read the real clock too. */
  const clock = { now: () => new Date('2094-01-10T16:00:00.000Z') };
  const staff = { ...admin, userId: `${tag}-admin`, organizationId: org };

  let prisma: PrismaClient;
  let holder: Client;
  let watcher: Client;
  let gradebook: GradebookService;
  let single: StudentGradesService;
  let quizzes: QuizGradebookService;
  let grades: GradesService;
  let buckets: GradeBucketsService;
  const notified: string[] = [];
  let schoolId: string;
  let courseId: string;
  let bucketId: string;
  let periodId: string;
  const ids: string[] = [];

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    prisma = new PrismaClient({ adapter: new PrismaPg({ ...connection, max: 30 }) });
    holder = new Client(connection);
    watcher = new Client(connection);
    await Promise.all([holder.connect(), watcher.connect()]);
    const access = new GradeAccessService(prisma as never);
    gradebook = new GradebookService(prisma as never, access, clock, {
      notifyPublished: async (id: string) => void notified.push(id),
    } as never);
    single = new StudentGradesService(prisma as never);
    quizzes = new QuizGradebookService(prisma as never, access, clock);
    grades = new GradesService(prisma as never);
    buckets = new GradeBucketsService(prisma as never);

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
        currentYear: 2094,
      },
    });
    schoolId = school.id;
    const at = { schoolId };
    const degree = await prisma.degree.create({ data: { ...at, name: tag, shortName: 'D' } });
    const subject = await prisma.subject.create({ data: { organizationId: org, name: tag, code: 'M' } });
    const metric = await prisma.gradeMetric.create({
      data: { name: tag, minimum: 1, maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
    });
    const plan = await prisma.studyPlan.create({
      data: { ...at, degreeId: degree.id, name: tag, shortName: 'P', level: 7, gradeMetricId: metric.id },
    });
    courseId = (
      await prisma.course.create({
        data: { ...at, organizationId: org, name: tag, code: 'M7', shortName: 'M7', subjectId: subject.id, studyPlanId: plan.id },
      })
    ).id;
    bucketId = (await prisma.gradeBucket.create({ data: { courseId, name: 'Pruebas', weight: 100 } })).id;
    periodId = (
      await prisma.period.create({
        data: { ...at, year: 2094, name: 'Trimestre 1', shortName: 'T1', startDate: new Date('2094-01-04'), endDate: new Date('2094-12-15') },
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
          birthDate: new Date('2080-01-01'),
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
        counts: true,
        bucketId,
        periodId,
        questions: { create: [{ type: 'SINGLE_CHOICE', question: 'a', points: 4, position: 0 }] },
        schedules: {
          create: {
            classGroupId: group,
            opensAt: new Date('2094-01-10T13:00:00Z'),
            closesAt: new Date('2094-01-10T15:00:00Z'),
            resultsPublishedAt: clock.now(),
          },
        },
      },
    });
    const schedule = await prisma.quizSchedule.findFirstOrThrow({ where: { quizId } });
    const taken = new Date('2094-01-10T14:00:00Z');
    await prisma.quizAttempt.createMany({
      data: ids.map((studentId) => ({
        quizId,
        scheduleId: schedule.id,
        studentId,
        startedAt: taken,
        deadlineAt: taken,
        submittedAt: taken,
        gradedAt: taken,
        score: 2,
      })),
    });
  }, 120_000);

  beforeEach(async () => {
    await prisma.grade.deleteMany({ where: { courseId } });
    await prisma.schoolPeriodClosure.deleteMany({ where: { schoolId } });
    notified.length = 0;
  });

  afterAll(async () => {
    await prisma.grade.deleteMany({ where: { courseId } });
    await prisma.schoolPeriodClosure.deleteMany({ where: { schoolId } });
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

  /** Its outcome, without rejecting while it isn't awaited yet. */
  const settled = <T>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ value, error: undefined }),
      (error: Error) => ({ value: undefined, error }),
    );
  /** Resolves once `count` statements are waiting for a lock, or `running` ended without waiting. */
  const waiting = async (count: number, running: Promise<unknown>) => {
    let over = false;
    void running.then(() => (over = true));
    for (let tries = 0; tries < 200 && !over; tries++) {
      const { rows } = await watcher.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = current_setting('application_name')
          AND wait_event_type = 'Lock'`,
      );
      if (rows[0].n >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    if (!over) throw new Error(`Nothing waited for a lock`);
  };
  /**
   * Both behind a row held from outside, in this order; `meanwhile` is committed while they wait and then
   * the row is let go.
   */
  const queued = async <A, B>(
    lock: string,
    id: string,
    first: () => Promise<A>,
    second?: () => Promise<B>,
    meanwhile?: () => Promise<unknown>,
  ) => {
    await holder.query('BEGIN');
    try {
      await holder.query(lock, [id]);
      const one = settled(first());
      await waiting(1, one);
      const two = settled(second ? second() : Promise.resolve(undefined as B));
      if (second) await waiting(2, two);
      await meanwhile?.();
      await holder.query('COMMIT');
      return [await one, await two] as const;
    } catch (error) {
      await holder.query('ROLLBACK');
      throw error;
    }
  };
  const COLUMN_ROW = 'SELECT id FROM grades WHERE id = $1 FOR NO KEY UPDATE';
  const CELL_ROW = 'SELECT id FROM student_grades WHERE id = $1 FOR UPDATE';

  /** A draft column where every student has a 3. */
  const column = async (title = 'Taller') =>
    prisma.grade.create({
      data: {
        title,
        courseId,
        bucketId,
        periodId,
        date: new Date('2094-01-08T12:00:00Z'),
        studentGrades: { createMany: { data: ids.map((studentId) => ({ studentId, score: 3 })) } },
      },
      include: { studentGrades: true },
    });
  const cellOf = (gradeId: string, studentId: string) =>
    prisma.studentGrade.findUnique({
      where: { gradeId_studentId: { gradeId, studentId } },
      include: { revisions: { orderBy: { createdAt: 'asc' } } },
    });
  const history = async (gradeId: string, studentId: string) => {
    const cell = await cellOf(gradeId, studentId);
    return {
      score: cell?.score === null || cell?.score === undefined ? null : Number(cell.score),
      revisions: cell?.revisions.map((r) => [r.previousScore === null ? null : Number(r.previousScore), Number(r.score)]) ?? [],
    };
  };
  const publish = (...gradeIds: string[]) => () => gradebook.publish(staff, courseId, gradeIds);

  /** The three ways a person changes one score, each as its screen loaded it. */
  const WRITERS = ['gradebook', 'score update', 'score create'] as const;
  const write = async (writer: (typeof WRITERS)[number], gradeId: string, studentId: string, score: number, reason?: string) => {
    const row = await cellOf(gradeId, studentId);
    const why = reason ? { reason } : {};
    if (writer === 'gradebook') {
      const cells = [{ gradeId, studentId, score, updatedAt: row?.updatedAt.toISOString() ?? null }];
      return (): Promise<unknown> => gradebook.saveCells(staff, courseId, { periodId, cells, ...why });
    }
    if (writer === 'score update') {
      return (): Promise<unknown> => single.update(row?.id as string, { id: row?.id as string, score, ...why }, staff);
    }
    return (): Promise<unknown> => single.create({ gradeId, studentId, score, ...why }, staff);
  };

  describe.each(WRITERS)('the %s', (writer) => {
    it('is refused without a reason when the column is published first, and writes nothing', async () => {
      const { id } = await column();
      const [published, refused] = await queued(COLUMN_ROW, id, publish(id), await write(writer, id, ids[0], 4));
      expect(published.error).toBeUndefined();
      expect(refused.error?.message).toBe(REASON);
      expect(await history(id, ids[0])).toEqual({ score: 3, revisions: [] });
    });

    it('keeps a revision when the column is published first and it brings a reason', async () => {
      const { id } = await column();
      const [published, saved] = await queued(COLUMN_ROW, id, publish(id), await write(writer, id, ids[0], 4, why));
      expect([published.error, saved.error]).toEqual([undefined, undefined]);
      expect(await history(id, ids[0])).toEqual({ score: 4, revisions: [[3, 4]] });
    });

    it('is saved as a draft when it comes first, and publishing waits for it', async () => {
      const { id } = await column();
      const row = (await cellOf(id, ids[0]))?.id as string;
      const [saved, published] = await queued(CELL_ROW, row, await write(writer, id, ids[0], 4), publish(id));
      expect([saved.error, published.error]).toEqual([undefined, undefined]);
      expect(await history(id, ids[0])).toEqual({ score: 4, revisions: [] });
      expect((await prisma.grade.findUniqueOrThrow({ where: { id } })).published).toBe(true);
    });

    it('is refused when the period closes before it gets the column @BR-ASM-002.3', async () => {
      const { id } = await column();
      const [refused] = await queued(COLUMN_ROW, id, await write(writer, id, ids[0], 4), undefined, () =>
        prisma.schoolPeriodClosure.create({ data: { schoolId, periodId } }),
      );
      expect(refused.error?.message).toBe('El periodo Trimestre 1 está cerrado');
      expect(await history(id, ids[0])).toEqual({ score: 3, revisions: [] });
    });
  });

  const remove = (id: string) => (): Promise<unknown> => single.remove(id, staff);

  it('refuses to delete a score when its column is published first, and keeps it with its history @BR-ASM-001.8', async () => {
    const { id } = await column();
    const row = (await cellOf(id, ids[0]))?.id as string;
    const [published, refused] = await queued(COLUMN_ROW, id, publish(id), remove(row));
    expect(published.error).toBeUndefined();
    expect(refused.error?.message).toBe('Esta nota está publicada: no se puede eliminar. Cámbiala e indica el motivo');
    await single.update(row, { id: row, score: 4, reason: why }, staff);
    await expect(remove(row)()).rejects.toThrow('Esta nota está publicada');
    expect(await history(id, ids[0])).toEqual({ score: 4, revisions: [[3, 4]] });
  });

  it('deletes a draft score when the delete comes first, and publishing waits for it', async () => {
    const { id } = await column();
    const row = (await cellOf(id, ids[0]))?.id as string;
    const [deleted, published] = await queued(CELL_ROW, row, remove(row), publish(id));
    expect([deleted.error, published.error]).toEqual([undefined, undefined]);
    expect(await cellOf(id, ids[0])).toBeNull();
    expect((await prisma.grade.findUniqueOrThrow({ where: { id } })).published).toBe(true);
  });

  const NOT_DELETABLE =
    'Esta calificación está publicada: no se puede eliminar. Pide a un administrador que la despublique primero';
  const removeColumn = (id: string) => (): Promise<unknown> => grades.remove(id, staff);
  const columnExists = async (id: string) => (await prisma.grade.count({ where: { id } })) === 1;

  it('refuses to delete a column published first, and keeps its scores and history @BR-ASM-001.9', async () => {
    const { id } = await column();
    const [published, refused] = await queued(COLUMN_ROW, id, publish(id), removeColumn(id));
    expect(published.error).toBeUndefined();
    expect(refused.error?.message).toBe(NOT_DELETABLE);
    await (await write('score update', id, ids[0], 4, why))();
    await expect(removeColumn(id)()).rejects.toThrow(NOT_DELETABLE);
    expect(await history(id, ids[0])).toEqual({ score: 4, revisions: [[3, 4]] });

    // An admin unpublishes it first.
    await grades.update(id, { id, published: false }, staff.userId);
    await removeColumn(id)();
    expect(await columnExists(id)).toBe(false);
  });

  it('deletes a draft column when the delete comes first, and publishing then refuses it', async () => {
    const { id } = await column();
    const [deleted, published] = await queued(COLUMN_ROW, id, removeColumn(id), publish(id));
    expect(deleted.error).toBeUndefined();
    expect(published.error?.message).toBe('La calificación no pertenece a este curso y periodo');
    expect(await columnExists(id)).toBe(false);
    expect(notified).toEqual([]);
  });

  it.each(WRITERS)('deletes a column after the %s save that came first, and refuses one that comes after', async (writer) => {
    const { id } = await column();
    const row = (await cellOf(id, ids[0]))?.id as string;
    const [saved, deleted] = await queued(CELL_ROW, row, await write(writer, id, ids[0], 4), removeColumn(id));
    expect([saved.error, deleted.error]).toEqual([undefined, undefined]);
    expect(await columnExists(id)).toBe(false);

    const other = (await column()).id;
    const save = await write(writer, other, ids[0], 4);
    const [gone, late] = await queued(COLUMN_ROW, other, removeColumn(other), save);
    expect(gone.error).toBeUndefined();
    expect(late.error).toBeDefined();
    expect(await columnExists(other)).toBe(false);
  });

  /** A category of the test's own, with one draft column. */
  const category = async () => {
    const bucket = await prisma.gradeBucket.create({ data: { courseId, name: 'Tareas', weight: 10 } });
    const { id } = await column();
    await prisma.grade.update({ where: { id }, data: { bucketId: bucket.id } });
    return { bucket: bucket.id, id };
  };
  const removeCategory = (id: string) => (): Promise<unknown> => buckets.remove(id);

  it('keeps a category whose column is published first @BR-ASM-001.9', async () => {
    const { bucket, id } = await category();
    const [published, refused] = await queued(COLUMN_ROW, id, publish(id), removeCategory(bucket));
    expect(published.error).toBeUndefined();
    expect(refused.error?.message).toBe('Esta categoría tiene calificaciones publicadas: no se puede eliminar');
    expect(await history(id, ids[0])).toEqual({ score: 3, revisions: [] });
    await prisma.grade.delete({ where: { id } });
    await removeCategory(bucket)();
  });

  it('deletes a category when the delete comes first, and publishing its column then refuses it', async () => {
    const { bucket, id } = await category();
    const [deleted, published] = await queued(COLUMN_ROW, id, removeCategory(bucket), publish(id));
    expect(deleted.error).toBeUndefined();
    expect(published.error?.message).toBe('La calificación no pertenece a este curso y periodo');
    expect(await columnExists(id)).toBe(false);
    expect(await prisma.gradeBucket.count({ where: { id: bucket } })).toBe(0);
  });

  it('gives each of two changes made at once the score the other left', async () => {
    const { id } = await column();
    await publish(id)();
    const row = (await cellOf(id, ids[0]))?.id as string;
    const [one, two] = await queued(
      CELL_ROW,
      row,
      await write('score update', id, ids[0], 4, why),
      await write('score create', id, ids[0], 5, why),
    );
    expect([one.error, two.error]).toEqual([undefined, undefined]);
    expect(await history(id, ids[0])).toEqual({ score: 5, revisions: [[3, 4], [4, 5]] });
  });

  it('chains the revisions of two first scores of a student given at once', async () => {
    const { id } = await column();
    await publish(id)();
    for (const studentId of ids.slice(0, 10)) {
      await prisma.studentGrade.delete({ where: { gradeId_studentId: { gradeId: id, studentId } } });
      await Promise.all([4, 5].map((score) => single.create({ gradeId: id, studentId, score, reason: why }, staff)));
      const { score, revisions } = await history(id, studentId);
      expect(revisions).toEqual([
        [null, revisions[0][1]],
        [revisions[0][1], score],
      ]);
    }
  });

  it('publishes and notifies each column once when two publish at the same time', async () => {
    const all = [(await column('A')).id, (await column('B')).id, (await column('C')).id].sort();
    const [one, two] = await queued(COLUMN_ROW, all[0], publish(...all), publish(...[...all].reverse()));
    expect([one.value, two.value]).toEqual([{ gradeIds: all }, { gradeIds: [] }]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(notified.sort()).toEqual(all);
  });

  it('takes saves of several columns, publishings and quiz sendings at once without deadlocks', async () => {
    const deadlocks = async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const { rows } = await watcher.query(
        'SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()',
      );
      return rows[0].n as number;
    };
    const before = await deadlocks();
    const sending = async () => {
      const cells = (await quizzes.gradebook(staff, quizId)).cells.map(({ studentId, grade, version }) => ({
        studentId,
        grade,
        version,
      }));
      return (): Promise<unknown> => quizzes.send(staff, quizId, { cells, reason: why });
    };

    for (let round = 0; round < 4; round++) {
      await prisma.grade.deleteMany({ where: { courseId } });
      notified.length = 0;
      await (await sending())();
      await prisma.quizAttempt.updateMany({ where: { quizId }, data: { score: 3 } });
      await column('A');
      await column('B');
      await column('C');
      const columns = await prisma.grade.findMany({ where: { courseId }, include: { studentGrades: true } });
      const gradeIds = columns.map((c) => c.id);
      /** A save of some students' cells in every column, in one order or the other. */
      const save = (students: string[], backwards: boolean) => {
        const cells = columns.flatMap((c) =>
          students.map((studentId) => ({
            gradeId: c.id,
            studentId,
            score: 4,
            updatedAt: c.studentGrades.find((row) => row.studentId === studentId)?.updatedAt.toISOString() ?? null,
          })),
        );
        return () => gradebook.saveCells(staff, courseId, { periodId, reason: why, cells: backwards ? cells.reverse() : cells });
      };
      const sends = await Promise.all([sending(), sending(), sending(), sending()]);
      const outcomes = await Promise.all(
        [
          // Each its own students, so that they all write, and two that cross them.
          ...Array.from({ length: 14 }, (_, n) => save(ids.slice(n * 2, n * 2 + 2), n % 2 === 1)),
          save(ids, false),
          save(ids, true),
          publish(...gradeIds),
          publish(...[...gradeIds].reverse()),
          publish(gradeIds[1], gradeIds[0]),
          publish(gradeIds[3], gradeIds[2]),
          ...sends,
        ].map((run) => settled<unknown>(run())),
      );
      const unexpected = outcomes
        .map((o) => o.error?.message)
        .filter(
          (message) =>
            message &&
            !['Las notas cambiaron mientras decidías; revísalas antes de enviar', 'Otra persona cambió estas notas; revisa antes de guardar'].includes(message),
        );
      expect(unexpected).toEqual([]);
      await new Promise((resolve) => setImmediate(resolve));
      expect(notified.sort()).toEqual([...gradeIds].sort());
    }
    expect(await deadlocks()).toBe(before);
  }, 120_000);
});
