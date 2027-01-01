import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import { cleanRichText, hasWrittenQuestion, QuizPublishReason, QuizQuestionKind, QuizStudentProgress } from '@/shared';
import { Prisma } from '@generated/prisma';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ACTIVE_ENROLLMENT, enrolledIn } from '../courses/course-roster';
import { isAdminUser } from '../grades/admin-role';
import { CLOCK, Clock, schoolLocalTime, systemClock } from '../home/home-time';
import { notifyQuizResults, QUIZ_NOTIFICATION, removeQuizNotifications } from '../notifications/quiz-notifications';
import { staffCourseScope } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { QuizAttemptDetail, QuizResults, QuizResultsStudent } from './entities/quiz-results.entity';
import { handInExpired } from './quiz-attempts.sql';
import { isClosedForEveryone, nextNumber, openExtension, ownClosing } from './quiz-extensions';
import { gradeAttempt, settle } from './quiz-grading';
import { resultsArePublished, scheduleState, studentSeesScore } from './quiz-state';
import { answerVersion, wasAnswered } from './quiz-version';

export const IN_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

const QUIZ = {
  id: true,
  title: true,
  organizationId: true,
  courseId: true,
  course: { select: { name: true, school: { select: { timezone: true } } } },
  timeLimitMinutes: true,
  showAnswers: true,
  extensions: { select: { closesAt: true, createdAt: true } },
  questions: { orderBy: IN_ORDER, select: { id: true, type: true, question: true, points: true } },
  schedules: {
    select: {
      id: true,
      classGroupId: true,
      opensAt: true,
      closesAt: true,
      resultsPublishedAt: true,
      resultsPublishedBy: { select: { firstName: true, lastName: true } },
      classGroup: { select: { name: true } },
    },
  },
} satisfies Prisma.QuizSelect;

export type StaffQuiz = Prisma.QuizGetPayload<{ select: typeof QUIZ }>;
export type StaffSchedule = StaffQuiz['schedules'][number];

export const PERSON = { id: true, firstName: true, fatherName: true, motherName: true } satisfies Prisma.StudentSelect;

/** As the gradebook and Participantes list them. */
const BY_NAME = [
  { firstName: 'asc' as const },
  { fatherName: 'asc' as const },
  { motherName: 'asc' as const },
  { id: 'asc' as const },
];

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
export const numberOrNull = (value: unknown) => (value === null ? null : Number(value));
const totalPointsOf = (quiz: StaffQuiz) => sum(quiz.questions.map((q) => Number(q.points ?? 0)));
export const byName = (a: StaffSchedule, b: StaffSchedule) =>
  a.classGroup.name.localeCompare(b.classGroup.name, 'es', { numeric: true }) ||
  a.classGroupId.localeCompare(b.classGroupId);

/** The filter that finds this quiz only if it is the caller's to work on. */
export async function scopedQuiz(prisma: PrismaService, user: AuthUserContext | undefined, id: string) {
  const scope = await staffCourseScope(prisma, user);
  return { id: requireText(id, 'id'), organizationId: scope.organizationId, course: scope };
}

export async function loadQuiz(db: Prisma.TransactionClient, where: Prisma.QuizWhereInput): Promise<StaffQuiz> {
  const quiz = await db.quiz.findFirst({ where, select: QUIZ });
  if (!quiz) throw new NotFoundException(apiError('work.quizNotFound'));
  return quiz;
}

export function scheduleOf(quiz: StaffQuiz, classGroupId: string): StaffSchedule {
  const group = requireText(classGroupId, 'classGroupId');
  const schedule = quiz.schedules.find((s) => s.classGroupId === group);
  if (!schedule) throw new NotFoundException(apiError('work.quizScheduleNotFound'));
  return schedule;
}

/**
 * The group's students enrolled in the course; whoever started the quiz with the group's schedule and has
 * since moved; and who, not having started, has their own times on it (FR .22). A student of either of the
 * last two is in no other group's. Their attempts come latest first: that one counts.
 */
