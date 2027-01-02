/**
 * For specs: the queries of the quiz services, over rows in memory. A transaction that throws leaves
 * the rows as they were. Races are checked against PostgreSQL (`quiz-attempts.db.spec.ts`).
 */
import { Prisma } from '@generated/prisma';
import { deadlineOf } from './quiz-extensions';

export interface FakeQuiz {
  id: string;
  title: string;
  details: string;
  organizationId: string;
  courseId: string;
  teacherId: string | null;
  updatedAt: Date;
  timeLimitMinutes: number | null;
  oneAtATime: boolean;
  showAnswers: boolean;
  sharedAt?: Date | null;
  counts?: boolean;
  bucketId?: string | null;
  periodId?: string | null;
}
export interface FakeColumn {
  id: string;
  title: string;
  courseId: string;
  bucketId: string;
  periodId: string;
  date: Date;
  published: boolean;
  quizId: string | null;
}
export interface FakeScore {
  id: string;
  gradeId: string;
  studentId: string;
  score: number | null;
  excused: boolean;
  comments: string | null;
  updatedAt: Date;
}
export interface FakeSchedule {
  /** `<quiz>-<group>` when not given. */
  id?: string;
  quizId: string;
  classGroupId: string;
  opensAt: Date;
  closesAt: Date;
  resultsPublishedAt?: Date | null;
  resultsPublishedById?: string | null;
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
export interface FakeAttempt {
  id: string;
  quizId: string;
  scheduleId: string;
  studentId: string;
  number: number;
  startedAt: Date;
  deadlineAt: Date;
  submittedAt: Date | null;
  autoSubmitted: boolean;
  score: number | null;
  gradedAt: Date | null;
  supersededAt?: Date | null;
}
export interface FakeExtension {
  id: string;
  quizId: string;
  scheduleId: string;
  studentId: string;
  number: number;
  closesAt: Date | null;
  extraMinutes: number;
  reason: string;
  authorId: string | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface FakeAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  text: string | null;
  optionIds: string[];
  points: number | null;
  gradedAt?: Date | null;
  gradedById?: string | null;
  comment?: string | null;
}
export interface FakeNotification {
  id: string;
  recipientId: string;
  type: string;
  title: string;
  message: string;
  params: Record<string, string>;
  read: boolean;
  relatedId?: string | null;
  quizScheduleId: string;
  organizationId: string;
  studentId?: string | null;
  link: string;
}
export interface FakeRevision {
  id: string;
  answerId: string;
  previous: number | null;
  points: number;
  reason: string | null;
  authorId: string | null;
  createdAt: Date;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Where = Record<string, any>;

// Org 1: courses C1 (Ana, plan P1), C2 (Beto) and C3 (no teacher). Org 2: C9 (Nora).
const courses = () => [
  { id: 'C1', name: 'Matemáticas 7', organizationId: 'org-1', schoolId: 'SCH1', teacherId: 't-ana', studyPlanId: 'P1' },
  { id: 'C2', name: 'Ciencias 8', organizationId: 'org-1', schoolId: 'SCH2', teacherId: 't-beto', studyPlanId: 'P2' },
  { id: 'C3', name: 'Historia 9', organizationId: 'org-1', schoolId: 'SCH1', teacherId: null, studyPlanId: 'P3' },
  { id: 'C9', name: 'Matemáticas 7', organizationId: 'org-2', schoolId: 'SCH9', teacherId: 't-nora', studyPlanId: 'P9' },
];
const TIMEZONES: Record<string, string> = { SCH1: 'America/Panama', SCH2: 'America/New_York', SCH9: 'UTC' };
// GA and GB are C1's groups, GX C2's; GZ is another organization's, even in C1's plan.
const classGroups = () => [
  { id: 'GB', name: '7° B', organizationId: 'org-1', studyPlanId: 'P1' },
  { id: 'GA', name: '7° A', organizationId: 'org-1', studyPlanId: 'P1' },
  { id: 'GX', name: '8° A', organizationId: 'org-1', studyPlanId: 'P2' },
  { id: 'GZ', name: '7° Z', organizationId: 'org-2', studyPlanId: 'P1' },
];
// Carla has no course of her own here: a spec that needs a colleague at a school gives her one.
const teachers = [
  { id: 't-ana', userId: 'u-ana', organizationId: 'org-1', firstName: 'Ana', fatherName: 'Ríos' },
  { id: 't-beto', userId: 'u-beto', organizationId: 'org-1', firstName: 'Beto', fatherName: 'Soto' },
  { id: 't-carla', userId: 'u-carla', organizationId: 'org-1', firstName: 'Carla', fatherName: 'Vega' },
  { id: 't-nora', userId: 'u-nora', organizationId: 'org-2', firstName: 'Nora', fatherName: 'Paz' },
];

// C1's categories and C2's one; the periods every school shares, of which the second is over.
const buckets = () => [
  { id: 'B-daily', name: 'Apreciación', courseId: 'C1' },
  { id: 'B-exams', name: 'Exámenes', courseId: 'C1' },
  { id: 'B-other', name: 'Ciencias', courseId: 'C2' },
];
const period = (id: string, name: string, year: number, startDate: string, endDate: string) => ({
  id,
  name,
  shortName: id,
  year,
  schoolId: null as string | null,
  startDate: new Date(`${startDate}T00:00:00Z`),
  endDate: new Date(`${endDate}T00:00:00Z`),
});
const periods = () => [
  period('T0', 'Trimestre 0', 2027, '2026-09-01', '2026-12-18'),
  period('T1', 'Trimestre 1', 2027, '2027-01-04', '2027-04-02'),
  period('T2', 'Trimestre 2', 2027, '2027-04-05', '2027-07-02'),
  period('T-old', 'Trimestre 1', 2026, '2026-01-05', '2026-04-03'),
];
const DEFAULT_SCALE = { minimum: 1, maximum: 5 };

// Students of org 1 at SCH1, and one of org 2. `s-exempt` is excluded from C1; `s-out` has no enrollment.
const students = () => [
  { id: 's-sara', firstName: 'Sara', fatherName: 'Zamora', motherName: null as string | null, userId: 'u-student', organizationId: 'org-1', classGroupId: 'GA' as string | null, schoolId: 'SCH1' },
  { id: 's-beto', firstName: 'Beto', fatherName: 'Arias', motherName: null as string | null, userId: 'u-student-b', organizationId: 'org-1', classGroupId: 'GB' as string | null, schoolId: 'SCH1' },
  { id: 's-exempt', firstName: 'Eva', fatherName: 'Exenta', motherName: null as string | null, userId: 'u-exempt', organizationId: 'org-1', classGroupId: 'GA' as string | null, schoolId: 'SCH1' },
  { id: 's-out', firstName: 'Omar', fatherName: 'Ortiz', motherName: null as string | null, userId: 'u-out', organizationId: 'org-1', classGroupId: 'GA' as string | null, schoolId: 'SCH1' },
  { id: 's-nora', firstName: 'Nora', fatherName: 'Nieto', motherName: null as string | null, userId: 'u-student9', organizationId: 'org-2', classGroupId: 'GA' as string | null, schoolId: 'SCH9' },
];
const users: Record<string, { firstName: string; lastName: string }> = {
  'u-ana': { firstName: 'Ana', lastName: 'Ríos' },
  'u-admin': { firstName: 'Aldo', lastName: 'Mena' },
};
const enrollments = () => [
  { courseId: 'C1', studentId: 's-sara', excluded: false },
  { courseId: 'C1', studentId: 's-beto', excluded: false },
  { courseId: 'C1', studentId: 's-exempt', excluded: true },
  { courseId: 'C9', studentId: 's-nora', excluded: false },
];

export const session = (userId: string, role: string, organizationId: string | null = 'org-1') => ({
  userId,
  role,
  organizationId,
  permissions: [] as string[],
});
export const ana = session('u-ana', 'TEACHER');
export const beto = session('u-beto', 'TEACHER');
export const carla = session('u-carla', 'TEACHER');
export const admin = session('u-admin', 'ORG_ADMIN');
export const student = session('u-student', 'STUDENT');
export const guardian = session('u-guardian', 'PARENT');
export const otherAdmin = session('u-admin9', 'ORG_ADMIN', 'org-2');

function matches(row: any, where: Where = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (key === 'OR') return (expected as Where[]).some((option) => matches(row, option));
    if (key === 'AND') return (expected as Where[]).every((each) => matches(row, each));
    const value = row[key];
    if (expected === null || typeof expected !== 'object') return value === expected;
    // A relation that isn't there matches no filter on it.
    if (value === null) return false;
    if ('some' in expected || 'none' in expected || 'every' in expected) {
      const list = value as any[];
      return (
        (!expected.some || list.some((item) => matches(item, expected.some))) &&
        (!expected.none || !list.some((item) => matches(item, expected.none))) &&
        (!expected.every || list.every((item) => matches(item, expected.every)))
      );
    }
    if ('not' in expected) return value !== expected.not;
    if ('lte' in expected) return value <= expected.lte && (!('gt' in expected) || value > expected.gt);
    if ('gt' in expected) return value > expected.gt;
    if ('in' in expected) return expected.in.includes(value);
    if ('notIn' in expected) return !expected.notIn.includes(value);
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

/** What a Prisma `select` returns of a row, with its filters, order and `take` of the related lists. */
function project(row: any, select: Where): any {
  return Object.fromEntries(
    Object.entries(select).map(([key, wanted]) => {
      if (key === '_count') {
        return [key, Object.fromEntries(Object.keys(wanted.select).map((list) => [list, row[list].length]))];
      }
      const value = row[key];
      if (wanted === true) return [key, copy(value)];
      if (!Array.isArray(value)) return [key, value && project(value, wanted.select)];
      let list = value.filter((item) => matches(item, wanted.where));
      if (wanted.orderBy?.number === 'desc') list = [...list].sort((a, b) => b.number - a.number);
      return [key, list.slice(0, wanted.take).map((item) => project(item, wanted.select))];
    }),
  );
}

const byPosition = (a: { position: number; id: string }, b: { position: number; id: string }) =>
  a.position - b.position || a.id.localeCompare(b.id);

export function quizStore() {
  let data = {
    courses: courses(),
    quizzes: [] as FakeQuiz[],
    questions: [] as FakeQuestion[],
    options: [] as FakeOption[],
    schedules: [] as FakeSchedule[],
    classGroups: classGroups(),
    students: students(),
    enrollments: enrollments(),
    attempts: [] as FakeAttempt[],
    extensions: [] as FakeExtension[],
    answers: [] as FakeAnswer[],
    revisions: [] as FakeRevision[],
    buckets: buckets(),
    periods: periods(),
    /** The periods SCH1 closed. */
    closedPeriods: [] as string[],
    /** The grade scale of every plan; null for none. */
    scale: DEFAULT_SCALE as typeof DEFAULT_SCALE | null,
    columns: [] as FakeColumn[],
    scores: [] as FakeScore[],
    scoreRevisions: [] as Record<string, unknown>[],
    notifications: [] as FakeNotification[],
    inactive: [] as string[],
  };
  /** Each change to a score moves its version. */
  let clockTick = 0;
  const stamp = () => new Date(Date.UTC(2027, 0, 1) + ++clockTick * 1000);
  /** The `select` of every query that had one. */
  const selects: unknown[] = [];
  let next = 0;
  /** Every write, as `model.method`. */
  const writes: string[] = [];
  /** Set to `model.method` to make that write fail. */
  const failure: { on?: string; grading?: string } = {};
  const wrote = (name: string) => {
    if (failure.on === name) throw new Error(`fail ${name}`);
    writes.push(name);
  };

  const courseOf = (id: string) => {
    const course = data.courses.find((c) => c.id === id);
    return (
      course && {
        ...course,
        school: {
          timezone: TIMEZONES[course.schoolId],
          currentYear: 2027,
          gradeGraceDays: 5,
          courses: data.courses.filter((c) => c.schoolId === course.schoolId),
        },
        teacher: teachers.find((t) => t.id === course.teacherId) ?? null,
        studyPlan: { gradeMetric: data.scale, degree: { gradeMetric: null } },
        enrollments: data.enrollments
          .filter((e) => e.courseId === id)
          .map((e) => ({ ...e, student: { id: e.studentId } })),
      }
    );
  };
  const scheduleId = (s: FakeSchedule) => s.id ?? `${s.quizId}-${s.classGroupId}`;
  /** Their schedule and who gave them go with the rows. */
  const extensionRow = (extension: FakeExtension) => {
    const schedule = data.schedules.find((s) => scheduleId(s) === extension.scheduleId) as FakeSchedule;
    return {
      ...extension,
      schedule: scheduleRow(schedule),
      author: userOf(extension.authorId),
      student: data.students.find((s) => s.id === extension.studentId),
    };
  };
  const scheduleRow = (s: FakeSchedule) => ({
    ...s,
    id: scheduleId(s),
    resultsPublishedAt: s.resultsPublishedAt ?? null,
    resultsPublishedBy: s.resultsPublishedById ? (users[s.resultsPublishedById] ?? null) : null,
    classGroup: { name: data.classGroups.find((g) => g.id === s.classGroupId)?.name },
  });
  /** Their notifications go with them, as the database's key does. */
  const dropSchedules = (dropped: (s: FakeSchedule) => boolean) => {
    const gone = data.schedules.filter(dropped);
    const ids = gone.map(scheduleId);
    data.schedules = data.schedules.filter((s) => !gone.includes(s));
    data.notifications = data.notifications.filter((n) => !ids.includes(n.quizScheduleId));
    data.extensions = data.extensions.filter((x) => !ids.includes(x.scheduleId));
  };
  const userOf = (id: string | null | undefined) => (id ? (users[id] ?? null) : null);
  const answerRow = (answer: FakeAnswer) => ({
    ...answer,
    gradedAt: answer.gradedAt ?? null,
    gradedBy: userOf(answer.gradedById),
    comment: answer.comment ?? null,
    options: answer.optionIds.map((id) => data.options.find((o) => o.id === id)),
    // Newest first, as the only query of them asks.
    revisions: data.revisions
      .filter((r) => r.answerId === answer.id)
      .reverse()
      .map((r) => ({ ...r, author: userOf(r.authorId) })),
  });
  /** An answer with what is above it, for the filters and selects that go up. */
  const answerInContext = (answer: FakeAnswer) => {
    const attempt = data.attempts.find((a) => a.id === answer.attemptId) as FakeAttempt;
    const quiz = data.quizzes.find((q) => q.id === attempt.quizId) as FakeQuiz;
    return {
      ...answerRow(answer),
      attempt: { ...attempt, quiz: loaded(quiz) },
      question: data.questions.find((q) => q.id === answer.questionId),
    };
  };
  const attemptRow = (attempt: FakeAttempt) => {
    const schedule = data.schedules.find((s) => scheduleId(s) === attempt.scheduleId);
    const quiz = data.quizzes.find((q) => q.id === attempt.quizId) as FakeQuiz;
    return {
      ...attempt,
      // Worked out only when asked: the quiz carries its attempts.
      get quiz() {
        return { ...quiz, course: courseOf(quiz.courseId) };
      },
      schedule: schedule && scheduleRow(schedule),
      student: data.students.find((s) => s.id === attempt.studentId),
      answers: data.answers.filter((a) => a.attemptId === attempt.id).map(answerRow),
    };
  };
  const studentRow = (student: ReturnType<typeof students>[number]) => ({
    ...student,
    enrollmentStatus: data.inactive.includes(student.id) ? 'WITHDRAWN' : 'ACTIVE',
    courseEnrollments: data.enrollments.filter((e) => e.studentId === student.id),
    quizAttempts: data.attempts.filter((a) => a.studentId === student.id).map(attemptRow),
    quizExtensions: data.extensions.filter((x) => x.studentId === student.id).map(extensionRow),
  });
  const loaded = (quiz: FakeQuiz) => ({
    ...quiz,
    course: courseOf(quiz.courseId),
    schedules: data.schedules.filter((s) => s.quizId === quiz.id).map(scheduleRow),
    extensions: data.extensions.filter((x) => x.quizId === quiz.id).map(extensionRow),
    attempts: data.attempts.filter((a) => a.quizId === quiz.id).map(attemptRow),
    questions: data.questions
      .filter((q) => q.quizId === quiz.id)
      .sort(byPosition)
      .map((q) => ({ ...q, options: data.options.filter((o) => o.questionId === q.id).sort(byPosition) })),
    _count: { attempts: data.attempts.filter((a) => a.quizId === quiz.id).length },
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

  /** BR .10, with the options given as the correct ones. */
  const exactly = (answer: FakeAnswer, correct: string[]) =>
    answer.optionIds.length > 0 &&
    correct.length === answer.optionIds.length &&
    correct.every((option) => answer.optionIds.includes(option));
  const keyOf = (questionId: string) =>
    data.options.filter((o) => o.questionId === questionId && o.isCorrect).map((o) => o.id);
  const graded = (questionId: string) =>
    data.answers.filter(
      (a) => a.questionId === questionId && data.attempts.find((at) => at.id === a.attemptId)?.gradedAt,
    );

  /** What `gradeAttempt` writes; the statement itself is checked against PostgreSQL. */
  const grade = (id: string, now: Date) => {
    const attempt = data.attempts.find((a) => a.id === id && a.submittedAt !== null && a.gradedAt === null);
    if (!attempt) return 0;
    if (failure.grading === id) throw new Error('fail grading');
    const given = data.answers.filter((a) => a.attemptId === id);
    for (const answer of given) {
      const question = data.questions.find((q) => q.id === answer.questionId) as FakeQuestion;
      const right = exactly(answer, keyOf(question.id));
      if (question.type !== 'TEXT') answer.points = right ? Number(question.points) : 0;
      else answer.points = answer.text?.trim() ? null : 0;
    }
    const waiting = given.some((a) => a.points === null);
    attempt.score = waiting ? null : given.reduce((total, a) => total + (a.points as number), 0);
    attempt.gradedAt = now;
    return 1;
  };

  /** The statements of `quiz-attempts.sql.ts` and `quiz-grading.ts`, told apart by their text. */
  const raw = (strings: TemplateStringsArray, ...parts: unknown[]) => {
    const { sql, values } = Prisma.sql(strings, ...(parts as never[])) as { sql: string; values: any[] };
    if (sql.includes('FROM "grades"')) {
      return data.columns.filter((c) => c.quizId === values[0]).map((c) => ({ id: c.id }));
    }
    // The rows of the cells to write: nothing to hold in memory.
    if (sql.includes('FROM "student_grades"')) return [];
    if (sql.includes('UPDATE "student_grades"')) {
      for (let i = 0; i < values.length; i += 5) {
        const [id, score, excused, setComment, comments] = values.slice(i, i + 5);
        const row = data.scores.find((each) => each.id === id) as FakeScore;
        Object.assign(row, { score, excused, updatedAt: stamp(), ...(setComment && { comments }) });
      }
      return values.length / 5;
    }
    const open = data.attempts.filter((a) => a.submittedAt === null);
    if (sql.includes('WITH due')) return grade(values[0], values[1]);
    if (sql.includes('FOR SHARE OF q')) return [];
    if (sql.includes('FOR NO KEY UPDATE')) {
      const [id, organizationId] = values;
      return data.quizzes.filter((q) => q.id === id && q.organizationId === organizationId).map((q) => ({ id: q.id }));
    }
    if (sql.includes('AS "keptByHand"')) {
      const questionId = values[values.length - 1];
      const [hasWritten, ...correct] = values.slice(0, -1) as [boolean, ...string[]];
      const worth = Number(data.questions.find((q) => q.id === questionId)?.points);
      const effect = { up: 0, down: 0, keptByHand: 0, seen: 0 };
      for (const answer of graded(questionId)) {
        if (data.attempts.find((a) => a.id === answer.attemptId)?.supersededAt) continue;
        const points = exactly(answer, correct) ? worth : 0;
        if (answer.gradedAt) {
          effect.keptByHand++;
          continue;
        }
        if (points > (answer.points as number)) effect.up++;
        else if (points < (answer.points as number)) effect.down++;
        else continue;
        const attempt = data.attempts.find((a) => a.id === answer.attemptId);
        const schedule = data.schedules.find((s) => scheduleId(s) === attempt?.scheduleId);
        if (attempt?.submittedAt && attempt.score !== null && (!hasWritten || schedule?.resultsPublishedAt)) {
          effect.seen++;
        }
      }
      return [effect];
    }
    if (sql.includes('INSERT INTO "quiz_score_revisions"')) {
      const [questionId, , reason, authorId, createdAt] = values;
      const worth = Number(data.questions.find((q) => q.id === questionId)?.points);
      let changed = 0;
      for (const answer of graded(questionId).filter((a) => !a.gradedAt)) {
        const points = exactly(answer, keyOf(questionId)) ? worth : 0;
        const previous = answer.points;
        if (points === previous) continue;
        answer.points = points;
        data.revisions.push({ id: `rv${++next}`, answerId: answer.id, previous, points, reason, authorId, createdAt });
        changed++;
      }
      writes.push('regrade');
      return changed;
    }
    if (sql.includes('SET "score" = s."score"')) {
      const [, id] = values;
      const ids = sql.includes('"questionId" =')
        ? data.answers.filter((a) => a.questionId === id).map((a) => a.attemptId)
        : [id];
      for (const attempt of data.attempts.filter((a) => ids.includes(a.id) && a.gradedAt)) {
        const given = data.answers.filter((a) => a.attemptId === attempt.id);
        if (!given.length) continue;
        const waiting = given.some((a) => a.points === null);
        attempt.score = waiting ? null : given.reduce((total, a) => total + (a.points as number), 0);
      }
      return ids.length;
    }
    if (sql.includes('FOR SHARE')) {
      const [id, organizationId] = values;
      return data.quizzes.filter((q) => q.id === id && q.organizationId === organizationId).map((q) => ({ id: q.id }));
    }
    if (sql.includes('FOR UPDATE')) {
      const [id, studentId] = values;
      // `lockAttemptsOf` asks by quiz.
      if (sql.includes('"quizId" =')) return [];
      return copy(data.attempts.filter((a) => a.id === id && a.studentId === studentId));
    }
    if (sql.includes('make_interval')) {
      const [limit, closesAt, , id] = values;
      const moved = open.filter((a) => a.scheduleId === id);
      for (const a of moved) {
        const own = data.extensions.find(
          (x) =>
            x.quizId === a.quizId &&
            x.studentId === a.studentId &&
            x.number === a.number &&
            x.scheduleId === a.scheduleId,
        );
        a.deadlineAt = deadlineOf(a.startedAt, limit, closesAt, own);
      }
      return moved.length;
    }
    if (sql.includes('SET "submittedAt" = "deadlineAt"')) {
      const [, cutoff, only] = values;
      const column = (['id', 'studentId', 'scheduleId'] as const).find((name) => sql.includes(`AND "${name}" =`));
      const due = open.filter((a) => a.deadlineAt < cutoff && (!column || a[column] === only));
      for (const a of due) Object.assign(a, { submittedAt: a.deadlineAt, autoSubmitted: true });
      return due.length;
    }
    if (sql.includes('LEAST(')) {
      const [now, , , id] = values;
      const found = open.filter((a) => a.id === id);
      for (const a of found) {
        a.submittedAt = new Date(Math.min(now.getTime(), a.deadlineAt.getTime()));
        a.autoSubmitted = a.deadlineAt < now;
      }
      return found.length;
    }
    throw new Error(`Unknown statement: ${sql}`);
  };

  const prisma = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => raw(strings, ...values),
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => raw(strings, ...values),
    student: {
      count: async ({ where }: any) => data.students.map(studentRow).filter((s) => matches(s, where)).length,
      findFirst: async ({ where, select }: any) => {
        const found = data.students.find((s) => matches(s, where));
        return found ? project({ ...found, school: { timezone: TIMEZONES[found.schoolId] } }, select) : null;
      },
      findMany: async ({ where, select, orderBy }: any) => {
        selects.push(select);
        const keys = ((orderBy ?? []) as object[]).map((order) => Object.keys(order)[0]);
        return data.students
          .map(studentRow)
          .filter((s) => matches(s, where))
          .sort((a: any, b: any) =>
            keys.reduce((order, key) => order || String(a[key] ?? '').localeCompare(String(b[key] ?? '')), 0),
          )
          .map((s) => project(s, select));
      },
    },
    quizAttempt: {
      findFirst: async ({ where, select }: any) => {
        selects.push(select);
        const [found] = data.attempts
          .map(attemptRow)
          .filter((a) => matches(a, where))
          .sort((a, b) => b.number - a.number);
        return found ? project(found, select) : null;
      },
      findMany: async ({ where, select, take }: any) =>
        data.attempts
          .map(attemptRow)
          .filter((a) => matches(a, where))
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, take)
          .map((a) => project(a, select)),
      count: async ({ where }: any) => data.attempts.map(attemptRow).filter((a) => matches(a, where)).length,
      create: async ({ data: input }: any) => {
        wrote('quizAttempt.create');
        const number = input.number ?? 1;
        if (
          data.attempts.some(
            (a) => a.quizId === input.quizId && a.studentId === input.studentId && a.number === number,
          )
        ) {
          throw new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: 'test' });
        }
        const id = `at${++next}`;
        data.attempts.push({
          id,
          number: 1,
          submittedAt: null,
          autoSubmitted: false,
          score: null,
          gradedAt: null,
          supersededAt: null,
          ...input,
        });
        return { id };
      },
      update: async ({ where, data: input }: any) => {
        wrote('quizAttempt.update');
        Object.assign(data.attempts.find((a) => a.id === where.id) as FakeAttempt, input);
      },
      updateMany: async ({ where, data: input }: any) => {
        wrote('quizAttempt.updateMany');
        const ids = data.attempts
          .map(attemptRow)
          .filter((a) => matches(a, where))
          .map((a) => a.id);
        for (const attempt of data.attempts.filter((a) => ids.includes(a.id))) Object.assign(attempt, input);
      },
    },
    quizExtension: {
      findFirst: async ({ where, select }: any) => {
        const found = data.extensions.map(extensionRow).find((x) => matches(x, where));
        return found ? project(found, select) : null;
      },
      findUnique: async ({ where, select }: any) => {
        const found = data.extensions.map(extensionRow).find((x) => matches(x, where.quizId_studentId_number));
        return found ? project(found, select) : null;
      },
      upsert: async ({ where, create, update }: any) => {
        wrote('quizExtension.upsert');
        const found = data.extensions.find((x) => matches(x, where.quizId_studentId_number));
        if (found) Object.assign(found, update, { updatedAt: stamp() });
        else data.extensions.push({ id: `x${++next}`, ...create, updatedAt: stamp() });
      },
      delete: async ({ where }: any) => {
        wrote('quizExtension.delete');
        data.extensions = data.extensions.filter((x) => x.id !== where.id);
      },
    },
    quizAnswer: {
      findFirst: async ({ where, select }: any) => {
        selects.push(select);
        const found = data.answers.map(answerInContext).find((a) => matches(a, where));
        return found ? project(found, select) : null;
      },
      findMany: async ({ where, select }: any) => {
        selects.push(select);
        return data.answers
          .map(answerInContext)
          .filter((a) => matches(a, where))
          .map((a) => project(a, select));
      },
      count: async ({ where }: any) => data.answers.map(answerInContext).filter((a) => matches(a, where)).length,
      update: async ({ where, data: input, select }: any) => {
        wrote('quizAnswer.update');
        const answer = data.answers.find((a) => a.id === where.id) as FakeAnswer;
        Object.assign(answer, input);
        return project(answerRow(answer), select);
      },
      upsert: async ({ where, create, update }: any) => {
        wrote('quizAnswer.upsert');
        const found = data.answers.find((a) => matches(a, where.attemptId_questionId));
        const ids = (chosen: { id: string }[]) => chosen.map((o) => o.id);
        if (found) Object.assign(found, { text: update.text, optionIds: ids(update.options.set) });
        else {
          const { options, ...answer } = create;
          data.answers.push({ id: `an${++next}`, points: null, ...answer, optionIds: ids(options.connect) });
        }
      },
      deleteMany: async ({ where }: any) => {
        wrote('quizAnswer.deleteMany');
        data.answers = data.answers.filter((a) => !matches(a, where));
      },
    },
    quizScoreRevision: {
      create: async ({ data: input }: any) => {
        wrote('quizScoreRevision.create');
        data.revisions.push({ id: `rv${++next}`, ...input });
      },
    },
    teacher: { findFirst: async ({ where }: { where: Where }) => teachers.find((t) => matches(t, where)) ?? null },
    course: {
      findFirst: async ({ where }: { where: Where }) => data.courses.find((c) => matches(c, where)) ?? null,
      findUnique: async ({ where }: { where: Where }) => data.courses.find((c) => matches(c, where)) ?? null,
    },
    gradeBucket: {
      findMany: async ({ where, select }: any) =>
        data.buckets.filter((b) => matches(b, where)).map((b) => project(b, select)),
      count: async ({ where }: { where: Where }) => data.buckets.filter((b) => matches(b, where)).length,
    },
    period: {
      findMany: async ({ where }: { where: Where }) => copy(data.periods.filter((p) => matches(p, where))),
      findUnique: async ({ where }: { where: Where }) => copy(data.periods.find((p) => matches(p, where)) ?? null),
    },
    school: { findUnique: async () => ({ timezone: 'America/Panama', gradeGraceDays: 5 }) },
    schoolPeriodClosure: {
      findMany: async () => data.closedPeriods.map((periodId) => ({ periodId })),
      findUnique: async ({ where }: any) =>
        data.closedPeriods.includes(where.schoolId_periodId.periodId) ? { id: 'closure' } : null,
    },
    grade: {
      findUnique: async ({ where }: any) => {
        // The homeroom alerts, which look a column up by its id, find nothing here.
        const column = where.quizId && data.columns.find((c) => c.quizId === where.quizId);
        if (!column) return null;
        const named = (list: { id: string; name: string }[], id: string) => list.find((each) => each.id === id);
        return copy({
          ...column,
          bucket: named(data.buckets, column.bucketId),
          period: named(data.periods, column.periodId),
          studentGrades: data.scores.filter((row) => row.gradeId === column.id),
        });
      },
      create: async ({ data: input }: any) => {
        wrote('grade.create');
        const { studentGrades, ...column } = input;
        const id = `g${++next}`;
        data.columns.push({ id, published: false, ...column });
        for (const row of studentGrades.createMany.data) {
          data.scores.push({ id: `sg${++next}`, gradeId: id, excused: false, comments: null, updatedAt: stamp(), ...row });
        }
        return { id };
      },
      updateMany: async ({ where, data: input }: any) => {
        wrote('grade.updateMany');
        for (const column of data.columns.filter((c) => matches(c, where))) Object.assign(column, input);
      },
    },
    studentGrade: {
      findMany: async ({ where }: { where: Where }) => copy(data.scores.filter((row) => matches(row, where))),
      createMany: async ({ data: input }: any) => {
        wrote('studentGrade.createMany');
        for (const row of input) data.scores.push({ id: `sg${++next}`, updatedAt: stamp(), ...row });
      },
    },
    studentGradeRevision: {
      createMany: async ({ data: input }: any) => {
        wrote('studentGradeRevision.createMany');
        data.scoreRevisions.push(...input);
      },
    },
    quiz: {
      findFirst: async ({ where, select }: any) => {
        if (select) selects.push(select);
        const [quiz] = found(where);
        if (!quiz) return null;
        return select ? project(quiz, select) : copy(quiz);
      },
      findUniqueOrThrow: async ({ where, select }: any) => project(found(where)[0], select),
      findMany: async ({ where, select, orderBy = [], skip = 0, take }: any) => {
        selects.push(select);
        const value = (quiz: any, order: any): any => {
          const [key, direction] = Object.entries(order)[0] as [string, any];
          if (key === 'course') return [quiz.course.name, direction.name];
          if (key === 'questions') return [quiz.questions.length, direction._count];
          return [quiz[key] instanceof Date ? quiz[key].getTime() : quiz[key], direction];
        };
        const sorted = found(where).sort((a, b) => {
          for (const order of orderBy) {
            const [left, direction] = value(a, order);
            const [right] = value(b, order);
            if (left !== right) return (left < right ? -1 : 1) * (direction === 'desc' ? -1 : 1);
          }
          return 0;
        });
        return sorted.slice(skip, take && skip + take).map((quiz) => project(quiz, select));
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
          timeLimitMinutes: input.timeLimitMinutes ?? null,
          oneAtATime: input.oneAtATime ?? false,
          showAnswers: input.showAnswers ?? true,
          sharedAt: input.sharedAt ?? null,
          counts: false,
          bucketId: null,
          periodId: null,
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
        const { course, teacher, bucket, period, ...fields } = input;
        const quiz = data.quizzes.find((q) => q.id === where.id) as FakeQuiz;
        Object.assign(quiz, fields, {
          ...(course && { courseId: course.connect.id, teacherId: teacher.connect?.id ?? null }),
          ...(bucket?.disconnect && { bucketId: null }),
          ...(period?.disconnect && { periodId: null }),
        });
        return quiz;
      },
      delete: async ({ where }: any) => {
        wrote('quiz.delete');
        removeQuestions(data.questions.filter((q) => q.quizId === where.id).map((q) => q.id));
        data.quizzes = data.quizzes.filter((q) => q.id !== where.id);
        dropSchedules((s) => s.quizId === where.id);
        // SetNull.
        for (const column of data.columns.filter((c) => c.quizId === where.id)) column.quizId = null;
      },
    },
    classGroup: {
      findMany: async ({ where }: { where: Where }) =>
        copy(
          data.classGroups
            .filter((g) => matches(g, where))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(({ id, name }) => ({ id, name })),
        ),
      count: async ({ where }: { where: Where }) => data.classGroups.filter((g) => matches(g, where)).length,
    },
    quizSchedule: {
      update: async ({ where, data: input }: any) => {
        wrote('quizSchedule.update');
        Object.assign(data.schedules.find((s) => scheduleId(s) === where.id) as FakeSchedule, input);
      },
      upsert: async ({ where, create, update }: any) => {
        wrote('quizSchedule.upsert');
        const found = data.schedules.find((s) => matches(s, where.quizId_classGroupId));
        if (found) Object.assign(found, update);
        else data.schedules.push({ ...create });
        return { id: scheduleId(found ?? create) };
      },
      deleteMany: async ({ where }: any) => {
        wrote('quizSchedule.deleteMany');
        dropSchedules((s) => matches(s, where));
      },
    },
    notification: {
      create: async ({ data: input }: any) => {
        wrote('notification.create');
        data.notifications.push({ id: `n${++next}`, read: false, ...copy(input) });
      },
      findFirst: async ({ where, select }: any) => {
        const found = data.notifications.find((n) => matches(n, where));
        return found ? project(found, select) : null;
      },
      createMany: async ({ data: input }: any) => {
        wrote('notification.createMany');
        for (const row of input) data.notifications.push({ id: `n${++next}`, read: false, ...copy(row) });
      },
      deleteMany: async ({ where }: any) => {
        wrote('notification.deleteMany');
        data.notifications = data.notifications.filter((n) => !matches(n, where));
      },
    },
    quizQuestion: {
      findFirst: async ({ where, select }: any) => {
        selects.push(select);
        const found = data.questions.find((q) => matches(q, where));
        const options = data.options.filter((o) => o.questionId === found?.id).sort(byPosition);
        return found ? project({ ...found, options }, select) : null;
      },
      findMany: async ({ where, select }: any) => {
        selects.push(select);
        return data.questions
          .filter((q) => matches(q, where))
          .sort(byPosition)
          .map((q) => ({ ...q, options: data.options.filter((o) => o.questionId === q.id).sort(byPosition) }))
          .map((q) => project(q, select));
      },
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
      updateMany: async ({ where, data: input }: any) => {
        wrote('quizQuestionOption.updateMany');
        for (const option of data.options.filter((o) => matches(o, where))) Object.assign(option, input);
      },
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
    selects,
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
        timeLimitMinutes: null,
        oneAtATime: false,
        showAnswers: true,
        sharedAt: null,
        counts: false,
        bucketId: null,
        periodId: null,
        ...quiz,
      });
    },
    seedSchedule(schedule: FakeSchedule) {
      data.schedules.push(schedule);
    },
    /** Extra time or another chance on the quiz’s schedule for a group. */
    seedExtension({ group = 'GA', ...extension }: Partial<FakeExtension> & { quizId: string; group?: string }) {
      const schedule = data.schedules.find((s) => s.quizId === extension.quizId && s.classGroupId === group);
      data.extensions.push({
        id: `x${++next}`,
        scheduleId: schedule ? scheduleId(schedule) : 'none',
        studentId: 's-sara',
        number: 1,
        closesAt: null,
        extraMinutes: 0,
        reason: 'Faltó',
        authorId: 'u-ana',
        createdAt: new Date('2027-01-10T12:00:00Z'),
        updatedAt: new Date('2027-01-10T12:00:00Z'),
        ...extension,
      });
    },
    /** An attempt at the quiz’s schedule for a group, in progress unless said otherwise. */
    seedAttempt({ group = 'GA', ...attempt }: Partial<FakeAttempt> & { quizId: string; group?: string }) {
      const schedule = data.schedules.find((s) => s.quizId === attempt.quizId && s.classGroupId === group);
      const startedAt = attempt.startedAt ?? new Date('2027-01-10T14:00:00Z');
      data.attempts.push({
        id: `at${++next}`,
        scheduleId: schedule ? scheduleId(schedule) : 'none',
        studentId: 's-sara',
        number: 1,
        startedAt,
        deadlineAt: new Date(startedAt.getTime() + 3_600_000),
        submittedAt: null,
        autoSubmitted: false,
        score: null,
        gradedAt: null,
        supersededAt: null,
        ...attempt,
      });
    },
    seedQuestion(question: FakeQuestion, options: Omit<FakeOption, 'questionId'>[] = []) {
      data.questions.push(question);
      data.options.push(...options.map((o) => ({ ...o, questionId: question.id })));
    },
  };
}
