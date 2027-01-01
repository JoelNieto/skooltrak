import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { enrolledIn } from '../courses/course-roster';
import { CLOCK, Clock, localInstant, systemClock } from '../home/home-time';
import { notifyQuizExtension, removeExtensionNotifications } from '../notifications/quiz-notifications';
import { PrismaService } from '../prisma.service';
import { QuizExtensionInput } from './dto/quiz.input';
import { QuizResults } from './entities/quiz-results.entity';
import { handInExpired, lockAttemptsOf } from './quiz-attempts.sql';
import { deadlineOf, isExtended, nextNumber, ownClosing, ownLimit } from './quiz-extensions';
import { gradePending } from './quiz-grading';
import { QuizResultsService, scheduleOf, studentsOf } from './quiz-results.service';
import { onSchoolClock } from './quizzes.service';

/**
 * More time or another chance for one student (ACA-004 FR .22, BR .9). The same reach as the other quiz
 * routes. Every write holds the quiz's row, so no start or hand-in crosses it.
 */
@Injectable()
export class QuizExtensionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly results: QuizResultsService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** Gives it, or changes the one of that attempt; the last reason, author and time are the ones kept. */
  async give(user: AuthUserContext | undefined, id: string, input: QuizExtensionInput): Promise<QuizResults> {
    const studentId = requireText(input.studentId, 'studentId');
    let quizId = '';
    await this.results.holding(user, id, async (tx, quiz) => {
      quizId = quiz.id;
      const schedule = scheduleOf(quiz, input.classGroupId);
      const now = this.clock.now();
      const [student] = await studentsOf(tx, quiz, schedule, now, studentId);
      if (!student) throw new NotFoundException(apiError('work.quizExtensionStudent'));
      // What ran out of time is handed in first, so nothing is brought back. Then the attempts are held:
      // a save doesn't take the quiz's row.
      await handInExpired(tx, now, { studentId });
      await lockAttemptsOf(tx, quiz.id, studentId);
      const latest = await tx.quizAttempt.findFirst({
        where: { quizId: quiz.id, studentId },
        orderBy: { number: 'desc' },
        select: { id: true, number: true, startedAt: true, deadlineAt: true, submittedAt: true },
      });
      const number = nextNumber(latest);
      if (input.number !== number) {
        throw new ConflictException({ ...apiError('work.quizExtensionChanged'), code: 'QUIZ_EXTENSION_CHANGED' });
      }

      const answering = latest && !latest.submittedAt;
      // Who isn't answering would have no way in.
      if (!answering && !(await tx.student.count({ where: { id: studentId, ...enrolledIn(quiz.courseId) } }))) {
        throw new ConflictException(apiError('work.quizExtensionNotEnrolled'));
      }

      const key = { quizId_studentId_number: { quizId: quiz.id, studentId, number } };
      const current = await tx.quizExtension.findUnique({
        where: key,
        select: { scheduleId: true, closesAt: true, extraMinutes: true },
      });
      const { timezone } = quiz.course.school;
      let closesAt: Date | null = null;
      if (input.closesAt !== null) {
        // The stored instant stays when its time on the school's clock is sent back.
        closesAt =
          current?.closesAt && onSchoolClock(current.closesAt, timezone) === input.closesAt
            ? current.closesAt
            : localInstant(input.closesAt, timezone);
        if (!closesAt) throw new BadRequestException(apiError('work.quizBadTime'));
        if (closesAt <= now) throw new BadRequestException(apiError('work.quizClosesPast'));
        if (closesAt < schedule.closesAt) {
          throw new BadRequestException(apiError('work.quizExtensionBeforeGroup'));
        }
      } else if (schedule.closesAt <= now) {
        throw new BadRequestException(apiError('work.quizExtensionNeedsClosing'));
      }
      const { extraMinutes, reason } = input;
      const limit = quiz.timeLimitMinutes;
      if (extraMinutes && limit === null) throw new BadRequestException(apiError('work.quizExtensionNoLimit'));
      const times = { closesAt, extraMinutes };
      // A new attempt is something in itself; more time has to give some.
      if (number === 1 && !isExtended(limit, schedule.closesAt, times)) {
        throw new BadRequestException(apiError('work.quizExtensionEmpty'));
      }
      if (answering) {
        const deadlineAt = deadlineOf(latest.startedAt, limit, schedule.closesAt, times);
        if (deadlineAt < latest.deadlineAt) throw new ConflictException(apiError('work.quizExtensionShorter'));
        await tx.quizAttempt.update({ where: { id: latest.id }, data: { deadlineAt } });
      }
      const data = { scheduleId: schedule.id, ...times, reason, authorId: user?.userId };
      await tx.quizExtension.upsert({
        where: key,
        create: { quizId: quiz.id, studentId, number, ...data, createdAt: now },
        update: data,
        select: { id: true },
      });

      // Only the reason changed: what the student was told still holds.
      const same =
        current?.scheduleId === schedule.id &&
        current.extraMinutes === extraMinutes &&
        current.closesAt?.getTime() === closesAt?.getTime();
      const recipient = await tx.student.findFirst({ where: { id: studentId }, select: { userId: true } });
      if (same || !recipient?.userId) return;
      await notifyQuizExtension(tx, quiz, {
        type: number > 1 && !answering ? 'QUIZ_NEW_CHANCE' : 'QUIZ_MORE_TIME',
        scheduleId: schedule.id,
        scheduleIds: quiz.schedules.map((s) => s.id),
        recipientId: recipient.userId,
        closesAt: ownClosing(schedule.closesAt, times),
        minutes: ownLimit(limit, times),
        timeZone: timezone,
      });
    });
    await gradePending(this.prisma, this.clock.now(), { quizId, studentId });
    return this.results.results(user, id, input.classGroupId);
  }

  /** Takes back one whose attempt wasn't started, with what the student was told. */
  async takeBack(user: AuthUserContext | undefined, id: string, extensionId: string): Promise<QuizResults> {
    let classGroupId: string | undefined;
    await this.results.holding(user, id, async (tx, quiz) => {
      const extension = await tx.quizExtension.findFirst({
        where: { id: requireText(extensionId, 'extensionId'), quizId: quiz.id },
        select: { id: true, number: true, studentId: true, scheduleId: true, student: { select: { userId: true } } },
      });
      if (!extension) throw new NotFoundException(apiError('work.quizExtensionNotFound'));
      const { studentId, number } = extension;
      if (await tx.quizAttempt.count({ where: { quizId: quiz.id, studentId, number } })) {
        throw new ConflictException(apiError('work.quizExtensionUsed'));
      }
      await tx.quizExtension.delete({ where: { id: extension.id } });
      const { userId } = extension.student;
      if (userId)
        await removeExtensionNotifications(
          tx,
          quiz.schedules.map((s) => s.id),
          userId,
        );
      classGroupId = quiz.schedules.find((s) => s.id === extension.scheduleId)?.classGroupId;
    });
    return this.results.results(user, id, classGroupId);
  }
}
