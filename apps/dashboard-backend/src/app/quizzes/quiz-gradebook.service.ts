import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { gradeFromPoints, hasWrittenQuestion, QuizCellChange, QuizGradebookReason } from '@/shared';
import { EnrollmentStatus, Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { enrolledIn } from '../courses/course-roster';
import { writeCells } from '../gradebook/write-cells';
import { GradeAccessService } from '../grades/grade-access.service';
import { alertInBackground } from '../grades/homeroom-alerts';
import { CLOCK, Clock, schoolLocalTime, systemClock } from '../home/home-time';
import { assertPeriodWritable, canWriteGrades, periodState } from '../periods/period-state';
import { loadSchoolPeriods } from '../periods/school-periods';
import { PrismaService } from '../prisma.service';
import { effectiveGradeMetric, planMetricSelect } from '../study-plans/plan-settings';
import { QuizGradebookSettingsInput, SendQuizGradesInput } from './dto/quiz-gradebook.input';
import { QuizGradebook, QuizGradebookCell } from './entities/quiz-gradebook.entity';
import { lockColumn, lockQuiz } from './quiz-attempts.sql';
import { settle } from './quiz-grading';
import { byName, loadQuiz, numberOrNull, PERSON, scopedQuiz, StaffQuiz } from './quiz-results.service';
import { pendingExtension } from './quiz-extensions';
import { resultsArePublished } from './quiz-state';

/** The quiz's row and then the column's are held while every cell is worked out and written. */
const SEND_TIMEOUT_MS = 30_000;

const day = (date: Date) => date.toISOString().slice(0, 10);

const settingsOf = (db: Prisma.TransactionClient, id: string) =>
  db.quiz.findUniqueOrThrow({
    where: { id },
    select: {
      title: true,
      counts: true,
      bucketId: true,
      periodId: true,
      course: {
        select: {
          schoolId: true,
          school: { select: { currentYear: true, timezone: true, gradeGraceDays: true } },
          studyPlan: { select: planMetricSelect({ minimum: true, maximum: true }) },
        },
      },
    },
  });

const columnOf = (db: Prisma.TransactionClient, quizId: string) =>
  db.grade.findUnique({
    where: { quizId },
    select: {
      id: true,
      title: true,
      published: true,
      bucket: { select: { id: true, name: true } },
      period: { select: { id: true, name: true, endDate: true } },
      studentGrades: { select: { studentId: true, score: true, excused: true, updatedAt: true } },
    },
  });

/** The latest closing date on the school's calendar; null without a schedule. */
const closingDate = (quiz: StaffQuiz, timezone: string) =>
  quiz.schedules.length
    ? schoolLocalTime(new Date(Math.max(...quiz.schedules.map((s) => s.closesAt.getTime()))), timezone).date
    : null;

/**
 * The scores of a quiz on their way to the gradebook (ACA-004 FR .18, .19; BR .15 to .18). The same
 * reach as the other quiz routes, and the gradebook's own check of who writes the course's grades.
 */
@Injectable()
export class QuizGradebookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: GradeAccessService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** What the quiz's settings are and what sending would do to each cell. */
  async gradebook(user: AuthUserContext | undefined, id: string): Promise<QuizGradebook> {
    const { quiz } = await this.reach(user, id);
    await settle(this.prisma, this.clock.now(), { quizId: quiz.id });
    return this.workOut(this.prisma, user, quiz);
  }

  /** Whether the quiz counts, and where. Once there is a column, the gradebook has the say (BR .16). */
  async settings(
    user: AuthUserContext | undefined,
    id: string,
    { counts, bucketId, periodId }: QuizGradebookSettingsInput,
  ): Promise<QuizGradebook> {
    const { where, quiz } = await this.reach(user, id);
    if (counts && (!bucketId || !periodId)) throw new BadRequestException(apiError('work.quizCountsNeedsBoth'));
    await this.prisma.$transaction(async (tx) => {
      const current = await this.hold(tx, where, quiz);
      if (await columnOf(tx, current.id)) throw new ConflictException(apiError('work.quizColumnExists'));
      if (counts) {
        const { course } = await settingsOf(tx, current.id);
        if (!(await tx.gradeBucket.count({ where: { id: bucketId as string, courseId: current.courseId } }))) {
          throw new BadRequestException(apiError('work.quizCategoryNotInCourse'));
        }
        const periods = await loadSchoolPeriods(tx, course.schoolId, course.school.currentYear);
        if (!periods.some((p) => p.id === periodId)) {
          throw new BadRequestException(apiError('work.quizPeriodNotInSchool'));
        }
      }
      await tx.quiz.update({
        where: { id: current.id },
        data: { counts, bucketId: counts ? bucketId : null, periodId: counts ? periodId : null },
      });
    });
    return this.gradebook(user, id);
  }

  /**
   * Writes the cells the teacher chose (BR .17), all or none. Everything is worked out again while the
   * quiz and its column are held: a cell that no longer is as the teacher saw it refuses the whole
   * sending, and what is written is the server's grade. The first sending makes the column, as a draft.
   */
  async send(user: AuthUserContext | undefined, id: string, input: SendQuizGradesInput): Promise<QuizGradebook> {
    const { where, quiz } = await this.reach(user, id);
    if (new Set(input.cells.map((c) => c.studentId)).size !== input.cells.length) {
      throw new BadRequestException(apiError('work.quizCellRepeated'));
    }
    await settle(this.prisma, this.clock.now(), { quizId: quiz.id });

    let published: { gradeId: string; studentIds: string[] } | undefined;
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const current = await this.hold(tx, where, quiz);
          await lockColumn(tx, current.id);
          const state = await this.workOut(tx, user, current);
          const { column } = state;
          const periodId = column?.period.id ?? state.periodId;
          if (!column && (!state.counts || state.reasons.some((r) => r === 'NO_CATEGORY' || r === 'NO_PERIOD'))) {
            throw new ConflictException(apiError('work.quizNotCounting'));
          }
          if (!state.scale) throw new BadRequestException(apiError('work.quizNoScale'));
          const { title, course } = await settingsOf(tx, current.id);
          await assertPeriodWritable(tx, user, periodId as string, course.schoolId, this.clock.now());

          const cells = new Map(state.cells.map((c) => [c.studentId, c]));
          const chosen = input.cells.map((sent) => {
            const cell = cells.get(sent.studentId);
            if (!cell || cell.grade !== sent.grade || cell.version !== (sent.version ?? null)) throw changed();
            return cell;
          });

          if (!column) {
            await this.createColumn(tx, current, {
              title,
              bucketId: state.bucketId as string,
              periodId: periodId as string,
              date: closingDate(current, course.school.timezone) as string,
              scores: new Map(chosen.map((c) => [c.studentId, c.grade])),
            });
            return;
          }
          const writes = chosen
            .filter((c) => c.change !== 'SAME')
            .map((c) => ({
              gradeId: column.id,
              studentId: c.studentId,
              score: c.grade,
              excused: false,
              updatedAt: c.version,
            }));
          if (!writes.length) return;
          try {
            await writeCells(tx, writes, {
              isPublished: () => column.published,
              reason: input.reason,
              actorId: user?.userId ?? null,
            });
          } catch (error) {
            // A save in the gradebook that got in between.
            throw error instanceof ConflictException ? changed() : error;
          }
          if (column.published) published = { gradeId: column.id, studentIds: writes.map((w) => w.studentId) };
        },
        { timeout: SEND_TIMEOUT_MS },
      );
    } catch (error) {
      // A cell or column made at the same time elsewhere, or two writes that waited for each other.
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) {
        throw changed();
      }
      throw error;
    }
    if (published) {
      // ASM-001 BR .12, after the write is committed.
      alertInBackground(this.prisma, published.gradeId, {
        studentIds: published.studentIds,
        actorUserId: user?.userId ?? null,
      });
    }
    return this.gradebook(user, id);
  }

  /** The caller's quiz (404 otherwise), in a course whose grades they write. */
  private async reach(user: AuthUserContext | undefined, id: string) {
    const where = await scopedQuiz(this.prisma, user, id);
    const quiz = await loadQuiz(this.prisma, where);
    await this.access.assertCanWriteCourse(user, quiz.courseId);
    return { where, quiz };
  }

  /**
   * Holds the quiz's row, the first of the locks, and reads the quiz again. One that moved to another
   * course meanwhile isn't the one the caller was checked for.
   */
  private async hold(tx: Prisma.TransactionClient, where: Prisma.QuizWhereInput, quiz: StaffQuiz) {
    await lockQuiz(tx, quiz.id, quiz.organizationId);
    const current = await loadQuiz(tx, where);
    if (current.courseId !== quiz.courseId) throw new NotFoundException(apiError('work.quizNotFound'));
    return current;
  }

  /** A draft column with one row for each student on the roster, as the grade form makes them. */
  private async createColumn(
    tx: Prisma.TransactionClient,
    quiz: StaffQuiz,
    { date, scores, ...column }: { title: string; bucketId: string; periodId: string; date: string; scores: Map<string, number> },
  ) {
    const students = await tx.student.findMany({ where: enrolledIn(quiz.courseId), select: { id: true } });
    await tx.grade.create({
      data: {
        ...column,
        courseId: quiz.courseId,
        quizId: quiz.id,
        // At noon, as the grade form stores a date.
        date: new Date(`${date}T12:00:00.000Z`),
        studentGrades: {
          createMany: { data: students.map(({ id }) => ({ studentId: id, score: scores.get(id) ?? null })) },
        },
      },
    });
  }

  private async workOut(
    db: Prisma.TransactionClient,
    user: AuthUserContext | undefined,
    quiz: StaffQuiz,
  ): Promise<QuizGradebook> {
    const now = this.clock.now();
    const { counts, bucketId, periodId, course } = await settingsOf(db, quiz.id);
    const { schoolId, school } = course;
    const metric = effectiveGradeMetric(course.studyPlan);
    const scale = metric && { minimum: Number(metric.minimum), maximum: Number(metric.maximum) };
    const buckets = await db.gradeBucket.findMany({
      where: { courseId: quiz.courseId },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    });
    const periods = await loadSchoolPeriods(db, schoolId, school.currentYear);
    const column = await columnOf(db, quiz.id);

    const closures = await db.schoolPeriodClosure.findMany({
      where: { schoolId, periodId: { in: [...periods.map((p) => p.id), ...(column ? [column.period.id] : [])] } },
      select: { periodId: true },
    });
    const closed = new Set(closures.map((c) => c.periodId));
    const today = schoolLocalTime(now, school.timezone).date;
    const stateOf = (p: { id: string; endDate: Date }) =>
      periodState(p, school.gradeGraceDays, today, closed.has(p.id) ? {} : null);
    const closing = closingDate(quiz, school.timezone);
    const proposed = closing && periods.find((p) => day(p.startDate) <= closing && closing <= day(p.endDate));

    const written = hasWrittenQuestion(quiz.questions);
    const schedules = [...quiz.schedules].sort(byName);
    const out = schedules.filter((s) => resultsArePublished(s, written, now));
    const totalPoints = quiz.questions.reduce((total, q) => total + Number(q.points ?? 0), 0);
    const { cells, notTaken, notEnrolled } = await this.cells(db, quiz, out, scale, totalPoints, column);

    const reasons: QuizGradebookReason[] = [];
    if (!column) {
      if (!counts) reasons.push('NOT_COUNTING');
      else {
        if (!buckets.some((b) => b.id === bucketId)) reasons.push('NO_CATEGORY');
        if (!periods.some((p) => p.id === periodId)) reasons.push('NO_PERIOD');
      }
    }
    if (!scale) reasons.push('NO_SCALE');
    const target = column?.period ?? (counts ? periods.find((p) => p.id === periodId) : undefined);
    if (target && !canWriteGrades(user, stateOf(target))) {
      reasons.push(stateOf(target) === 'CLOSED' ? 'PERIOD_CLOSED' : 'PERIOD_LOCKED');
    }
    if (!out.length) reasons.push('NOTHING_PUBLISHED');
    else if (scale && !cells.length) reasons.push('NO_SCORES');

    return {
      counts,
      bucketId,
      periodId,
      buckets,
      periods: periods.map((p) => ({ id: p.id, name: p.name, writable: canWriteGrades(user, stateOf(p)) })),
      proposedPeriodId: proposed ? proposed.id : null,
      column: column && {
        id: column.id,
        title: column.title,
        published: column.published,
        bucket: column.bucket,
        period: { id: column.period.id, name: column.period.name },
      },
      scale,
      totalPoints,
      groups: schedules.map((s) => ({ id: s.classGroupId, name: s.classGroup.name, published: out.includes(s) })),
      canSend: !reasons.length,
      reasons,
      reasonRequired: !!column?.published,
      cells,
      notTaken,
      notEnrolled,
    };
  }

  /**
   * One cell per student of the course with a score in a group whose results are out, of the attempt that
   * counts. Who didn't take the quiz has none (BR .18), and who left the course is only counted.
   */
  private async cells(
    db: Prisma.TransactionClient,
    quiz: StaffQuiz,
    out: StaffQuiz['schedules'],
    scale: { minimum: number; maximum: number } | null,
    totalPoints: number,
    column: Awaited<ReturnType<typeof columnOf>>,
  ) {
    const scheduleIds = new Set(out.map((s) => s.id));
    const groupIds = new Set(out.map((s) => s.classGroupId));
    const students = await db.student.findMany({
      where: {
        organizationId: quiz.organizationId,
        OR: [
          { quizAttempts: { some: { quizId: quiz.id } } },
          { classGroupId: { in: [...groupIds] }, ...enrolledIn(quiz.courseId) },
        ],
      },
      orderBy: [{ firstName: 'asc' }, { fatherName: 'asc' }, { motherName: 'asc' }, { id: 'asc' }],
      select: {
        ...PERSON,
        classGroupId: true,
        quizAttempts: {
          where: { quizId: quiz.id },
          orderBy: { number: 'desc' },
          take: 1,
          select: { number: true, scheduleId: true, submittedAt: true, score: true },
        },
        quizExtensions: {
          where: { quizId: quiz.id },
          select: { number: true, closesAt: true, schedule: { select: { closesAt: true } } },
        },
      },
    });
    const enrolled = await db.student.findMany({
      where: {
        id: { in: students.map((s) => s.id) },
        enrollmentStatus: EnrollmentStatus.ACTIVE,
        ...enrolledIn(quiz.courseId),
      },
      select: { id: true },
    });
    const active = new Set(enrolled.map((s) => s.id));
    const rows = new Map(column?.studentGrades.map((row) => [row.studentId, row]));

    const now = this.clock.now();
    const cells: QuizGradebookCell[] = [];
    let notTaken = 0;
    let notEnrolled = 0;
    for (const { quizAttempts: [attempt], quizExtensions, classGroupId, ...person } of students) {
      const inPublished = attempt ? scheduleIds.has(attempt.scheduleId) : groupIds.has(classGroupId as string);
      if (!inPublished) continue;
      if (!attempt?.submittedAt) {
        // Who is answering, or can still start with their own times, may yet take it (FR .22).
        if (!attempt && !pendingExtension(quizExtensions, 1, now) && active.has(person.id)) notTaken++;
        continue;
      }
      if (attempt.score === null) continue;
      if (!active.has(person.id)) {
        notEnrolled++;
        continue;
      }
      const points = Number(attempt.score);
      const grade = scale && gradeFromPoints(points, totalPoints, scale);
      if (grade === null) continue;
      const row = rows.get(person.id);
      const score = row ? numberOrNull(row.score) : null;
      let change: QuizCellChange = 'REPLACES';
      if (!row || (score === null && !row.excused)) change = 'NEW';
      else if (!row.excused && score === grade) change = 'SAME';
      const { id: studentId, ...name } = person;
      cells.push({
        studentId,
        ...name,
        classGroupId: out.find((s) => s.id === attempt.scheduleId)?.classGroupId as string,
        points,
        grade,
        current: row ? { score, excused: row.excused } : null,
        version: row?.updatedAt.toISOString() ?? null,
        change,
      });
    }
    return { cells, notTaken, notEnrolled };
  }
}

function changed() {
  return new ConflictException({ ...apiError('work.quizGradesChanged'), code: 'QUIZ_GRADES_CHANGED' });
}
