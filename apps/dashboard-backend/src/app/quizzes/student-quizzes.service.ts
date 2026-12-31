import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import { cleanRichText, QuizQuestionKind } from '@/shared';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { enrolledCourses } from '../courses/course-roster';
import { CLOCK, Clock, schoolLocalTime, systemClock } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { SaveQuizAnswerInput } from './dto/student-quiz.input';
import {
  StudentQuizAnswerSaved,
  StudentQuizDetail,
  StudentQuizItem,
  StudentQuizList,
  StudentQuizStatus,
} from './entities/student-quiz.entity';
import { handIn, handInExpired, isOutOfTime, lockAttempt, shareQuiz } from './quiz-attempts.sql';

const PAST_LIMIT = 100;

/** A whole class starts at the same minute: wait for a connection rather than fail. */
const TRANSACTION = { maxWait: 10_000, timeout: 10_000 };

const IN_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

/** No query here selects whether an option is correct (BR-ACA-004.11). */
const header = (studentId: string, classGroupId: string | null) =>
  ({
    id: true,
    title: true,
    timeLimitMinutes: true,
    course: { select: { id: true, name: true } },
    questions: { select: { points: true } },
    // A student with no group matches no schedule.
    schedules: { where: { classGroupId: classGroupId ?? '' }, select: { opensAt: true, closesAt: true } },
    attempts: {
      where: { studentId },
      orderBy: { number: 'desc' },
      take: 1,
      select: {
        id: true,
        startedAt: true,
        deadlineAt: true,
        submittedAt: true,
        autoSubmitted: true,
        schedule: { select: { opensAt: true, closesAt: true } },
        _count: { select: { answers: true } },
      },
    },
  }) satisfies Prisma.QuizSelect;

type Header = Prisma.QuizGetPayload<{ select: ReturnType<typeof header> }>;

interface Me {
  id: string;
  organizationId: string;
  classGroupId: string | null;
  school: { timezone: string };
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** The times of an attempt are those of the group it was started in, wherever the student is now. */
function itemOf({ id, title, timeLimitMinutes, course, questions, schedules, attempts }: Header, now: Date): StudentQuizItem {
  const [attempt] = attempts;
  const { opensAt, closesAt } = attempt?.schedule ?? schedules[0];
  let status: StudentQuizStatus;
  if (attempt) status = attempt.submittedAt ? 'HANDED_IN' : 'IN_PROGRESS';
  else if (now < opensAt) status = 'UPCOMING';
  else status = now < closesAt ? 'OPEN' : 'MISSED';
  return {
    id,
    title,
    course,
    opensAt,
    closesAt,
    questionCount: questions.length,
    totalPoints: questions.reduce((sum, q) => sum + Number(q.points ?? 0), 0),
    timeLimitMinutes,
    status,
    ...(attempt && {
      attempt: {
        id: attempt.id,
        startedAt: attempt.startedAt,
        deadlineAt: attempt.deadlineAt,
        submittedAt: attempt.submittedAt,
        autoSubmitted: attempt.autoSubmitted,
        answeredCount: attempt._count.answers,
      },
    }),
  };
}

/**
 * A student's own quizzes (ACA-004): those scheduled for their group in a course they are enrolled
 * in, and those they have started. Anything else answers as a quiz that doesn't exist (BR .19).
 */
@Injectable()
export class StudentQuizzesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  async findAll(user: AuthUserContext | undefined): Promise<StudentQuizList> {
    const me = await this.me(user);
    const now = this.clock.now();
    await handInExpired(this.prisma, now, { studentId: me.id });
    const quizzes = await this.prisma.quiz.findMany({
      where: this.mine(me),
      select: header(me.id, me.classGroupId),
    });
    const items = quizzes.map((quiz) => itemOf(quiz, now));
    const by = (key: 'opensAt' | 'closesAt', of: StudentQuizStatus[]) =>
      items
        .filter((item) => of.includes(item.status))
        .sort((a, b) => a[key].getTime() - b[key].getTime() || a.title.localeCompare(b.title, 'es'));
    return {
      now,
      timezone: this.timezone(me, now),
      data: [
        ...by('closesAt', ['OPEN', 'IN_PROGRESS']),
        ...by('opensAt', ['UPCOMING']),
        ...by('closesAt', ['HANDED_IN', 'MISSED']).reverse().slice(0, PAST_LIMIT),
      ],
    };
  }