export function studentsOf(
  db: Prisma.TransactionClient,
  quiz: StaffQuiz,
  { id: scheduleId, classGroupId }: StaffSchedule,
  now: Date,
  studentId?: string,
) {
  const quizId = quiz.id;
  const notStarted = { ...enrolledIn(quiz.courseId), quizAttempts: { none: { quizId } } };
  const open = openExtension(now);
  return db.student.findMany({
    where: {
      ...(studentId !== undefined && { id: studentId }),
      organizationId: quiz.organizationId,
      OR: [
        { quizAttempts: { some: { scheduleId } } },
        { ...notStarted, quizExtensions: { some: { quizId, scheduleId, ...open } } },
        { ...notStarted, classGroupId, quizExtensions: { none: { quizId, scheduleId: { not: scheduleId }, ...open } } },
      ],
    },
    orderBy: BY_NAME,
    select: {
      ...PERSON,
      courseEnrollments: { where: { ...ACTIVE_ENROLLMENT, courseId: quiz.courseId }, select: { courseId: true } },
      // Only the group's: one left on another schedule says nothing here.
      quizExtensions: {
        where: { quizId, scheduleId },
        select: {
          id: true,
          number: true,
          closesAt: true,
          extraMinutes: true,
          reason: true,
          updatedAt: true,
          author: { select: { firstName: true, lastName: true } },
        },
      },
      quizAttempts: {
        where: { scheduleId },
        orderBy: { number: 'desc' },
        select: {
          id: true,
          number: true,
          startedAt: true,
          deadlineAt: true,
          submittedAt: true,
          autoSubmitted: true,
          score: true,
          gradedAt: true,
          answers: { select: { questionId: true, points: true } },
        },
      },
    },
  });
}

/** A person's name as the staff read who did something. */
export const fullName = (user: { firstName: string; lastName: string } | null | undefined) =>
  user ? `${user.firstName} ${user.lastName}`.trim() : null;

/**
 * The staff's side of a quiz's results (ACA-004 FR .15, .17): what each group did, one attempt, and
 * publishing. The same reach as the other quiz routes: anything else is a quiz that doesn't exist.
 */
