import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import { cleanRichText, hasWrittenQuestion, QuizQuestionKind } from '@/shared';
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
import { ACTIVE_ENROLLMENT, enrolledCourses } from '../courses/course-roster';
import { CLOCK, Clock, schoolLocalTime, systemClock } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { SaveQuizAnswerInput } from './dto/student-quiz.input';
import {
  StudentQuizAnswerSaved,
  StudentQuizDetail,
  StudentQuizItem,
  StudentQuizList,
  StudentQuizResult,
  StudentQuizReviewQuestion,
  StudentQuizStatus,
  StudentQuizWrittenAnswer,
} from './entities/student-quiz.entity';
import { handIn, handInExpired, isOutOfTime, lockAttempt, shareQuiz } from './quiz-attempts.sql';
import {
  deadlineOf,
  isClosedForEveryone,
  isExtended,
  nextNumber,
  openExtension,
  ownClosing,
  ownLimit,
  pendingExtension,
} from './quiz-extensions';
import { gradeAttempt, gradePending, settle } from './quiz-grading';
import { studentSeesScore } from './quiz-state';

const PAST_LIMIT = 100;
/** How far ahead the home looks for what opens, to the minute. */
const SOON_MS = 7 * 24 * 60 * 60_000;

/** A whole class starts at the same minute: wait for a connection rather than fail. */
const TRANSACTION = { maxWait: 10_000, timeout: 10_000 };

const IN_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

/**
 * No query here selects whether an option is correct, the points of an answer or a comment (BR-ACA-004.11);
 * only the review and the written answers do, once BR .14 allows it.
 */
