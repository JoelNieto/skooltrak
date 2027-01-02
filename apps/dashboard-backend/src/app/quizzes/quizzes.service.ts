import { PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import { cleanRichText, hasWrittenQuestion, quizIssues, QuizQuestionKind } from '@/shared';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CLOCK, Clock, localInstant, schoolLocalTime, systemClock } from '../home/home-time';
import { listOrderBy, ListSorts } from '../list-order';
import { notifyQuizScheduled } from '../notifications/quiz-notifications';
import { staffCourseScope } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { handInExpired, moveDeadlines } from './quiz-attempts.sql';
import { QuizListQueryDto, SharedQuizListQueryDto } from './dto/quiz-list-query.dto';
import { CopyQuizInput, CreateQuizInput, ScheduleQuizInput, UpdateQuizInput } from './dto/quiz.input';
import { QuizDetail, QuizListPage, QuizRemoved, SharedQuizDetail, SharedQuizListPage } from './entities/quiz.entity';
import { hasChanges, NewQuestion, QuestionChanges, questionChanges } from './quiz-questions';
import { gradePending } from './quiz-grading';
import { sharedQuizScope } from './quiz-sharing';
import { quizState, quizStateWhere, resultsArePublished, scheduleState } from './quiz-state';

const SORTS = {
  title: (d) => ({ title: d }),
  course: (d) => ({ course: { name: d } }),
  questions: (d) => ({ questions: { _count: d } }),
  updatedAt: (d) => ({ updatedAt: d }),
} satisfies ListSorts<Prisma.QuizOrderByWithRelationInput>;

const SHARED_SORTS = {
  title: (d) => ({ title: d }),
  course: (d) => ({ course: { name: d } }),
  questions: (d) => ({ questions: { _count: d } }),
  sharedAt: (d) => ({ sharedAt: d }),
} satisfies ListSorts<Prisma.QuizOrderByWithRelationInput>;

const IN_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

/** A course with who teaches it now, as others are shown the teacher. */
const SHARED_COURSE = {
  select: { id: true, name: true, teacher: { select: { firstName: true, fatherName: true } } },
} satisfies Prisma.CourseDefaultArgs;

/** What a colleague may read of a shared quiz (BR .21): nothing else of it is loaded. */
const SHARED_QUIZ = {
  id: true,
  title: true,
  details: true,
  timeLimitMinutes: true,
  oneAtATime: true,
  sharedAt: true,
  course: SHARED_COURSE,
  questions: {
    orderBy: IN_ORDER,
    select: {
      id: true,
      type: true,
      question: true,
      points: true,
      options: { orderBy: IN_ORDER, select: { id: true, option: true, isCorrect: true } },
    },
  },
} satisfies Prisma.QuizSelect;

/** What a copy takes from its source. */
const COPIED = {
  details: true,
  timeLimitMinutes: true,
  oneAtATime: true,
  showAnswers: true,
  questions: {
    orderBy: IN_ORDER,
    select: {
      type: true,
      question: true,
      points: true,
      options: { orderBy: IN_ORDER, select: { option: true, isCorrect: true } },
    },
  },
} satisfies Prisma.QuizSelect;

const teacherName = (teacher: { firstName: string; fatherName: string } | null) =>
  teacher ? `${teacher.firstName} ${teacher.fatherName}`.trim() : null;

const sumPoints = (questions: { points: Prisma.Decimal | null }[]) =>
  questions.reduce((sum, q) => sum + Number(q.points ?? 0), 0);

const questionView = (q: {
  id: string;
  type: string;
  question: string;
  points: Prisma.Decimal | null;
  options: { id: string; option: string; isCorrect: boolean }[];
}) => ({
  id: q.id,
  type: q.type as QuizQuestionKind,
  question: cleanRichText(q.question),
  points: q.points === null ? null : Number(q.points),
  options: q.options.map(({ id, option, isCorrect }) => ({ id, option, isCorrect })),
});

const WITH_QUESTIONS = {
  course: {
    select: {
      id: true,
      name: true,
      teacherId: true,
      schoolId: true,
      studyPlanId: true,
      school: { select: { timezone: true } },
    },
  },
  questions: { orderBy: IN_ORDER, include: { options: { orderBy: IN_ORDER } } },
  schedules: {
    select: {
      id: true,
      classGroupId: true,
      opensAt: true,
      closesAt: true,
      resultsPublishedAt: true,
      classGroup: { select: { name: true } },
    },
  },
  attempts: { select: { scheduleId: true }, distinct: ['scheduleId'] },
  _count: { select: { attempts: true } },
} satisfies Prisma.QuizInclude;

