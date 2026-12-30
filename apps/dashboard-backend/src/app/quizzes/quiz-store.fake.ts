/**
 * For specs: the queries of `QuizzesService`, over rows in memory. A transaction that throws leaves
 * the rows as they were.
 */

export interface FakeQuiz {
  id: string;
  title: string;
  details: string;
  organizationId: string;
  courseId: string;
  teacherId: string | null;
  updatedAt: Date;
  /** How many submissions it has. */
  submissions: number;
}
export interface FakeQuestion {
  id: string;
  quizId: string;
  type: string;
  question: string;
  points: number | null;
  position: number;
}
export interface FakeOption {
  id: string;
  questionId: string;
  option: string;
  isCorrect: boolean;
  position: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Where = Record<string, any>;

// Org 1: courses C1 (Ana), C2 (Beto) and C3 (no teacher). Org 2: C9 (Nora).
const courses = () => [
  { id: 'C1', name: 'Matemáticas 7', organizationId: 'org-1', schoolId: 'SCH1', teacherId: 't-ana' },
  { id: 'C2', name: 'Ciencias 8', organizationId: 'org-1', schoolId: 'SCH2', teacherId: 't-beto' },
  { id: 'C3', name: 'Historia 9', organizationId: 'org-1', schoolId: 'SCH1', teacherId: null },
  { id: 'C9', name: 'Matemáticas 7', organizationId: 'org-2', schoolId: 'SCH9', teacherId: 't-nora' },
];
const teachers = [
  { id: 't-ana', userId: 'u-ana', organizationId: 'org-1' },
  { id: 't-beto', userId: 'u-beto', organizationId: 'org-1' },
  { id: 't-nora', userId: 'u-nora', organizationId: 'org-2' },
];

export const session = (userId: string, role: string, organizationId: string | null = 'org-1') => ({
  userId,
  role,
  organizationId,
  permissions: [] as string[],
});
export const ana = session('u-ana', 'TEACHER');
export const beto = session('u-beto', 'TEACHER');
export const admin = session('u-admin', 'ORG_ADMIN');
export const student = session('u-student', 'STUDENT');
export const guardian = session('u-guardian', 'PARENT');
export const otherAdmin = session('u-admin9', 'ORG_ADMIN', 'org-2');

function matches(row: any, where: Where = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (key === 'OR') return (expected as Where[]).some((option) => matches(row, option));
    const value = row[key];
    if (expected === null || typeof expected !== 'object') return value === expected;
    if ('in' in expected) return expected.in.includes(value);
    if ('contains' in expected) return String(value).toLowerCase().includes(expected.contains.toLowerCase());
    return matches(value, expected);
  });
}

/** A deep copy whose dates stay this realm's `Date` (`structuredClone`'s aren't, under Jest). */
export function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (value instanceof Date) return new Date(value) as T;
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, copy(each)])) as T;
}

const byPosition = (a: { position: number; id: string }, b: { position: number; id: string }) =>
  a.position - b.position || a.id.localeCompare(b.id);