  async findOne(user: AuthUserContext | undefined, id: string): Promise<StudentQuizDetail> {
    const me = await this.me(user);
    const now = this.clock.now();
    await handInExpired(this.prisma, now, { studentId: me.id });
    return this.view(me, requireText(id, 'id'), now);
  }

  /** Starts the quiz, or goes on with the attempt there is (BR .7, .9). */
  async start(user: AuthUserContext | undefined, id: string): Promise<StudentQuizDetail> {
    const me = await this.me(user);
    const quizId = requireText(id, 'id');
    await handInExpired(this.prisma, this.clock.now(), { studentId: me.id });
    try {
      await this.prisma.$transaction(async (tx) => {
        const [locked] = await shareQuiz(tx, quizId, me.organizationId);
        if (!locked) throw new NotFoundException(apiError('work.quizNotFound'));
        const current = await tx.quizAttempt.findFirst({
          where: { quizId, studentId: me.id },
          orderBy: { number: 'desc' },
          select: { submittedAt: true },
        });
        if (current?.submittedAt) throw new ConflictException(apiError('work.quizHandedIn'));
        if (current) return;

        const quiz = await tx.quiz.findFirst({
          where: { id: quizId, course: enrolledCourses({ id: me.id }) },
          select: {
            timeLimitMinutes: true,
            schedules: {
              where: { classGroupId: me.classGroupId ?? '' },
              select: { id: true, opensAt: true, closesAt: true },
            },
          },
        });
        const schedule = quiz?.schedules[0];
        if (!quiz || !schedule) throw new NotFoundException(apiError('work.quizNotFound'));
        const now = this.clock.now();
        if (now < schedule.opensAt) throw new ConflictException(apiError('work.quizNotOpenYet'));
        if (now >= schedule.closesAt) throw new ConflictException(apiError('work.quizClosed'));
        const limit = quiz.timeLimitMinutes;
        const deadlineAt =
          limit === null
            ? schedule.closesAt
            : new Date(Math.min(now.getTime() + limit * 60_000, schedule.closesAt.getTime()));
        await tx.quizAttempt.create({
          data: { quizId, scheduleId: schedule.id, studentId: me.id, startedAt: now, deadlineAt },
          select: { id: true },
        });
      }, TRANSACTION);
    } catch (error) {
      // Started at the same time from somewhere else: that attempt is the one.
      if (!isUniqueViolation(error)) throw error;
    }
    return this.view(me, quizId, this.clock.now());
  }

  async saveAnswer(
    user: AuthUserContext | undefined,
    attemptId: string,
    questionId: string,
    input: SaveQuizAnswerInput,
  ): Promise<StudentQuizAnswerSaved> {
    const me = await this.me(user);
    const id = requireText(attemptId, 'id');
    const question = requireText(questionId, 'questionId');
    // A refusal is returned, not thrown, so that handing in an attempt found out of time stays done.
    const result = await this.prisma.$transaction(async (tx) => {
      const [attempt] = await lockAttempt(tx, id, me.id);
      if (!attempt) throw new NotFoundException(apiError('work.quizNotFound'));
      const now = this.clock.now();
      if (attempt.submittedAt && !attempt.autoSubmitted) return 'work.quizHandedIn' as const;
      if (isOutOfTime(attempt.deadlineAt, now)) {
        await handInExpired(tx, now, { id });
        return 'work.quizTimeUp' as const;
      }
      if (attempt.submittedAt) return 'work.quizHandedIn' as const;

      await this.write(tx, { attemptId: id, quizId: attempt.quizId, questionId: question }, input);
      const answeredCount = await tx.quizAnswer.count({ where: { attemptId: id } });
      return { now, savedAt: now, deadlineAt: attempt.deadlineAt, answeredCount };
    }, TRANSACTION);
    if (typeof result === 'string') throw new ConflictException(apiError(result));
    return result;
  }

  /** Hands the attempt in; handing it in again changes nothing. */
  async submit(user: AuthUserContext | undefined, attemptId: string): Promise<StudentQuizDetail> {
    const me = await this.me(user);
    const id = requireText(attemptId, 'id');
    const attempt = await this.prisma.quizAttempt.findFirst({
      where: { id, studentId: me.id },
      select: { quizId: true },
    });
    if (!attempt) throw new NotFoundException(apiError('work.quizNotFound'));
    const now = this.clock.now();
    await handIn(this.prisma, id, now);
    return this.view(me, attempt.quizId, now);
  }