const header = (studentId: string) =>
  ({
    id: true,
    title: true,
    timeLimitMinutes: true,
    course: {
      select: {
        id: true,
        name: true,
        // Their own, to know whether another chance still holds for them.
        enrollments: { where: { ...ACTIVE_ENROLLMENT, studentId }, select: { studentId: true } },
      },
    },
    // All of them: the right answers wait for every student's own closing (BR .14). Only the caller's are
    // read any further, and nothing of another's leaves the API.
    extensions: {
      select: {
        studentId: true,
        scheduleId: true,
        number: true,
        closesAt: true,
        extraMinutes: true,
        schedule: { select: { opensAt: true, closesAt: true } },
      },
    },
    showAnswers: true,
    questions: { select: { points: true, type: true } },
    // All of them: the right answers wait until the quiz has closed for every group.
    schedules: { select: { classGroupId: true, opensAt: true, closesAt: true } },
    attempts: {
      where: { studentId },
      orderBy: { number: 'desc' },
      take: 1,
      select: {
        id: true,
        scheduleId: true,
        number: true,
        startedAt: true,
        deadlineAt: true,
        submittedAt: true,
        autoSubmitted: true,
        score: true,
        schedule: { select: { opensAt: true, closesAt: true, resultsPublishedAt: true } },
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

const isScored = (questions: Header['questions'], attempt: Header['attempts'][number]) =>
  attempt.score !== null && studentSeesScore(hasWrittenQuestion(questions), attempt, attempt.schedule);

/** BR .14: the score is out and nobody can still answer, by a group's closing or by their own. */
const isReleased = (
  { questions, schedules, extensions }: Pick<Header, 'questions' | 'schedules' | 'extensions'>,
  attempt: Header['attempts'][number],
  now: Date,
) => isScored(questions, attempt) && isClosedForEveryone(schedules, extensions, now);

/**
 * What a student reads of a handed-in quiz (FR .17, BR .13, .14). The score needs, with written questions,
 * the group's results published. The right answers need what `isReleased` says, too.
 */
function resultOf(
  { showAnswers, questions, schedules, extensions }: Header,
  attempt: Header['attempts'][number],
  now: Date,
): StudentQuizResult {
  const scored = isScored(questions, attempt);
  let answers: StudentQuizResult['answers'] = 'NEVER';
  if (showAnswers) answers = isReleased({ questions, schedules, extensions }, attempt, now) ? 'SHOWN' : 'LATER';
  return scored ? { status: 'SCORED', score: Number(attempt.score), answers } : { status: 'WAITING', answers };
}

/**
 * The quiz as it stands for one student (FR .22). The times of an attempt are those of the group it was
 * started in, wherever the student is now, and an extension not used yet brings its own group's. Their own
 * closing and limit are the ones said.
 */
function itemOf(quiz: Header, { id: studentId, classGroupId }: Me, now: Date): StudentQuizItem {
  const { id, title, timeLimitMinutes, course, questions, schedules, attempts } = quiz;
  const [latest] = attempts;
  const own = quiz.extensions.filter((x) => x.studentId === studentId);
  const answering = !!latest && !latest.submittedAt;
  // More time or another chance that waits to be started; only for who is still in the course.
  const pending =
    !answering && course.enrollments.length ? pendingExtension(own, nextNumber(latest), now) : undefined;
  // The attempt these times are of: none while one waits to be started.
  const attempt = pending ? undefined : latest;
  // An attempt takes only what was given on its own schedule: not what was left in a group they came from.
  const extension = pending ?? own.find((x) => x.number === attempt?.number && x.scheduleId === attempt.scheduleId);
  const schedule = (pending?.schedule ??
    attempt?.schedule ??
    schedules.find((s) => s.classGroupId === classGroupId)) as Header['schedules'][number];
  const { opensAt } = schedule;
  const closesAt = ownClosing(schedule.closesAt, extension);
  let status: StudentQuizStatus;
  if (attempt) status = attempt.submittedAt ? 'HANDED_IN' : 'IN_PROGRESS';
  else if (now < opensAt) status = 'UPCOMING';
  else status = now < closesAt ? 'OPEN' : 'MISSED';
  const number = attempt?.number ?? nextNumber(latest);
  return {
    id,
    title,
    course: { id: course.id, name: course.name },
    opensAt,
    closesAt,
    questionCount: questions.length,
    totalPoints: questions.reduce((sum, q) => sum + Number(q.points ?? 0), 0),
    timeLimitMinutes: ownLimit(timeLimitMinutes, extension),
    status,
    extended: isExtended(timeLimitMinutes, schedule.closesAt, extension),
    newChance: number > 1 && (status === 'OPEN' || status === 'IN_PROGRESS'),
    ...(pending && latest && { previousScore: isScored(questions, latest) ? Number(latest.score) : null }),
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
    ...(attempt?.submittedAt && { result: resultOf(quiz, attempt, now) }),
  };
}

/**
 * A student's own quizzes (ACA-004): those scheduled for their group, or given to them alone, in a course
 * they are enrolled in, and those they have started. Anything else answers as a quiz that doesn't exist
 * (BR .19).
 */
@Injectable()
export class StudentQuizzesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** With `soon`, only what the home shows: open, in progress, or opening within 7 days. */
  async findAll(user: AuthUserContext | undefined, soon = false): Promise<StudentQuizList> {
    const me = await this.me(user);
    const now = this.clock.now();
    await settle(this.prisma, now, { studentId: me.id });
    const where = soon ? this.soon(me, now) : this.mine(me, now);
    const quizzes = await this.prisma.quiz.findMany({ where, select: header(me.id) });
    let items = quizzes.map((quiz) => itemOf(quiz, me, now));
    // The filter also finds who was given their own times and has already handed in.
    if (soon) items = items.filter((item) => ['OPEN', 'IN_PROGRESS', 'UPCOMING'].includes(item.status));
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
    await settle(this.prisma, now, { studentId: me.id });
    return this.view(me, requireText(id, 'id'), now);
  }

  /** Starts the quiz, or another attempt they were given, or goes on with the one there is (BR .7, .9). */
  async start(user: AuthUserContext | undefined, id: string): Promise<StudentQuizDetail> {
    const me = await this.me(user);
    const quizId = requireText(id, 'id');
    await settle(this.prisma, this.clock.now(), { studentId: me.id });
    try {
      await this.prisma.$transaction(async (tx) => {
        const [locked] = await shareQuiz(tx, quizId, me.organizationId);
        if (!locked) throw new NotFoundException(apiError('work.quizNotFound'));
        const current = await tx.quizAttempt.findFirst({
          where: { quizId, studentId: me.id },
          orderBy: { number: 'desc' },
          select: { number: true, submittedAt: true },
        });
        if (current && !current.submittedAt) return;
        const number = nextNumber(current);

        const quiz = await tx.quiz.findFirst({
          where: { id: quizId, course: enrolledCourses({ id: me.id }) },
          select: {
            timeLimitMinutes: true,
            schedules: {
              where: { classGroupId: me.classGroupId ?? '' },
              select: { id: true, opensAt: true, closesAt: true },
            },
            extensions: {
              where: { studentId: me.id, number },
              select: {
                number: true,
                closesAt: true,
                extraMinutes: true,
                schedule: { select: { id: true, opensAt: true, closesAt: true } },
              },
            },
          },
        });
        const now = this.clock.now();
        const extension = quiz ? pendingExtension(quiz.extensions, number, now) : undefined;
        if (current && !extension) throw new ConflictException(apiError('work.quizHandedIn'));
        const schedule = extension?.schedule ?? quiz?.schedules[0];
        if (!quiz || !schedule) throw new NotFoundException(apiError('work.quizNotFound'));
        if (now < schedule.opensAt) throw new ConflictException(apiError('work.quizNotOpenYet'));
        if (now >= ownClosing(schedule.closesAt, extension)) throw new ConflictException(apiError('work.quizClosed'));
        const deadlineAt = deadlineOf(now, quiz.timeLimitMinutes, schedule.closesAt, extension);
        // From now on the new attempt is the one that counts (BR .9).
        if (current) {
          await tx.quizAttempt.updateMany({
            where: { quizId, studentId: me.id, supersededAt: null },
            data: { supersededAt: now },
          });
        }
        await tx.quizAttempt.create({
          data: { quizId, scheduleId: schedule.id, studentId: me.id, number, startedAt: now, deadlineAt },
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
    if (result === 'work.quizTimeUp') await gradePending(this.prisma, this.clock.now(), { id });
    if (typeof result === 'string') throw new ConflictException(apiError(result));
    return result;
  }

  /** Hands the attempt in and grades it, both or neither; handing it in again changes nothing. */
  async submit(user: AuthUserContext | undefined, attemptId: string): Promise<StudentQuizDetail> {
    const me = await this.me(user);
    const id = requireText(attemptId, 'id');
    const attempt = await this.prisma.quizAttempt.findFirst({
      where: { id, studentId: me.id },
      select: { quizId: true },
    });
    if (!attempt) throw new NotFoundException(apiError('work.quizNotFound'));
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      // Shared by the whole class; it only waits while the teacher is writing points or the key.
      await shareQuiz(tx, attempt.quizId, me.organizationId);
      await handIn(tx, id, now);
      await gradeAttempt(tx, id, now);
    }, TRANSACTION);
    return this.view(me, attempt.quizId, now);
  }

  /** The graded quiz with its answer key. Call it only when BR .14 allows (`result.answers`). */
  private async review(quizId: string, attemptId: string): Promise<StudentQuizReviewQuestion[]> {
    const [questions, answers] = await Promise.all([
      this.prisma.quizQuestion.findMany({
        where: { quizId },
        orderBy: IN_ORDER,
        select: {
          id: true,
          type: true,
          question: true,
          points: true,
          options: { orderBy: IN_ORDER, select: { id: true, option: true, isCorrect: true } },
        },
      }),
      this.prisma.quizAnswer.findMany({
        where: { attemptId },
        select: { questionId: true, text: true, points: true, comment: true, options: { select: { id: true } } },
      }),
    ]);
    const given = new Map(answers.map((a) => [a.questionId, a]));
    return questions.map((q) => {
      const answer = given.get(q.id);
      const chosen = new Set(answer?.options.map((o) => o.id));
      return {
        id: q.id,
        type: q.type as QuizQuestionKind,
        text: cleanRichText(q.question),
        points: Number(q.points ?? 0),
        earned: Number(answer?.points ?? 0),
        optionIds: q.options.map((o) => o.id).filter((option) => chosen.has(option)),
        answerText: answer?.text ?? null,
        options: q.options.map((o) => ({ id: o.id, text: o.option, isCorrect: o.isCorrect })),
        comment: answer?.comment ?? null,
      };
    });
  }

  /** The written questions alone, graded. Call it only when `isReleased`. */
  private async written(quizId: string, attemptId: string): Promise<StudentQuizWrittenAnswer[]> {
    const [questions, answers] = await Promise.all([
      this.prisma.quizQuestion.findMany({
        where: { quizId },
        orderBy: IN_ORDER,
        select: { id: true, type: true, question: true, points: true },
      }),
      this.prisma.quizAnswer.findMany({
        where: { attemptId },
        select: { questionId: true, text: true, points: true, comment: true },
      }),
    ]);
    const given = new Map(answers.map((a) => [a.questionId, a]));
    // Numbered among all the questions, as the student saw them.
    return questions.flatMap((q, index) => {
      if (q.type !== 'TEXT') return [];
      const answer = given.get(q.id);
      return [
        {
          id: q.id,
          number: index + 1,
          text: cleanRichText(q.question),
          points: Number(q.points ?? 0),
          answerText: answer?.text ?? null,
          earned: Number(answer?.points ?? 0),
          comment: answer?.comment ?? null,
        },
      ];
    });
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

  private mine({ id, organizationId, classGroupId }: Me, now: Date): Prisma.QuizWhereInput {
    const course = enrolledCourses({ id });
    const scheduled = { schedules: { some: { classGroupId: classGroupId ?? '' } }, course };
    // Their own times on another group's schedule, after moving.
    const given = { extensions: { some: { studentId: id, ...openExtension(now) } }, course };
    return { organizationId, OR: [scheduled, given, { attempts: { some: { studentId: id } } }] };
  }

  /**
   * Of `mine`: those started and not handed in, those not started that are open or open soon, and those
   * with more time or another chance whose closing is ahead.
   */
  private soon({ id, organizationId, classGroupId }: Me, now: Date): Prisma.QuizWhereInput {
    const opening = { opensAt: { lte: new Date(now.getTime() + SOON_MS) } };
    const ahead = { ...opening, closesAt: { gt: now } };
    return {
      organizationId,
      OR: [
        {
          schedules: { some: { classGroupId: classGroupId ?? '', ...ahead } },
          course: enrolledCourses({ id }),
          attempts: { none: { studentId: id } },
        },
        { attempts: { some: { studentId: id, submittedAt: null } } },
        {
          extensions: { some: { studentId: id, ...openExtension(now), schedule: opening } },
          course: enrolledCourses({ id }),
        },
      ],
    };
  }

  private timezone(me: Me, now: Date): string {
    return schoolLocalTime(now, me.school.timezone).timezone;
  }

  /** The quiz as the student may see it now: the questions only while they are answering. */
  private async view(me: Me, id: string, now: Date): Promise<StudentQuizDetail> {
    const quiz = await this.prisma.quiz.findFirst({
      where: { id, ...this.mine(me, now) },
      select: { ...header(me.id), details: true, oneAtATime: true },
    });
    if (!quiz) throw new NotFoundException(apiError('work.quizNotFound'));
    const { details, oneAtATime, ...rest } = quiz;
    const item = itemOf(rest, me, now);
    const detail: StudentQuizDetail = {
      now,
      timezone: this.timezone(me, now),
      ...item,
      ...(item.status !== 'UPCOMING' && { details: cleanRichText(details) }),
    };
    if (item.result?.answers === 'SHOWN' && item.attempt) {
      return { ...detail, review: await this.review(id, item.attempt.id) };
    }
    // With the right answers turned off, their written answers still come back graded, and nothing else.
    const [latest] = quiz.attempts;
    if (item.result?.answers === 'NEVER' && hasWrittenQuestion(quiz.questions) && isReleased(quiz, latest, now)) {
      return { ...detail, written: await this.written(id, latest.id) };
    }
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