export function quizStore() {
  let data = {
    courses: courses(),
    quizzes: [] as FakeQuiz[],
    questions: [] as FakeQuestion[],
    options: [] as FakeOption[],
  };
  let next = 0;
  /** Every write, as `model.method`. */
  const writes: string[] = [];
  /** Set to `model.method` to make that write fail. */
  const failure: { on?: string } = {};
  const wrote = (name: string) => {
    if (failure.on === name) throw new Error(`fail ${name}`);
    writes.push(name);
  };

  const loaded = (quiz: FakeQuiz) => ({
    ...quiz,
    course: data.courses.find((c) => c.id === quiz.courseId),
    questions: data.questions
      .filter((q) => q.quizId === quiz.id)
      .sort(byPosition)
      .map((q) => ({ ...q, options: data.options.filter((o) => o.questionId === q.id).sort(byPosition) })),
    _count: { quizSubmissions: quiz.submissions },
  });
  const found = (where: Where) => data.quizzes.map(loaded).filter((quiz) => matches(quiz, where));

  const addOption = (questionId: string, option: any) =>
    data.options.push({ id: `o${++next}`, questionId, ...option });
  const addQuestion = (quizId: string, { options, quiz: _quiz, ...question }: any) => {
    const id = `q${++next}`;
    data.questions.push({ id, quizId, ...question });
    for (const option of options.create) addOption(id, option);
  };
  const removeQuestions = (ids: string[]) => {
    data.questions = data.questions.filter((q) => !ids.includes(q.id));
    data.options = data.options.filter((o) => !ids.includes(o.questionId));
  };

  const prisma = {
    teacher: { findFirst: async ({ where }: { where: Where }) => teachers.find((t) => matches(t, where)) ?? null },
    course: { findFirst: async ({ where }: { where: Where }) => data.courses.find((c) => matches(c, where)) ?? null },
    quiz: {
      findFirst: async ({ where }: { where: Where }) => copy(found(where)[0] ?? null),
      findMany: async ({ where, orderBy, skip, take }: any) => {
        const value = (quiz: any, order: any): any => {
          const [key, direction] = Object.entries(order)[0] as [string, any];
          if (key === 'course') return [quiz.course.name, direction.name];
          if (key === 'questions') return [quiz.questions.length, direction._count];
          return [key === 'updatedAt' ? quiz.updatedAt.getTime() : quiz[key], direction];
        };
        const sorted = found(where).sort((a, b) => {
          for (const order of orderBy) {
            const [left, direction] = value(a, order);
            const [right] = value(b, order);
            if (left !== right) return (left < right ? -1 : 1) * (direction === 'desc' ? -1 : 1);
          }
          return 0;
        });
        return copy(
          sorted.slice(skip, skip + take).map(({ id, title, updatedAt, course, questions }) => ({
            id,
            title,
            updatedAt,
            course: { id: course?.id, name: course?.name },
            questions: questions.map(({ points }) => ({ points })),
          })),
        );
      },
      count: async ({ where }: { where: Where }) => found(where).length,
      create: async ({ data: input }: any) => {
        wrote('quiz.create');
        const id = `z${++next}`;
        data.quizzes.push({
          id,
          title: input.title,
          details: input.details,
          organizationId: input.organization.connect.id,
          courseId: input.course.connect.id,
          teacherId: input.teacher?.connect.id ?? null,
          updatedAt: new Date(),
          submissions: 0,
        });
        for (const question of input.questions.create) addQuestion(id, question);
        return { id };
      },
      updateMany: async ({ where, data: input }: any) => {
        const ids = found(where).map((q) => q.id);
        for (const quiz of data.quizzes) if (ids.includes(quiz.id)) Object.assign(quiz, input);
        return { count: ids.length };
      },
      update: async ({ where, data: input }: any) => {
        wrote('quiz.update');
        const { course, teacher, ...fields } = input;
        const quiz = data.quizzes.find((q) => q.id === where.id) as FakeQuiz;
        Object.assign(quiz, fields, {
          courseId: course.connect.id,
          teacherId: teacher.connect?.id ?? null,
        });
        return quiz;
      },
      delete: async ({ where }: any) => {
        wrote('quiz.delete');
        removeQuestions(data.questions.filter((q) => q.quizId === where.id).map((q) => q.id));
        data.quizzes = data.quizzes.filter((q) => q.id !== where.id);
      },
    },
    quizQuestion: {
      create: async ({ data: input }: any) => {
        wrote('quizQuestion.create');
        addQuestion(input.quiz.connect.id, input);
      },
      update: async ({ where, data: input }: any) => {
        wrote('quizQuestion.update');
        Object.assign(data.questions.find((q) => q.id === where.id) as FakeQuestion, input);
      },
      deleteMany: async ({ where }: any) => {
        wrote('quizQuestion.deleteMany');
        removeQuestions(data.questions.filter((q) => matches(q, where)).map((q) => q.id));
      },
    },
    quizQuestionOption: {
      createMany: async ({ data: input }: any) => {
        wrote('quizQuestionOption.createMany');
        for (const { questionId, ...option } of input) addOption(questionId, option);
      },
      update: async ({ where, data: input }: any) => {
        wrote('quizQuestionOption.update');
        Object.assign(data.options.find((o) => o.id === where.id) as FakeOption, input);
      },
      deleteMany: async ({ where }: any) => {
        wrote('quizQuestionOption.deleteMany');
        data.options = data.options.filter((o) => !matches(o, where));
      },
    },
    $transaction: async (work: (tx: unknown) => Promise<unknown>) => {
      const before = copy(data);
      try {
        return await work(prisma);
      } catch (error) {
        data = before;
        throw error;
      }
    },
  };

  return {
    prisma: prisma as any,
    writes,
    failure,
    /** The rows now (a transaction that fails replaces them). */
    rows: () => data,
    /** A quiz as it could already be in the database. */
    seed(quiz: Partial<FakeQuiz> & { id: string }) {
      const course = data.courses.find((c) => c.id === (quiz.courseId ?? 'C1'));
      data.quizzes.push({
        title: quiz.id,
        details: '',
        organizationId: course?.organizationId ?? 'org-1',
        courseId: 'C1',
        teacherId: course?.teacherId ?? null,
        updatedAt: new Date('2026-12-01T12:00:00Z'),
        submissions: 0,
        ...quiz,
      });
    },
    seedQuestion(question: FakeQuestion, options: Omit<FakeOption, 'questionId'>[] = []) {
      data.questions.push(question);
      data.options.push(...options.map((o) => ({ ...o, questionId: question.id })));
    },
  };
}
