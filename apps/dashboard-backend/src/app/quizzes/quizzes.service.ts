import { PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { apiError } from '@/auth/errors';
import { requireText } from '@/auth/pick-fields';
import { cleanRichText, QuizQuestionKind } from '@/shared';
import { Prisma } from '@generated/prisma';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { listOrderBy, ListSorts } from '../list-order';
import { staffCourseScope } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { QuizListQueryDto } from './dto/quiz-list-query.dto';
import { CopyQuizInput, CreateQuizInput, UpdateQuizInput } from './dto/quiz.input';
import { QuizDetail, QuizListPage, QuizRemoved } from './entities/quiz.entity';
import { hasChanges, NewQuestion, QuestionChanges, questionChanges } from './quiz-questions';

const SORTS = {
  title: (d) => ({ title: d }),
  course: (d) => ({ course: { name: d } }),
  questions: (d) => ({ questions: { _count: d } }),
  updatedAt: (d) => ({ updatedAt: d }),
} satisfies ListSorts<Prisma.QuizOrderByWithRelationInput>;

const IN_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

const WITH_QUESTIONS = {
  course: { select: { id: true, name: true, teacherId: true } },
  questions: { orderBy: IN_ORDER, include: { options: { orderBy: IN_ORDER } } },
  _count: { select: { quizSubmissions: true } },
} satisfies Prisma.QuizInclude;

type LoadedQuiz = Prisma.QuizGetPayload<{ include: typeof WITH_QUESTIONS }>;

/** A full quiz (100 questions of 10 options) takes many statements. */
const SAVE_TIMEOUT_MS = 30_000;

const nested = ({ options, ...question }: NewQuestion) => ({ ...question, options: { create: options } });

/**
 * The quizzes of the courses the caller works on as staff (BR .19). A quiz of anywhere else and a
 * quiz that doesn't exist get the same answer.
 */
@Injectable()
export class QuizzesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUserContext | undefined, query: QuizListQueryDto): Promise<QuizListPage> {
    const scope = await staffCourseScope(this.prisma, user);
    const { page = 1, pageSize = 10, courseId, schoolId } = query;
    const search = query.search?.split('\u0000').join('').trim();
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.QuizWhereInput = {
      organizationId: scope.organizationId,
      course: { ...scope, ...(schoolId && { schoolId }) },
      ...(courseId && { courseId }),
      ...(search && { OR: [{ title: contains }, { course: { name: contains } }] }),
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
          course: { select: { id: true, name: true } },
          questions: { select: { points: true } },
        },
      }),
      this.prisma.quiz.count({ where }),
    ]);
    const data = rows.map(({ questions, ...quiz }) => ({
      ...quiz,
      questionCount: questions.length,
      totalPoints: questions.reduce((sum, q) => sum + Number(q.points ?? 0), 0),
      state: 'DRAFT' as const,
    }));
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  async findOne(user: AuthUserContext | undefined, id: string): Promise<QuizDetail> {
    return this.view(await this.load(this.prisma, await this.scoped(user, id)));
  }

  async create(user: AuthUserContext | undefined, input: CreateQuizInput): Promise<QuizDetail> {
    const course = await this.staffCourse(user, input.courseId);
    const { create } = questionChanges([], input.questions ?? []);
    const { id } = await this.prisma.quiz.create({
      data: {
        title: input.title,
        details: cleanRichText(input.details),
        organization: { connect: { id: course.organizationId } },
        course: { connect: { id: course.id } },
        ...(course.teacherId && { teacher: { connect: { id: course.teacherId } } }),
        questions: { create: create.map(nested) },
      },
      select: { id: true },
    });
    return this.findOne(user, id);
  }

  /** A new draft with the details and questions of one of the caller's quizzes, in one of their courses. */
  async copy(user: AuthUserContext | undefined, id: string, input: CopyQuizInput): Promise<QuizDetail> {
    const source = await this.load(this.prisma, await this.scoped(user, id));
    // Without their ids, so `create` writes them as new ones.
    const questions = source.questions.map((q) => ({
      type: q.type as QuizQuestionKind,
      question: q.question,
      points: q.points === null ? null : Number(q.points),
      options: q.options.map(({ option, isCorrect }) => ({ option, isCorrect })),
    }));
    return this.create(user, { title: input.title, courseId: input.courseId, details: source.details, questions });
  }

  async update(user: AuthUserContext | undefined, id: string, input: UpdateQuizInput): Promise<QuizDetail> {
    const where = await this.scoped(user, id);
    return this.prisma.$transaction(
      async (tx) => {
        // Writing first holds the quiz's row, so two saves of one quiz go one after the other.
        const { count } = await tx.quiz.updateMany({ where, data: { updatedAt: new Date() } });
        if (!count) throw new NotFoundException(apiError('work.quizNotFound'));
        const quiz = await this.load(tx, where);
        const course =
          input.courseId !== undefined && input.courseId !== quiz.courseId
            ? await this.staffCourse(user, input.courseId)
            : { id: quiz.courseId, teacherId: quiz.course.teacherId };
        const changes = input.questions && questionChanges(quiz.questions, input.questions);
        if (changes && hasChanges(changes)) {
          if (quiz._count.quizSubmissions) throw new ConflictException(apiError('work.quizAnsweredChange'));
          await this.write(tx, quiz.id, changes);
        }
        await tx.quiz.update({
          where: { id: quiz.id },
          data: {
            ...(input.title !== undefined && { title: input.title }),
            ...(input.details !== undefined && { details: cleanRichText(input.details) }),
            course: { connect: { id: course.id } },
            teacher: course.teacherId ? { connect: { id: course.teacherId } } : { disconnect: true },
          },
        });
        return this.view(await this.load(tx, { id: quiz.id }));
      },
      { timeout: SAVE_TIMEOUT_MS },
    );
  }

  async remove(user: AuthUserContext | undefined, id: string): Promise<QuizRemoved> {
    const quiz = await this.prisma.quiz.findFirst({
      where: await this.scoped(user, id),
      select: { id: true, _count: { select: { quizSubmissions: true } } },
    });
    if (!quiz) throw new NotFoundException(apiError('work.quizNotFound'));
    if (quiz._count.quizSubmissions) throw new ConflictException(apiError('work.quizAnsweredDelete'));
    await this.prisma.quiz.delete({ where: { id: quiz.id } });
    return { id: quiz.id };
  }

  /** The filter that finds this quiz only if it is the caller's to work on. */
  private async scoped(user: AuthUserContext | undefined, id: string): Promise<Prisma.QuizWhereInput> {
    const scope = await staffCourseScope(this.prisma, user);
    return { id: requireText(id, 'id'), organizationId: scope.organizationId, course: scope };
  }

  /** A course the caller may put a quiz in; 404 whether or not it exists. */
  private async staffCourse(user: AuthUserContext | undefined, courseId: string) {
    const course = await this.prisma.course.findFirst({
      where: { id: requireText(courseId, 'courseId'), ...(await staffCourseScope(this.prisma, user)) },
      select: { id: true, organizationId: true, teacherId: true },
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

  private view(quiz: LoadedQuiz): QuizDetail {
    return {
      id: quiz.id,
      title: quiz.title,
      // Every answer has the same formats, whenever the text was saved.
      details: cleanRichText(quiz.details),
      course: { id: quiz.course.id, name: quiz.course.name },
      state: 'DRAFT',
      updatedAt: quiz.updatedAt,
      questions: quiz.questions.map((q) => ({
        id: q.id,
        type: q.type as QuizQuestionKind,
        question: cleanRichText(q.question),
        points: q.points === null ? null : Number(q.points),
        options: q.options.map(({ id, option, isCorrect }) => ({ id, option, isCorrect })),
      })),
    };
  }
}