type LoadedQuiz = Prisma.QuizGetPayload<{ include: typeof WITH_QUESTIONS }>;

/** A full quiz (100 questions of 10 options) takes many statements. */
const SAVE_TIMEOUT_MS = 30_000;

/** What the quiz still needs before it can be scheduled (BR .2). */
const issuesOf = (quiz: LoadedQuiz) =>
  quizIssues({
    title: quiz.title,
    questions: quiz.questions.map((q) => ({
      type: q.type as QuizQuestionKind,
      question: q.question,
      points: q.points === null ? null : Number(q.points),
      options: q.options,
    })),
  });

/** `YYYY-MM-DDTHH:mm` on the school's clock. */
export const onSchoolClock = (instant: Date, timezone: string) => {
  const { date, time } = schoolLocalTime(instant, timezone);
  return `${date}T${time}`;
};

/** The class groups in which somebody has started the quiz. */
const startedGroups = (quiz: LoadedQuiz) => {
  const schedules = new Set(quiz.attempts.map((a) => a.scheduleId));
  return new Set(quiz.schedules.filter((s) => schedules.has(s.id)).map((s) => s.classGroupId));
};

const nested = ({ options, ...question }: NewQuestion) => ({ ...question, options: { create: options } });

/**
 * The quizzes of the courses the caller works on as staff (BR .19). A quiz of anywhere else and a
 * quiz that doesn't exist get the same answer.
 */
