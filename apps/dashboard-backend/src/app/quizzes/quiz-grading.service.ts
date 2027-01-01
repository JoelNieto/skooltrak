import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import { cleanRichText, hasWrittenQuestion, isQuizAnswerPoints, QUIZ_LIMITS } from '@/shared';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CLOCK, Clock, systemClock } from '../home/home-time';
import { staffCourseScope } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { GradeQuizAnswerInput, QuizKeyInput } from './dto/quiz-grading.input';
import { QuizGradedAnswer, QuizKeyEffect, QuizToGrade } from './entities/quiz-grading.entity';
import { lockQuiz } from './quiz-attempts.sql';
import { notifyQuizResult } from '../notifications/quiz-notifications';
import { gradeAttempt, keyEffect, regradeQuestion, rescore, settle } from './quiz-grading';
import {
  byName,
  fullName,
  IN_ORDER,
  loadQuiz,
  numberOrNull,
  scheduleOf,
  scopedQuiz,
  StaffQuiz,
  StaffSchedule,
  studentsOf,
} from './quiz-results.service';
import { studentSeesScore } from './quiz-state';
import { answerVersion, wasAnswered } from './quiz-version';

const TRANSACTION = { maxWait: 10_000, timeout: 30_000 };

const notFound = () => new NotFoundException(apiError('work.quizNotFound'));

/** The reason as it is kept (BR .12): needed once a student sees the score, and never too short or long. */
function reasonFor(reason: string | null | undefined, required: boolean): string | null {
  const text = reason?.trim() ?? '';
  const { minReasonLength: min, maxReasonLength: max } = QUIZ_LIMITS;
  if (text ? text.length < min || text.length > max : required) {
    throw new BadRequestException({
      ...apiError('work.quizReasonRequired', { min, max }),
      code: 'QUIZ_REASON_REQUIRED',
    });
  }
  return text || null;
}

/** Of a group, the graded attempts that count: not those a later one replaced. */
const counted = (scheduleId: string) => ({ scheduleId, gradedAt: { not: null }, supersededAt: null });

/** Their written answers that wait. */
const waiting = (scheduleId: string): Prisma.QuizAnswerWhereInput => ({
  points: null,
  question: { type: 'TEXT' },
  attempt: counted(scheduleId),
});

/**
 * The staff's grading (ACA-004 FR .14, .16, BR .12): the written answers, the points of any answer and the
 * answer key. Every write holds the quiz's row first, so it goes one at a time with the other writes of
 * the quiz, publishing included, and no attempt is graded in the middle of it.
 */