  private async write(
    tx: Prisma.TransactionClient,
    { attemptId, quizId, questionId }: { attemptId: string; quizId: string; questionId: string },
    { optionIds = [], text = '' }: SaveQuizAnswerInput,
  ): Promise<void> {
    const question = await tx.quizQuestion.findFirst({
      where: { id: questionId, quizId },
      select: { type: true, options: { select: { id: true } } },
    });
    if (!question) throw new BadRequestException(apiError('work.quizAnswerQuestion'));
    const own = new Set(question.options.map((o) => o.id));
    if (new Set(optionIds).size < optionIds.length || !optionIds.every((option) => own.has(option))) {
      throw new BadRequestException(apiError('work.quizAnswerOption'));
    }
    if (question.type !== 'MULTIPLE_CHOICE' && optionIds.length > 1) {
      throw new BadRequestException(apiError('work.quizAnswerOneOption'));
    }
    const written = text.trim() ? text : null;
    if (written !== null && question.type !== 'TEXT') {
      throw new BadRequestException(apiError('work.quizAnswerText'));
    }

    if (written === null && !optionIds.length) {
      await tx.quizAnswer.deleteMany({ where: { attemptId, questionId } });
      return;
    }
    const chosen = optionIds.map((id) => ({ id }));
    await tx.quizAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      create: { attemptId, questionId, text: written, options: { connect: chosen } },
      update: { text: written, options: { set: chosen } },
      select: { id: true },
    });
  }

  /** The caller's own student record in their organization (BR-HOM-001.8). */
  private async me(user: AuthUserContext | undefined): Promise<Me> {
    if (!user?.userId) throw new ForbiddenException(apiError('access.notAuthenticated'));
    const organizationId = user.organizationId;
    if (!organizationId) throw new ForbiddenException(apiError('access.organizationRequired'));
    const student = await this.prisma.student.findFirst({
      where: { userId: user.userId, organizationId },
      select: { id: true, organizationId: true, classGroupId: true, school: { select: { timezone: true } } },
    });
    if (!student) throw new ForbiddenException(apiError('family.noStudentProfile'));
    return student;
  }

  private mine({ id, organizationId, classGroupId }: Me): Prisma.QuizWhereInput {
    const scheduled = { schedules: { some: { classGroupId: classGroupId ?? '' } }, course: enrolledCourses({ id }) };
    return { organizationId, OR: [scheduled, { attempts: { some: { studentId: id } } }] };
  }

  private timezone(me: Me, now: Date): string {
    return schoolLocalTime(now, me.school.timezone).timezone;
  }

  /** The quiz as the student may see it now: the questions only while they are answering. */
  private async view(me: Me, id: string, now: Date): Promise<StudentQuizDetail> {
    const quiz = await this.prisma.quiz.findFirst({
      where: { id, ...this.mine(me) },
      select: { ...header(me.id, me.classGroupId), details: true, oneAtATime: true },
    });
    if (!quiz) throw new NotFoundException(apiError('work.quizNotFound'));
    const { details, oneAtATime, ...rest } = quiz;
    const item = itemOf(rest, now);
    const detail: StudentQuizDetail = {
      now,
      timezone: this.timezone(me, now),
      ...item,
      ...(item.status !== 'UPCOMING' && { details: cleanRichText(details) }),
    };
    if (item.status !== 'IN_PROGRESS' || !item.attempt) return detail;

    const [questions, answers] = await Promise.all([
      this.prisma.quizQuestion.findMany({
        where: { quizId: id },
        orderBy: IN_ORDER,
        select: {
          id: true,
          type: true,
          question: true,
          points: true,
          options: { orderBy: IN_ORDER, select: { id: true, option: true } },
        },
      }),
      this.prisma.quizAnswer.findMany({
        where: { attemptId: item.attempt.id },
        select: { questionId: true, text: true, options: { select: { id: true } } },
      }),
    ]);
    const given = new Map(answers.map((a) => [a.questionId, a]));
    return {
      ...detail,
      oneAtATime,
      questions: questions.map((q) => ({
        id: q.id,
        type: q.type as QuizQuestionKind,
        text: cleanRichText(q.question),
        points: Number(q.points ?? 0),
        options: q.options.map((o) => ({ id: o.id, text: o.option })),
      })),
      // In the order of the questions and of their options.
      answers: questions.flatMap((q) => {
        const answer = given.get(q.id);
        if (!answer) return [];
        const chosen = new Set(answer.options.map((o) => o.id));
        const optionIds = q.options.map((o) => o.id).filter((option) => chosen.has(option));
        return [{ questionId: q.id, optionIds, text: answer.text }];
      }),
    };
  }
}