@Injectable()
export class QuizzesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  async findAll(user: AuthUserContext | undefined, query: QuizListQueryDto): Promise<QuizListPage> {
    const scope = await staffCourseScope(this.prisma, user);
    const { page = 1, pageSize = 10, courseId, schoolId, state } = query;
    const now = this.clock.now();
    const search = query.search?.split('\u0000').join('').trim();
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.QuizWhereInput = {
      organizationId: scope.organizationId,
      course: { ...scope, ...(schoolId && { schoolId }) },
      ...(courseId && { courseId }),
      ...(search && { OR: [{ title: contains }, { course: { name: contains } }] }),
      ...(state && { AND: [quizStateWhere(state, now)] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.quiz.findMany({
        where,
        orderBy: listOrderBy<Prisma.QuizOrderByWithRelationInput>(query, SORTS, { orderBy: 'updatedAt', orderDirection: 'desc' }),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          updatedAt: true,
          sharedAt: true,
          course: { select: { id: true, name: true } },
          questions: { select: { points: true, type: true } },
          schedules: { select: { opensAt: true, closesAt: true, resultsPublishedAt: true } },
        },
      }),
      this.prisma.quiz.count({ where }),
    ]);
    const data = rows.map(({ questions, schedules, sharedAt, ...quiz }) => ({
      ...quiz,
      questionCount: questions.length,
      totalPoints: sumPoints(questions),
      state: quizState(schedules, hasWrittenQuestion(questions), now),
      shared: !!sharedAt,
    }));
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  /**
   * The quizzes other teachers shared that the caller may read, without those of their own courses
   * (FR .24). An administrator has them all in their own list, so gets none here.
   */
  async findShared(user: AuthUserContext | undefined, query: SharedQuizListQueryDto): Promise<SharedQuizListPage> {
    const shared = await sharedQuizScope(this.prisma, user);
    const { page = 1, pageSize = 10, schoolId } = query;
    if (!shared.teacherId) return new PaginatedResponseDto([], 0, page, pageSize);
    const search = query.search?.split('\u0000').join('').trim();
    const contains = (text: string) => ({ contains: text, mode: 'insensitive' as const });
    const where: Prisma.QuizWhereInput = {
      AND: [
        shared.where,
        // A course without a teacher is nobody's own.
        { course: { OR: [{ teacherId: null }, { teacherId: { notIn: shared.teacherId.in } }] } },
        ...(schoolId ? [{ course: { schoolId } }] : []),
        ...(search
          ? [
              {
                OR: [
                  { title: contains(search) },
                  { course: { name: contains(search) } },
                  // Each word in either name, so that "Ana Ríos" finds her.
                  {
                    course: {
                      teacher: {
                        AND: search
                          .split(/\s+/)
                          .map((word) => ({ OR: [{ firstName: contains(word) }, { fatherName: contains(word) }] })),
                      },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.quiz.findMany({
        where,
        orderBy: listOrderBy<Prisma.QuizOrderByWithRelationInput>(query, SHARED_SORTS, {
          orderBy: 'sharedAt',
          orderDirection: 'desc',
        }),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          sharedAt: true,
          course: SHARED_COURSE,
          questions: { select: { points: true } },
        },
      }),
      this.prisma.quiz.count({ where }),
    ]);
    const data = rows.map(({ id, title, course, questions, sharedAt }) => ({
      id,
      title,
      course: { id: course.id, name: course.name },
      teacher: teacherName(course.teacher),
      questionCount: questions.length,
      totalPoints: sumPoints(questions),
      sharedAt: sharedAt as Date,
    }));
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  /** One shared quiz to read (FR .24). */
  async findOneShared(user: AuthUserContext | undefined, id: string): Promise<SharedQuizDetail> {
    const shared = await sharedQuizScope(this.prisma, user);
    const quiz = await this.prisma.quiz.findFirst({
      where: { id: requireText(id, 'id'), ...shared.where },
      select: SHARED_QUIZ,
    });
    if (!quiz) throw new NotFoundException(apiError('work.quizNotFound'));
    const { course, questions, sharedAt } = quiz;
    return {
      id: quiz.id,
      title: quiz.title,
      details: cleanRichText(quiz.details),
      course: { id: course.id, name: course.name },
      teacher: teacherName(course.teacher),
      timeLimitMinutes: quiz.timeLimitMinutes,
      oneAtATime: quiz.oneAtATime,
      sharedAt: sharedAt as Date,
      questions: questions.map(questionView),
    };
  }

  async findOne(user: AuthUserContext | undefined, id: string): Promise<QuizDetail> {
    return this.view(this.prisma, await this.load(this.prisma, await this.scoped(user, id)));
  }

  async create(user: AuthUserContext | undefined, input: CreateQuizInput): Promise<QuizDetail> {
    const course = await this.staffCourse(user, input.courseId);
    const { create } = questionChanges([], input.questions ?? []);
    const { id } = await this.prisma.quiz.create({
      data: {
        title: input.title,
        details: cleanRichText(input.details),
        ...(input.timeLimitMinutes != null && { timeLimitMinutes: input.timeLimitMinutes }),
        ...(input.oneAtATime !== undefined && { oneAtATime: input.oneAtATime }),
        ...(input.showAnswers !== undefined && { showAnswers: input.showAnswers }),
        ...(input.shared && { sharedAt: this.clock.now() }),
        organization: { connect: { id: course.organizationId } },
        course: { connect: { id: course.id } },
        ...(course.teacherId && { teacher: { connect: { id: course.teacherId } } }),
        questions: { create: create.map(nested) },
      },
      select: { id: true },
    });
    return this.findOne(user, id);
  }

  /**
   * A new private draft with the details, time limit, way of showing, choice about the right answers and
   * questions of a quiz that is the caller's or shared with them, in one of their courses.
   */
  async copy(user: AuthUserContext | undefined, id: string, input: CopyQuizInput): Promise<QuizDetail> {
    const own = await this.scoped(user, id);
    const shared = await sharedQuizScope(this.prisma, user);
    const source = await this.prisma.quiz.findFirst({
      where: { id: own.id, OR: [{ organizationId: own.organizationId, course: own.course }, shared.where] },
      select: COPIED,
    });
    if (!source) throw new NotFoundException(apiError('work.quizNotFound'));
    // Without their ids, so `create` writes them as new ones.
    const questions = source.questions.map((q) => ({
      type: q.type as QuizQuestionKind,
      question: q.question,
      points: q.points === null ? null : Number(q.points),
      options: q.options.map(({ option, isCorrect }) => ({ option, isCorrect })),
    }));
    const { details, timeLimitMinutes, oneAtATime, showAnswers } = source;
    const { title, courseId } = input;
    return this.create(user, { title, courseId, details, timeLimitMinutes, oneAtATime, showAnswers, questions });
  }

  async update(user: AuthUserContext | undefined, id: string, input: UpdateQuizInput): Promise<QuizDetail> {
    return this.holding(user, id, async (tx, quiz) => {
      const moving = input.courseId !== undefined && input.courseId !== quiz.courseId;
      const course = moving
        ? await this.staffCourse(user, input.courseId as string)
        : { id: quiz.courseId, teacherId: quiz.course.teacherId, schoolId: quiz.course.schoolId };
      const scheduled = quiz.schedules.length > 0;
      if (moving && scheduled) throw new ConflictException(apiError('work.quizScheduledCourse'));
      const started = quiz._count.attempts > 0;
      const limit = input.timeLimitMinutes;
      if (started && limit !== undefined && limit !== quiz.timeLimitMinutes) {
        throw new ConflictException(apiError('work.quizStartedTimeLimit'));
      }
      const { oneAtATime } = input;
      if (started && oneAtATime !== undefined && oneAtATime !== quiz.oneAtATime) {
        throw new ConflictException(apiError('work.quizStartedOneAtATime'));
      }
      const changes = input.questions && questionChanges(quiz.questions, input.questions);
      if (changes && hasChanges(changes)) {
        if (started) throw new ConflictException(apiError('work.quizAnsweredChange'));
        await this.write(tx, quiz.id, changes);
      }
      // At another school it would reach other teachers, so it ends private whatever was sent (BR .21).
      const otherSchool = course.schoolId !== quiz.course.schoolId;
      let sharedAt: Date | null | undefined;
      if (otherSchool || input.shared === false) sharedAt = null;
      // One already shared keeps its date.
      else if (input.shared && !quiz.sharedAt) sharedAt = this.clock.now();
      // Another course's categories and column aren't this quiz's: it starts without counting (BR .16).
      if (moving) await tx.grade.updateMany({ where: { quizId: quiz.id }, data: { quizId: null } });
      await tx.quiz.update({
        where: { id: quiz.id },
        data: {
          ...(moving && { counts: false, bucket: { disconnect: true }, period: { disconnect: true } }),
          ...(input.title !== undefined && { title: input.title }),
          ...(input.details !== undefined && { details: cleanRichText(input.details) }),
          ...(limit !== undefined && { timeLimitMinutes: limit }),
          ...(oneAtATime !== undefined && { oneAtATime }),
          ...(input.showAnswers !== undefined && { showAnswers: input.showAnswers }),
          ...(sharedAt !== undefined && { sharedAt }),
          course: { connect: { id: course.id } },
          teacher: course.teacherId ? { connect: { id: course.teacherId } } : { disconnect: true },
        },
      });
      const saved = await this.load(tx, { id: quiz.id });
      if (scheduled) {
        // Thrown after writing: the transaction takes it all back.
        const issues = issuesOf(saved);
        if (issues.length) {
          throw new BadRequestException({ ...apiError('work.quizScheduledIncomplete'), issues });
        }
      }
      return this.view(tx, saved);
    });
  }

  /** Creates or changes the schedules of the groups sent, all or none; the others stay (FR .6, .7). */
  async schedule(user: AuthUserContext | undefined, id: string, input: ScheduleQuizInput): Promise<QuizDetail> {
    const moved: string[] = [];
    const detail = await this.holding(user, id, async (tx, quiz) => {
      const issues = issuesOf(quiz);
      if (issues.length) throw new BadRequestException({ ...apiError('work.quizIncomplete'), issues });
      const written = hasWrittenQuestion(quiz.questions);
      const { timezone } = quiz.course.school;
      const typed = { opensAt: localInstant(input.opensAt, timezone), closesAt: localInstant(input.closesAt, timezone) };
      if (!typed.opensAt || !typed.closesAt) throw new BadRequestException(apiError('work.quizBadTime'));
      const groups = await tx.classGroup.count({
        where: {
          id: { in: input.classGroupIds },
          organizationId: quiz.organizationId,
          studyPlanId: quiz.course.studyPlanId,
        },
      });
      if (groups !== input.classGroupIds.length) {
        throw new BadRequestException(apiError('work.quizGroupNotInCourse'));
      }

      const now = this.clock.now();
      const started = startedGroups(quiz);
      const rows = input.classGroupIds.map((classGroupId) => {
        const current = quiz.schedules.find((s) => s.classGroupId === classGroupId);
        // The stored instant stays when its time on the school's clock is sent back.
        const [opensAt, closesAt] = (['opensAt', 'closesAt'] as const).map((key) =>
          current && onSchoolClock(current[key], timezone) === input[key] ? current[key] : (typed[key] as Date),
        );
        // Published results lock the group's times; without written answers there is nothing published.
        const changed =
          current &&
          (opensAt.getTime() !== current.opensAt.getTime() || closesAt.getTime() !== current.closesAt.getTime());
        if (changed && written && current.resultsPublishedAt) {
          throw new ConflictException(apiError('work.quizPublishedTimes'));
        }
        if (closesAt <= opensAt) throw new BadRequestException(apiError('work.quizClosesBeforeOpens'));
        if (closesAt <= now) throw new BadRequestException(apiError('work.quizClosesPast'));
        if (current && started.has(classGroupId) && opensAt.getTime() !== current.opensAt.getTime()) {
          throw new ConflictException(apiError('work.quizStartedOpening'));
        }
        return { classGroupId, opensAt, closesAt };
      });
      // The groups to tell: new ones, and those with other times.
      const news: { id: string; classGroupId: string; opensAt: Date; closesAt: Date }[] = [];
      for (const { classGroupId, opensAt, closesAt } of rows) {
        const { id: scheduleId } = await tx.quizSchedule.upsert({
          where: { quizId_classGroupId: { quizId: quiz.id, classGroupId } },
          create: { quizId: quiz.id, classGroupId, opensAt, closesAt },
          update: { opensAt, closesAt },
          select: { id: true },
        });
        const current = quiz.schedules.find((s) => s.classGroupId === classGroupId);
        if (current?.opensAt.getTime() !== opensAt.getTime() || current.closesAt.getTime() !== closesAt.getTime()) {
          news.push({ id: scheduleId, classGroupId, opensAt, closesAt });
        }
        if (current && started.has(classGroupId) && closesAt.getTime() !== current.closesAt.getTime()) {
          // Those already out of time are handed in first, so a later closing doesn't bring them back.
          await handInExpired(tx, now, { scheduleId: current.id });
          moved.push(current.id);
          await moveDeadlines(tx, { scheduleId: current.id, limit: quiz.timeLimitMinutes, closesAt, now });
        }
      }
      // After the loop, so who was just handed in out of time isn't told.
      await notifyQuizScheduled(tx, quiz, news, { now, timeZone: schoolLocalTime(now, timezone).timezone });
      return this.view(tx, await this.load(tx, { id: quiz.id }));
    });
    for (const scheduleId of moved) await gradePending(this.prisma, this.clock.now(), { scheduleId });
    return detail;
  }

  async unschedule(user: AuthUserContext | undefined, id: string, classGroupId: string): Promise<QuizDetail> {
    const group = requireText(classGroupId, 'classGroupId');
    return this.holding(user, id, async (tx, quiz) => {
      const current = quiz.schedules.find((s) => s.classGroupId === group);
      if (!current) throw new NotFoundException(apiError('work.quizScheduleNotFound'));
      if (hasWrittenQuestion(quiz.questions) && current.resultsPublishedAt) {
        throw new ConflictException(apiError('work.quizPublishedRemove'));
      }
      if (startedGroups(quiz).has(group)) {
        throw new ConflictException(apiError('work.quizStartedRemove'));
      }
      await tx.quizSchedule.deleteMany({ where: { quizId: quiz.id, classGroupId: group } });
      return this.view(tx, await this.load(tx, { id: quiz.id }));
    });
  }

  async remove(user: AuthUserContext | undefined, id: string): Promise<QuizRemoved> {
    return this.holding(user, id, async (tx, quiz) => {
      if (quiz._count.attempts) throw new ConflictException(apiError('work.quizAnsweredDelete'));
      await tx.quiz.delete({ where: { id: quiz.id } });
      return { id: quiz.id };
    });
  }

  /** The filter that finds this quiz only if it is the caller's to work on. */
  private async scoped(user: AuthUserContext | undefined, id: string): Promise<Prisma.QuizWhereInput> {
    const scope = await staffCourseScope(this.prisma, user);
    return { id: requireText(id, 'id'), organizationId: scope.organizationId, course: scope };
  }

  /**
   * A transaction on one of the caller's quizzes. Writing first holds the quiz's row, so saves and
   * schedules of one quiz go one after the other, and each reads what the one before left. A student
   * starting the quiz shares that row, so a start never crosses one of these writes.
   */
  private async holding<T>(
    user: AuthUserContext | undefined,
    id: string,
    work: (tx: Prisma.TransactionClient, quiz: LoadedQuiz) => Promise<T>,
  ): Promise<T> {
    const where = await this.scoped(user, id);
    return this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.quiz.updateMany({ where, data: { updatedAt: new Date() } });
        if (!count) throw new NotFoundException(apiError('work.quizNotFound'));
        return work(tx, await this.load(tx, where));
      },
      { timeout: SAVE_TIMEOUT_MS },
    );
  }

  /** A course the caller may put a quiz in; 404 whether or not it exists. */
  private async staffCourse(user: AuthUserContext | undefined, courseId: string) {
    const course = await this.prisma.course.findFirst({
      where: { id: requireText(courseId, 'courseId'), ...(await staffCourseScope(this.prisma, user)) },
      select: { id: true, organizationId: true, teacherId: true, schoolId: true },
    });
    if (!course) throw new NotFoundException(apiError('access.courseNotFound'));
    return course;
  }

  private async load(db: Prisma.TransactionClient, where: Prisma.QuizWhereInput): Promise<LoadedQuiz> {
    const quiz = await db.quiz.findFirst({ where, include: WITH_QUESTIONS });
    if (!quiz) throw new NotFoundException(apiError('work.quizNotFound'));
    return quiz;
  }

  private async write(tx: Prisma.TransactionClient, quizId: string, changes: QuestionChanges): Promise<void> {
    if (changes.deleteOptions.length) {
      await tx.quizQuestionOption.deleteMany({ where: { id: { in: changes.deleteOptions } } });
    }
    if (changes.delete.length) {
      await tx.quizQuestion.deleteMany({ where: { id: { in: changes.delete }, quizId } });
    }
    for (const { id, data } of changes.update) await tx.quizQuestion.update({ where: { id }, data });
    for (const { id, data } of changes.updateOptions) await tx.quizQuestionOption.update({ where: { id }, data });
    if (changes.createOptions.length) await tx.quizQuestionOption.createMany({ data: changes.createOptions });
    for (const question of changes.create) {
      await tx.quizQuestion.create({ data: { ...nested(question), quiz: { connect: { id: quizId } } } });
    }
  }

  private async view(db: Prisma.TransactionClient, quiz: LoadedQuiz): Promise<QuizDetail> {
    const now = this.clock.now();
    const planned = await db.classGroup.findMany({
      where: { organizationId: quiz.organizationId, studyPlanId: quiz.course.studyPlanId },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const inCourse = new Set(planned.map((g) => g.id));
    const moved = quiz.schedules
      .filter((s) => !inCourse.has(s.classGroupId))
      .map((s) => ({ id: s.classGroupId, name: s.classGroup.name }));
    const started = startedGroups(quiz);
    const written = hasWrittenQuestion(quiz.questions);
    const groups = [...planned, ...moved]
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))
      .map(({ id, name }) => {
        const schedule = quiz.schedules.find((s) => s.classGroupId === id);
        return {
          id,
          name,
          inCourse: inCourse.has(id),
          schedule: schedule
            ? {
                opensAt: schedule.opensAt,
                closesAt: schedule.closesAt,
                state: scheduleState(schedule, written, now),
                started: started.has(id),
                published: resultsArePublished(schedule, written, now),
              }
            : null,
        };
      });
    return {
      id: quiz.id,
      title: quiz.title,
      // Every answer has the same formats, whenever the text was saved.
      details: cleanRichText(quiz.details),
      course: { id: quiz.course.id, name: quiz.course.name },
      state: quizState(quiz.schedules, written, now),
      updatedAt: quiz.updatedAt,
      timeLimitMinutes: quiz.timeLimitMinutes,
      oneAtATime: quiz.oneAtATime,
      showAnswers: quiz.showAnswers,
      shared: !!quiz.sharedAt,
      timezone: schoolLocalTime(now, quiz.course.school.timezone).timezone,
      started: quiz._count.attempts > 0,
      groups,
      questions: quiz.questions.map(questionView),
    };
  }
}