@Injectable()
export class QuizGradingService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** The written answers of one group, the first by name unless said, to one written question. */
  async toGrade(
    user: AuthUserContext | undefined,
    id: string,
    classGroupId?: string,
    questionId?: string,
  ): Promise<QuizToGrade> {
    const quiz = await loadQuiz(this.prisma, await scopedQuiz(this.prisma, user, id));
    const schedules = [...quiz.schedules].sort(byName);
    const schedule = classGroupId ? scheduleOf(quiz, classGroupId) : schedules[0];
    const written = quiz.questions.flatMap((q, index) => (q.type === 'TEXT' ? [{ ...q, number: index + 1 }] : []));
    if (questionId && !written.some((q) => q.id === questionId)) throw notFound();

    let students: Awaited<ReturnType<typeof studentsOf>> = [];
    let answers: Awaited<ReturnType<QuizGradingService['writtenAnswers']>> = [];
    if (schedule) {
      const now = this.clock.now();
      await settle(this.prisma, now, { scheduleId: schedule.id });
      [students, answers] = await Promise.all([
        studentsOf(this.prisma, quiz, schedule, now),
        this.writtenAnswers(schedule.id),
      ]);
    }
    const given = answers.filter((a) => a.text?.trim());
    const questions = written.map((q) => {
      const own = given.filter((a) => a.questionId === q.id);
      return {
        id: q.id,
        number: q.number,
        text: cleanRichText(q.question),
        points: Number(q.points ?? 0),
        answers: own.length,
        leftToGrade: own.filter((a) => a.points === null).length,
      };
    });
    const chosen = questionId ?? (questions.find((q) => q.leftToGrade) ?? questions[0])?.id ?? null;
    const byAttempt = new Map(given.filter((a) => a.questionId === chosen).map((a) => [a.attemptId, a]));
    return {
      groups: schedules.map((s) => ({ id: s.classGroupId, name: s.classGroup.name })),
      classGroupId: schedule?.classGroupId ?? null,
      leftToGrade: questions.reduce((total, q) => total + q.leftToGrade, 0),
      questions,
      questionId: chosen,
      answers: students.flatMap(({ id: studentId, firstName, fatherName, motherName, quizAttempts: [attempt] }) => {
        const answer = attempt && byAttempt.get(attempt.id);
        if (!answer) return [];
        const points = numberOrNull(answer.points);
        return [
          {
            id: answer.id,
            attemptId: answer.attemptId,
            student: { id: studentId, firstName, fatherName, motherName },
            text: answer.text as string,
            points,
            comment: answer.comment,
            gradedAt: answer.gradedAt,
            gradedBy: fullName(answer.gradedBy),
            version: answerVersion(points, answer.comment),
            reasonRequired: studentSeesScore(
              hasWrittenQuestion(quiz.questions),
              attempt,
              schedule as StaffSchedule,
            ),
          },
        ];
      }),
    };
  }

  /** Grades an answer of a handed-in attempt, or changes its grade, and works the score out again. */
  async grade(user: AuthUserContext | undefined, id: string, input: GradeQuizAnswerInput): Promise<QuizGradedAnswer> {
    const answerId = requireText(id, 'id');
    const scope = await staffCourseScope(this.prisma, user);
    const reach: Prisma.QuizWhereInput = { organizationId: scope.organizationId, course: scope };
    const found = await this.prisma.quizAnswer.findFirst({
      where: { id: answerId, attempt: { quiz: reach } },
      select: { attempt: { select: { quizId: true, scheduleId: true } } },
    });
    if (!found) throw notFound();
    const { quizId, scheduleId } = found.attempt;
    await settle(this.prisma, this.clock.now(), { scheduleId });

    return this.locked({ ...reach, id: quizId }, async (tx, quiz) => {
      const read = () =>
        tx.quizAnswer.findFirst({
          where: { id: answerId },
          select: {
            points: true,
            comment: true,
            gradedAt: true,
            gradedBy: { select: { firstName: true, lastName: true } },
            questionId: true,
            attemptId: true,
            text: true,
            options: { select: { id: true } },
            attempt: { select: { submittedAt: true, gradedAt: true, score: true, supersededAt: true } },
          },
        });
      let answer = await read();
      if (!answer) throw notFound();
      const now = this.clock.now();
      const { attemptId, questionId } = answer;
      if (!answer.attempt.submittedAt) throw new ConflictException(apiError('work.quizAttemptInProgress'));
      if (answer.attempt.supersededAt) throw new ConflictException(apiError('work.quizAttemptSuperseded'));
      // Handed in a moment ago: its closed questions first, or grading it later would undo this.
      if (!answer.attempt.gradedAt) {
        await gradeAttempt(tx, attemptId, now);
        answer = (await read()) as NonNullable<typeof answer>;
      }

      const question = quiz.questions.find((q) => q.id === questionId);
      // Nothing was answered: it stays at 0, and there is nothing to grade (BR .10).
      if (!wasAnswered(question?.type, answer)) {
        throw new ConflictException(apiError('work.quizAnswerUnanswered'));
      }
      const max = Number(question?.points ?? 0);
      const { points } = input;
      if (!isQuizAnswerPoints(points, max)) {
        throw new BadRequestException(apiError('work.quizAnswerPoints', { max }));
      }
      const previous = numberOrNull(answer.points);
      if (input.version !== answerVersion(previous, answer.comment)) {
        throw new ConflictException({ ...apiError('work.quizAnswerChanged'), code: 'QUIZ_ANSWER_CHANGED' });
      }
      const comment = input.comment === undefined ? answer.comment : input.comment.trim() || null;
      const moved = points !== previous;
      let { gradedAt, gradedBy } = answer;
      let score = numberOrNull(answer.attempt.score);

      if (moved || comment !== answer.comment) {
        const schedule = quiz.schedules.find((s) => s.id === scheduleId) as StaffQuiz['schedules'][number];
        const seen = studentSeesScore(hasWrittenQuestion(quiz.questions), answer.attempt, schedule);
        const reason = moved ? reasonFor(input.reason, seen) : null;
        const saved = await tx.quizAnswer.update({
          where: { id: answerId },
          data: { comment, ...(moved && { points, gradedAt: now, gradedById: user?.userId }) },
          select: { gradedAt: true, gradedBy: { select: { firstName: true, lastName: true } } },
        });
        ({ gradedAt, gradedBy } = saved);
        if (moved) {
          await tx.quizScoreRevision.create({
            data: { answerId, previous, points, reason, authorId: user?.userId, createdAt: now },
          });
          await rescore(tx, { attemptId }, now);
          const attempt = await tx.quizAttempt.findFirst({ where: { id: attemptId }, select: { score: true } });
          score = numberOrNull(attempt?.score ?? null);
          // The first score of a late attempt in a published group.
          if (answer.attempt.score === null && score !== null) await notifyQuizResult(tx, attemptId);
        }
      }

      const [ofQuestion, ofGroup] = await Promise.all([
        tx.quizAnswer.count({ where: { ...waiting(scheduleId), questionId } }),
        tx.quizAnswer.count({ where: waiting(scheduleId) }),
      ]);
      return {
        id: answerId,
        attemptId,
        points,
        comment,
        gradedAt,
        gradedBy: fullName(gradedBy),
        version: answerVersion(points, comment),
        score,
        leftToGrade: { question: ofQuestion, group: ofGroup },
      };
    });
  }

  /** What correcting the key would change. It writes nothing of the key or the points. */
  async previewKey(
    user: AuthUserContext | undefined,
    id: string,
    questionId: string,
    { correctOptionIds }: QuizKeyInput,
  ): Promise<QuizKeyEffect> {
    const where = await scopedQuiz(this.prisma, user, id);
    const quiz = await loadQuiz(this.prisma, where);
    await this.keyOf(this.prisma, quiz, questionId, correctOptionIds);
    await settle(this.prisma, this.clock.now(), { quizId: quiz.id });
    return this.effect(this.prisma, quiz, questionId, correctOptionIds);
  }

  /**
   * Changes which options are correct and grades the question again for every handed-in attempt of every
   * group, except where points were set by hand (BR .12). The same key writes nothing.
   */
  async correctKey(
    user: AuthUserContext | undefined,
    id: string,
    questionId: string,
    { correctOptionIds, reason }: QuizKeyInput,
  ): Promise<QuizKeyEffect> {
    const where = await scopedQuiz(this.prisma, user, id);
    const before = await loadQuiz(this.prisma, where);
    await this.keyOf(this.prisma, before, questionId, correctOptionIds);
    await settle(this.prisma, this.clock.now(), { quizId: before.id });

    return this.locked(where, async (tx, quiz) => {
      const options = await this.keyOf(tx, quiz, questionId, correctOptionIds);
      const effect = await this.effect(tx, quiz, questionId, correctOptionIds);
      const chosen = new Set(correctOptionIds);
      if (options.every((o) => o.isCorrect === chosen.has(o.id))) return effect;

      const kept = reasonFor(reason, effect.reasonRequired);
      const now = this.clock.now();
      await tx.quizQuestionOption.updateMany({
        where: { questionId, id: { in: correctOptionIds } },
        data: { isCorrect: true },
      });
      await tx.quizQuestionOption.updateMany({
        where: { questionId, id: { notIn: correctOptionIds } },
        data: { isCorrect: false },
      });
      await regradeQuestion(tx, questionId, { reason: kept, authorId: user?.userId as string, now });
      await rescore(tx, { questionId }, now);
      await tx.quiz.updateMany({ where: { id: quiz.id }, data: { updatedAt: now } });
      return effect;
    });
  }

  private writtenAnswers(scheduleId: string) {
    return this.prisma.quizAnswer.findMany({
      where: { question: { type: 'TEXT' }, attempt: counted(scheduleId) },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        text: true,
        points: true,
        comment: true,
        gradedAt: true,
        gradedBy: { select: { firstName: true, lastName: true } },
      },
    });
  }

  /** The options of a closed question of the quiz, if `correct` can be its key (as when writing it, BR .2). */
  private async keyOf(db: Prisma.TransactionClient, quiz: StaffQuiz, questionId: string, correct: string[]) {
    const question = await db.quizQuestion.findFirst({
      where: { id: requireText(questionId, 'questionId'), quizId: quiz.id },
      select: { type: true, options: { orderBy: IN_ORDER, select: { id: true, isCorrect: true } } },
    });
    if (!question) throw notFound();
    if (question.type === 'TEXT') throw new BadRequestException(apiError('work.quizKeyWritten'));
    const own = new Set(question.options.map((o) => o.id));
    if (new Set(correct).size < correct.length || !correct.every((option) => own.has(option))) {
      throw new BadRequestException(apiError('work.quizAnswerOption'));
    }
    if (!correct.length) throw new BadRequestException(apiError('work.quizKeyNoCorrect'));
    if (question.type !== 'MULTIPLE_CHOICE' && correct.length > 1) {
      throw new BadRequestException(apiError('work.quizKeyOneCorrect'));
    }
    return question.options;
  }

  private async effect(
    db: Prisma.TransactionClient,
    quiz: StaffQuiz,
    questionId: string,
    correct: string[],
  ): Promise<QuizKeyEffect> {
    const { up, down, keptByHand, seen } = await keyEffect(db, questionId, correct, hasWrittenQuestion(quiz.questions));
    return { changed: up + down, up, down, keptByHand, reasonRequired: seen > 0 };
  }

  /** A transaction that holds the quiz's row, found only within the caller's reach. */
  private async locked<T>(
    where: Prisma.QuizWhereInput & { id?: unknown; organizationId?: unknown },
    work: (tx: Prisma.TransactionClient, quiz: StaffQuiz) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const [held] = await lockQuiz(tx, where.id as string, where.organizationId as string);
      if (!held) throw notFound();
      return work(tx, await loadQuiz(tx, where));
    }, TRANSACTION);
  }
}