@Injectable()
export class QuizResultsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** The results of one scheduled group, the first by name unless said. */
  async results(user: AuthUserContext | undefined, id: string, classGroupId?: string): Promise<QuizResults> {
    const quiz = await loadQuiz(this.prisma, await scopedQuiz(this.prisma, user, id));
    const schedules = [...quiz.schedules].sort(byName);
    const schedule = classGroupId ? scheduleOf(quiz, classGroupId) : schedules[0];
    const now = this.clock.now();
    const written = hasWrittenQuestion(quiz.questions);

    let students: Awaited<ReturnType<typeof studentsOf>> = [];
    if (schedule) {
      await settle(this.prisma, now, { scheduleId: schedule.id });
      students = await studentsOf(this.prisma, quiz, schedule, now);
    }

    const rows: QuizResultsStudent[] = students.map((student) => {
      const { id: studentId, quizAttempts, quizExtensions, courseEnrollments, ...person } = student;
      const [attempt, ...earlier] = quizAttempts;
      const next = nextNumber(attempt);
      // The one of the attempt to come, or else of the latest one.
      const extension =
        quizExtensions.find((x) => x.number === next) ?? quizExtensions.find((x) => x.number === attempt?.number);
      const closesAt = ownClosing((schedule as StaffSchedule).closesAt, extension);
      let status: QuizStudentProgress;
      if (attempt) status = attempt.submittedAt ? 'HANDED_IN' : 'IN_PROGRESS';
      else status = now < closesAt ? 'NOT_STARTED' : 'MISSED';
      const { firstName, fatherName, motherName } = person;
      return {
        studentId,
        firstName,
        fatherName,
        motherName,
        enrolled: courseEnrollments.length > 0,
        status,
        attemptNumber: attempt?.number ?? 0,
        nextNumber: next,
        closesAt,
        extension: extension
          ? {
              id: extension.id,
              number: extension.number,
              closesAt: extension.closesAt,
              extraMinutes: extension.extraMinutes,
              reason: extension.reason,
              author: fullName(extension.author),
              updatedAt: extension.updatedAt,
              used: extension.number <= (attempt?.number ?? 0),
            }
          : null,
        earlier: earlier.map((a) => ({
          attemptId: a.id,
          number: a.number,
          submittedAt: a.submittedAt as Date,
          score: numberOrNull(a.score),
        })),
        attemptId: attempt?.id ?? null,
        startedAt: attempt?.startedAt ?? null,
        submittedAt: attempt?.submittedAt ?? null,
        autoSubmitted: attempt?.autoSubmitted ?? false,
        answeredCount: attempt?.answers.length ?? 0,
        score: attempt ? numberOrNull(attempt.score) : null,
        leftToGrade: attempt?.gradedAt ? attempt.answers.filter((a) => a.points === null).length : 0,
      };
    });
    const handedIn = students.flatMap(({ quizAttempts: [a] }) => (a?.submittedAt ? [a] : []));
    const count = (status: QuizStudentProgress) => rows.filter((row) => row.status === status).length;
    const totals = {
      students: rows.length,
      handedIn: handedIn.length,
      inProgress: count('IN_PROGRESS'),
      notStarted: count('NOT_STARTED') + count('MISSED'),
      leftToGrade: sum(rows.map((row) => row.leftToGrade)),
    };
    const scores = handedIn.flatMap((a) => (a.score === null ? [] : [Number(a.score)]));

    const graded = handedIn.filter((a) => a.gradedAt);
    const questions = quiz.questions.map((q, index) => {
      const points = Number(q.points ?? 0);
      const given = graded.flatMap((a) => a.answers.filter((answer) => answer.questionId === q.id));
      // With one answer waiting, the blank ones alone would read as everyone's result.
      const waiting = given.some((answer) => answer.points === null);
      return {
        id: q.id,
        number: index + 1,
        type: q.type as QuizQuestionKind,
        text: cleanRichText(q.question),
        points,
        correctShare:
          !waiting && graded.length && points
            ? sum(given.map((a) => Number(a.points ?? 0))) / (points * graded.length)
            : null,
        answered: handedIn.filter((a) => a.answers.some((answer) => answer.questionId === q.id)).length,
      };
    });

    const published = !!schedule && resultsArePublished(schedule, written, now);
    // A student with more time than the group doesn't hold its publishing back.
    const answering = students.filter(
      ({ quizAttempts: [a] }) => a && !a.submittedAt && a.deadlineAt <= (schedule as StaffSchedule).closesAt,
    );
    const lastClosing = Math.max(...quiz.schedules.map((s) => s.closesAt.getTime()));
    // Since when they could be read: with written questions, not before the first publication either.
    const publications = quiz.schedules.flatMap((s) => s.resultsPublishedAt?.getTime() ?? []);
    const readableSince = written ? Math.max(lastClosing, Math.min(...publications)) : lastClosing;
    const reasons: QuizPublishReason[] = [];
    if (schedule && !written) reasons.push('NO_WRITTEN');
    else if (schedule && !published) {
      if (now < schedule.closesAt) reasons.push('NOT_CLOSED');
      if (answering.length) reasons.push('IN_PROGRESS');
      if (totals.leftToGrade || graded.length < handedIn.length) reasons.push('LEFT_TO_GRADE');
    }
    const by = written ? schedule?.resultsPublishedBy : null;

    return {
      groups: schedules.map((s) => ({
        id: s.classGroupId,
        name: s.classGroup.name,
        opensAt: s.opensAt,
        closesAt: s.closesAt,
        state: scheduleState(s, written, now),
        published: resultsArePublished(s, written, now),
      })),
      classGroupId: schedule?.classGroupId ?? null,
      hasWritten: written,
      timeLimitMinutes: quiz.timeLimitMinutes,
      timezone: schoolLocalTime(now, quiz.course.school.timezone).timezone,
      // BR .14: whoever could read them may have passed them on.
      rightAnswersOut:
        quiz.showAnswers &&
        // A chance given once they could be read hides them again, but doesn't take back what was read.
        isClosedForEveryone(
          quiz.schedules,
          quiz.extensions.filter((x) => x.createdAt.getTime() <= readableSince),
          now,
        ) &&
        quiz.schedules.some((s) => resultsArePublished(s, written, now)),
      totalPoints: totalPointsOf(quiz),
      totals,
      average: scores.length ? Math.round((sum(scores) / scores.length) * 10) / 10 : null,
      students: rows,
      questions,
      publish: {
        published,
        publishedAt: written ? (schedule?.resultsPublishedAt ?? null) : null,
        publishedBy: fullName(by),
        canPublish: !!schedule && !published && !reasons.length,
        reasons,
        answering: answering.length,
      },
    };
  }

  /** One handed-in attempt with its answers. A teacher doesn't watch them being typed. */
  async attempt(user: AuthUserContext | undefined, id: string, attemptId: string): Promise<QuizAttemptDetail> {
    const quiz = await loadQuiz(this.prisma, await scopedQuiz(this.prisma, user, id));
    const where = { id: requireText(attemptId, 'attemptId'), quizId: quiz.id };
    const found = await this.prisma.quizAttempt.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException(apiError('work.quizNotFound'));
    await settle(this.prisma, this.clock.now(), { id: found.id });
    const attempt = await this.prisma.quizAttempt.findFirst({
      where,
      select: {
        id: true,
        number: true,
        supersededAt: true,
        startedAt: true,
        submittedAt: true,
        autoSubmitted: true,
        score: true,
        gradedAt: true,
        student: { select: PERSON },
        schedule: { select: { classGroupId: true, resultsPublishedAt: true, classGroup: { select: { name: true } } } },
        answers: {
          select: {
            id: true,
            questionId: true,
            text: true,
            points: true,
            comment: true,
            gradedAt: true,
            gradedBy: { select: { firstName: true, lastName: true } },
            options: { select: { id: true } },
            revisions: {
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: {
                previous: true,
                points: true,
                reason: true,
                createdAt: true,
                author: { select: { firstName: true, lastName: true } },
              },
            },
          },
        },
      },
    });
    if (!attempt) throw new NotFoundException(apiError('work.quizNotFound'));
    const { submittedAt, schedule } = attempt;
    if (!submittedAt) throw new ConflictException(apiError('work.quizAttemptInProgress'));

    const questions = await this.prisma.quizQuestion.findMany({
      where: { quizId: quiz.id },
      orderBy: IN_ORDER,
      select: {
        id: true,
        type: true,
        question: true,
        points: true,
        options: { orderBy: IN_ORDER, select: { id: true, option: true, isCorrect: true } },
      },
    });
    const given = new Map(attempt.answers.map((a) => [a.questionId, a]));
    const superseded = !!attempt.supersededAt;
    return {
      id: attempt.id,
      number: attempt.number,
      superseded,
      student: attempt.student,
      classGroup: { id: schedule.classGroupId, name: schedule.classGroup.name },
      startedAt: attempt.startedAt,
      submittedAt,
      autoSubmitted: attempt.autoSubmitted,
      score: numberOrNull(attempt.score),
      totalPoints: totalPointsOf(quiz),
      leftToGrade: !superseded && attempt.gradedAt ? attempt.answers.filter((a) => a.points === null).length : 0,
      reasonRequired: !superseded && studentSeesScore(hasWrittenQuestion(quiz.questions), attempt, schedule),
      questions: questions.map((q, index) => {
        const answer = given.get(q.id);
        const gradable = !superseded && answer && wasAnswered(q.type, answer) ? answer : null;
        const chosen = new Set(answer?.options.map((o) => o.id));
        return {
          id: q.id,
          number: index + 1,
          type: q.type as QuizQuestionKind,
          text: cleanRichText(q.question),
          points: Number(q.points ?? 0),
          earned: answer ? numberOrNull(answer.points) : 0,
          answered: !!answer,
          optionIds: q.options.map((o) => o.id).filter((option) => chosen.has(option)),
          answerText: answer?.text ?? null,
          options: q.options,
          answerId: gradable?.id ?? null,
          version: gradable ? answerVersion(numberOrNull(gradable.points), gradable.comment) : null,
          comment: answer?.comment ?? null,
          gradedByHand: !!answer?.gradedAt,
          gradedAt: answer?.gradedAt ?? null,
          gradedBy: fullName(answer?.gradedBy),
          history: (answer?.revisions ?? []).map((revision) => ({
            previous: numberOrNull(revision.previous),
            points: Number(revision.points),
            reason: revision.reason,
            author: fullName(revision.author),
            createdAt: revision.createdAt,
          })),
        };
      }),
    };
  }

  /**
   * BR .13: the group of a quiz with written answers, once closed and with nothing left to grade.
   * Publishing again changes nothing.
   */
  async publish(user: AuthUserContext | undefined, id: string, classGroupId: string): Promise<QuizResults> {
    await this.holding(user, id, async (tx, quiz) => {
      const schedule = scheduleOf(quiz, classGroupId);
      if (!hasWrittenQuestion(quiz.questions)) throw new ConflictException(apiError('work.quizNothingToPublish'));
      if (schedule.resultsPublishedAt) return;
      const now = this.clock.now();
      if (now < schedule.closesAt) throw new ConflictException(apiError('work.quizResultsNotClosed'));
      const scheduleId = schedule.id;
      await handInExpired(tx, now, { scheduleId });
      // Answers on their way in the seconds of grace after the closing. Who has more time than the group
      // isn't waited for (FR .22): their deadline is past it.
      const coming = { scheduleId, submittedAt: null, deadlineAt: { lte: schedule.closesAt } };
      if (await tx.quizAttempt.count({ where: coming })) {
        throw new ConflictException(apiError('work.quizResultsNotClosed'));
      }
      const current = { scheduleId, submittedAt: { not: null }, supersededAt: null };
      const ungraded = await tx.quizAttempt.findMany({ where: { ...current, gradedAt: null }, select: { id: true } });
      for (const attempt of ungraded) await gradeAttempt(tx, attempt.id, now);
      if (await tx.quizAnswer.count({ where: { attempt: current, points: null } })) {
        throw new ConflictException(apiError('work.quizLeftToGrade'));
      }
      await tx.quizSchedule.update({
        where: { id: scheduleId },
        data: { resultsPublishedAt: now, resultsPublishedById: user?.userId },
      });
      await notifyQuizResults(tx, quiz, scheduleId);
    });
    return this.results(user, id, classGroupId);
  }

  /** Taking published results back is an administrator's (BR .13, as ASM-001 BR .9). */
  async unpublish(user: AuthUserContext | undefined, id: string, classGroupId: string): Promise<QuizResults> {
    await this.holding(user, id, async (tx, quiz) => {
      if (!isAdminUser(user)) throw new ForbiddenException(apiError('work.quizUnpublishAdmin'));
      const schedule = scheduleOf(quiz, classGroupId);
      if (!schedule.resultsPublishedAt) return;
      await tx.quizSchedule.update({
        where: { id: schedule.id },
        data: { resultsPublishedAt: null, resultsPublishedById: null },
      });
      await removeQuizNotifications(tx, QUIZ_NOTIFICATION.RESULTS, [schedule.id]);
    });
    return this.results(user, id, classGroupId);
  }

  /** A transaction that holds the quiz's row, so publishing never crosses a change of its schedules. */
  async holding(
    user: AuthUserContext | undefined,
    id: string,
    work: (tx: Prisma.TransactionClient, quiz: StaffQuiz) => Promise<void>,
  ): Promise<void> {
    const where = await scopedQuiz(this.prisma, user, id);
    await this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.quiz.updateMany({ where, data: { updatedAt: new Date() } });
        if (!count) throw new NotFoundException(apiError('work.quizNotFound'));
        await work(tx, await loadQuiz(tx, where));
      },
      { timeout: 30_000 },
    );
  }
}
