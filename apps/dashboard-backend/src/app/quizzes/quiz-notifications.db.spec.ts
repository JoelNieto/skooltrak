import { PrismaClient } from '@generated/prisma';
import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { ClassGroupsService } from '../class-groups/class-groups.service';
import { CoursesService } from '../courses/courses.service';
import { TeacherHomeService } from '../home/teacher-home.service';
import { QuizResultsService } from './quiz-results.service';
import { admin } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * The notifications of a quiz, the home's list and the teacher's counts (ACA-004-S08) against a real
 * Postgres. Runs only when QUIZ_ATTEMPTS_TEST_DATABASE_URL points at a migrated database whose name
 * contains "e2e" or "test"; skipped otherwise. It writes its own school and removes it.
 */
const url = process.env['QUIZ_ATTEMPTS_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;
/** Names this file's connections, so `waiting` doesn't count another spec's, running beside it. */
const connection = { connectionString: url, application_name: 'aca-notifications-spec' };

describeDb('quiz notifications against Postgres @FR-ACA-004.20 @FR-ACA-004.21', () => {
  const tag = `aca-s08-${Date.now()}`;
  const org = `${tag}-org`;
  const quizId = `${tag}-quiz`;
  const group = `${tag}-group`;
  const STUDENTS = 30;
  let now = new Date('2027-01-08T16:00:00.000Z');
  const clock = { now: () => now };
  const staff = { ...admin, userId: `${tag}-admin`, organizationId: org };
  const TIMES = { classGroupIds: [group], opensAt: '2027-01-10T08:00', closesAt: '2027-01-10T10:00' };
  const LATER = { ...TIMES, closesAt: '2027-01-10T11:00' };

  let prisma: PrismaClient;
  let holder: Client;
  let watcher: Client;
  let quizzes: QuizzesService;
  let results: QuizResultsService;
  let schoolId: string;
  let planId: string;
  let courseId: string;
  const ids: string[] = [];

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    prisma = new PrismaClient({ adapter: new PrismaPg(connection) });
    holder = new Client(connection);
    watcher = new Client(connection);
    await Promise.all([holder.connect(), watcher.connect()]);
    quizzes = new QuizzesService(prisma as never, clock);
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
    schoolId = school.id;
    const at = { schoolId };
    const degree = await prisma.degree.create({ data: { ...at, name: tag, shortName: 'D' } });
    const subject = await prisma.subject.create({ data: { organizationId: org, name: tag, code: 'M' } });
    const plan = await prisma.studyPlan.create({
      data: { ...at, degreeId: degree.id, name: tag, shortName: 'P', level: 7 },
    });
    planId = plan.id;
    const user = (id: string) =>
      prisma.user.create({ data: { id, email: `${id}@e2e.test`, firstName: 'E', lastName: 'E', password: 'x' } });
    await user(staff.userId);
    const teacher = await prisma.teacher.create({
      data: { organizationId: org, firstName: 'Ana', fatherName: 'Ríos', gender: 'FEMALE', userId: staff.userId },
    });
    courseId = (
      await prisma.course.create({
        data: {
          ...at,
          organizationId: org,
          name: tag,
          code: 'M7',
          shortName: 'M7',
          subjectId: subject.id,
          studyPlanId: planId,
          teacherId: teacher.id,
        },
      })
    ).id;
    await prisma.classGroup.create({
      data: { ...at, id: group, organizationId: org, name: '7 A', studyPlanId: planId, active: true },
    });
    const household = await prisma.household.create({ data: { organizationId: org, name: tag } });
    for (let n = 0; n < STUDENTS; n++) {
      await user(`${tag}-u${n}`);
      const student = await prisma.student.create({
        data: {
          ...at,
          organizationId: org,
          classGroupId: group,
          householdId: household.id,
          userId: `${tag}-u${n}`,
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
        questions: { create: [{ type: 'TEXT', question: 'a', points: 2, position: 0 }] },
      },
    });
  }, 120_000);

  beforeEach(async () => {
    now = new Date('2027-01-08T16:00:00.000Z');
    await prisma.notification.deleteMany({ where: { organizationId: org } });
    await prisma.quizAttempt.deleteMany({ where: { quizId } });
    await prisma.quizSchedule.deleteMany({ where: { quizId } });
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
  /** Both behind the quiz's row held from outside, in this order; then the row is let go. */
  const queued = async (first: () => Promise<unknown>, second: () => Promise<unknown>) => {
    await holder.query('BEGIN');
    await holder.query('SELECT id FROM quizzes WHERE id = $1 FOR UPDATE', [quizId]);
    const one = first();
    await waiting(1);
    const two = second();
    await waiting(2);
    await holder.query('COMMIT');
    await Promise.all([one, two]);
  };

  const sent = (type = 'QUIZ_SCHEDULED') => prisma.notification.findMany({ where: { organizationId: org, type } });
  const schedule = (times = TIMES) => quizzes.schedule(staff, quizId, times);
  /** Each of the students once. */
  const onceEach = async (type?: string) => {
    const rows = await sent(type);
    expect(rows).toHaveLength(STUDENTS);
    expect(new Set(rows.map((r) => r.recipientId)).size).toBe(STUDENTS);
    return rows;
  };
  const handInAll = async () => {
    const { id: scheduleId } = await prisma.quizSchedule.findFirstOrThrow({ where: { quizId } });
    const at = new Date('2027-01-10T14:00:00Z');
    await prisma.quizAttempt.createMany({
      data: ids.map((studentId) => ({
        quizId,
        scheduleId,
        studentId,
        startedAt: at,
        deadlineAt: at,
        submittedAt: at,
        gradedAt: at,
        score: 2,
      })),
    });
    return scheduleId;
  };

  it.each([
    ['the same times', TIMES],
    ['other times', LATER],
  ])('leaves one notification per student when the group is scheduled twice at once, %s', async (_, second) => {
    await queued(
      () => schedule(),
      () => schedule(second),
    );

    const rows = await onceEach();
    const closesAt = second === TIMES ? '2027-01-10T15:00:00.000Z' : '2027-01-10T16:00:00.000Z';
    expect(new Set(rows.map((r) => (r.params as { closesAt: string }).closesAt))).toEqual(new Set([closesAt]));
  });

  it('tells once when published twice at once, and takes it back', async () => {
    await schedule();
    now = new Date('2027-01-10T18:00:00Z');
    await handInAll();
    const publish = () => results.publish(staff, quizId, group);

    await queued(publish, publish);

    await onceEach('QUIZ_RESULTS');
    await results.unpublish(staff, quizId, group);
    expect(await sent('QUIZ_RESULTS')).toEqual([]);
  });

  describe('go with what they are about', () => {
    const other = `${tag}-other`;
    const otherQuiz = `${tag}-quiz-2`;

    /** A second quiz of the course, or of another course, scheduled for the group, with its notifications. */
    const another = async (course = courseId, id = otherQuiz, classGroupIds = [group]) => {
      await prisma.quiz.create({
        data: {
          id,
          title: id,
          organizationId: org,
          courseId: course,
          questions: { create: [{ type: 'TEXT', question: 'a', points: 2, position: 0 }] },
        },
      });
      await quizzes.schedule(staff, id, { ...TIMES, classGroupIds });
    };
    const countOf = (id: string) =>
      prisma.notification.count({ where: { organizationId: org, quizSchedule: { quizId: id } } });

    beforeEach(() => schedule());
    afterEach(async () => {
      await prisma.quiz.deleteMany({ where: { id: otherQuiz } });
    });

    it('unscheduling a group, leaving another schedule’s', async () => {
      await another();

      await quizzes.unschedule(staff, quizId, group);

      expect([await countOf(quizId), await countOf(otherQuiz)]).toEqual([0, STUDENTS]);
      expect(await sent()).toHaveLength(STUDENTS);
    });

    it('deleting the quiz', async () => {
      await another();

      await quizzes.remove(staff, otherQuiz);

      expect(await sent()).toHaveLength(STUDENTS);
      expect(await countOf(quizId)).toBe(STUDENTS);
    });

    it('deleting the course', async () => {
      const source = await prisma.course.findUniqueOrThrow({ where: { id: courseId } });
      const subject = await prisma.subject.create({ data: { organizationId: org, name: other, code: 'S2' } });
      const course = await prisma.course.create({
        data: {
          schoolId,
          organizationId: org,
          name: other,
          code: 'S2',
          shortName: 'S2',
          subjectId: subject.id,
          studyPlanId: planId,
          teacherId: source.teacherId,
          enrollments: { create: ids.map((studentId) => ({ studentId, source: 'PLAN' as const })) },
        },
      });
      await another(course.id);
      expect(await sent()).toHaveLength(2 * STUDENTS);

      await new CoursesService(prisma as never, { user: staff } as never).remove(course.id);

      expect(await sent()).toHaveLength(STUDENTS);
      expect(await countOf(quizId)).toBe(STUDENTS);
    });

    it('deleting a class group', async () => {
      await prisma.classGroup.create({
        data: { schoolId, id: other, organizationId: org, name: '7 B', studyPlanId: planId, active: true },
      });
      await prisma.student.update({ where: { id: ids[0] }, data: { classGroupId: other } });
      await another(courseId, otherQuiz, [other]);
      expect(await sent()).toHaveLength(STUDENTS + 1);

      await new ClassGroupsService(prisma as never).remove(other);

      expect(await sent()).toHaveLength(STUDENTS);
      expect(await countOf(quizId)).toBe(STUDENTS);
      await prisma.student.update({ where: { id: ids[0] }, data: { classGroupId: group } });
    });
  });

  it('lists for the home what opens within 7 days, and what is started', async () => {
    await schedule();
    const me = { userId: `${tag}-u0`, role: 'STUDENT', organizationId: org, permissions: [] };
    const service = new StudentQuizzesService(prisma as never, clock);
    const soon = async () => (await service.findAll(me, true)).data.map((q) => q.status);

    expect(await soon()).toEqual(['UPCOMING']);
    now = new Date('2027-01-03T12:59:00Z');
    expect(await soon()).toEqual([]);
    now = new Date('2027-01-10T14:00:00Z');
    await service.start(me, quizId);
    expect(await soon()).toEqual(['IN_PROGRESS']);
    await prisma.quizAttempt.updateMany({ where: { quizId }, data: { submittedAt: now } });
    expect(await soon()).toEqual([]);
  });

  it('counts for the teacher the answers waiting for points and the quizzes without a schedule', async () => {
    await schedule();
    now = new Date('2027-01-10T18:00:00Z');
    await handInAll();
    const { id: questionId } = await prisma.quizQuestion.findFirstOrThrow({ where: { quizId } });
    const attempts = await prisma.quizAttempt.findMany({ where: { quizId }, take: 3, select: { id: true } });
    await prisma.quizAnswer.createMany({
      data: attempts.map(({ id }) => ({ attemptId: id, questionId, text: 'x' })),
    });
    const draft = await prisma.quiz.create({ data: { title: 'b', organizationId: org, courseId } });
    const home = new TeacherHomeService(prisma as never, clock);

    const summary = await home.summary({ ...staff, permissions: ['MANAGE_QUIZZES'] }, schoolId);

    expect(summary.quizzes).toEqual({
      answersToGrade: 3,
      quizzesToGrade: 1,
      top: { quizId, title: tag, courseName: tag, count: 3 },
      unscheduled: 1,
      unscheduledQuizId: draft.id,
    });
    await prisma.quiz.delete({ where: { id: draft.id } });
  });
});
