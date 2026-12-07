import { AttendanceStatus, HabitValue } from '@generated/prisma';
import { StudentHomeService } from '../home/student-home.service';
import { habitLevel, pendingSummary, StudentSummaryService } from './student-summary.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../communication/channel-audience', () => ({ unreadChannelPostCount: jest.fn() }));

/**
 * PPL-002-S01: the profile's four stats (FR .3). The figures come from the home dashboards' own
 * computations; a teacher's cover only the courses they teach the student.
 */

// Monday 16 Nov 2026, in the II Trimestre.
const NOW = new Date('2026-11-16T14:15:00Z');
const PERIOD = { id: 'p2', name: 'II Trimestre', startDate: new Date('2026-09-01T05:00:00Z'), endDate: new Date('2026-11-27T05:00:00Z') };
const METRIC = { maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 };
const COURSES = [
  { id: 'c-math', name: 'Matemáticas', subject: { name: 'Matemáticas II' } },
  { id: 'c-sci', name: 'Ciencias', subject: { name: 'Ciencias Naturales' } },
];
const cell = (courseId: string, value: number) => ({
  studentId: 'st-1',
  score: value,
  grade: { courseId, periodId: 'p2', bucketId: 'b1', bucket: { weight: 1 } },
});
const SCORES = [cell('c-math', 4.6), cell('c-sci', 2)];
const ATTENDANCE = [
  { courseId: 'c-math', status: AttendanceStatus.PRESENT, count: 9 },
  { courseId: 'c-math', status: AttendanceStatus.LATE, count: 1 },
  { courseId: 'c-sci', status: AttendanceStatus.PRESENT, count: 5 },
  { courseId: 'c-sci', status: AttendanceStatus.ABSENT, count: 5 },
];
const work = (id: string, courseId: string, dueAt: string, requireSubmission = true) => ({
  date: new Date(dueAt),
  assignment: {
    id,
    title: `Tarea ${id}`,
    type: 'HOMEWORK',
    requireSubmission,
    course: { id: courseId, name: courseId, subject: { name: courseId } },
    submissions: [],
    grade: null,
  },
});
const DATES = [
  work('a1', 'c-math', '2026-11-18T12:00:00Z'),
  work('a2', 'c-sci', '2026-11-17T12:00:00Z'),
  work('a3', 'c-sci', '2026-11-14T12:00:00Z'), // overdue
];

type Where = { in?: string[] } | undefined;
const inScope = (where: Where, id: string) => !where?.in || where.in.includes(id);

function build() {
  const prisma = {
    student: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'st-1',
        firstName: 'Ana',
        organizationId: 'org-1',
        userId: 'u-ana',
        classGroup: { id: 'cg-1', name: '5A' },
        school: { id: 'school-1', currentYear: 2026, timezone: 'America/Panama' },
      }),
    },
    period: { findMany: jest.fn().mockResolvedValue([PERIOD]) },
    course: {
      findMany: jest.fn(async ({ where }: { where: { id?: Where } }) => COURSES.filter((c) => inScope(where.id, c.id))),
    },
    classGroup: { findUnique: jest.fn().mockResolvedValue({ studyPlan: { gradeMetric: METRIC } }) },
    studentGrade: {
      // The summary asks for no recent grades (`take: 0`).
      findMany: jest.fn(async ({ where, take }: { where: { grade: { courseId?: Where } }; take?: number }) =>
        take === 0 ? [] : SCORES.filter((s) => inScope(where.grade.courseId, s.grade.courseId)),
      ),
    },
    attendanceRecord: {
      groupBy: jest.fn(async ({ where }: { where: { attendanceSession: { courseId?: Where } } }) => {
        const counts = new Map<string, number>();
        for (const r of ATTENDANCE.filter((a) => inScope(where.attendanceSession.courseId, a.courseId))) {
          counts.set(r.status, (counts.get(r.status) ?? 0) + r.count);
        }
        return [...counts].map(([status, _all]) => ({ status, _count: { _all } }));
      }),
    },
    assignmentDate: { findMany: jest.fn().mockResolvedValue(DATES) },
    studentHabitEvaluation: {
      findMany: jest.fn(async ({ where }: { where: { habitEvaluation: { published?: boolean; teacher?: unknown } } }) => {
        const mark = (name: string, order: number, value: HabitValue) => ({ value, habitEvaluation: { habitMetric: { name, order } } });
        return where.habitEvaluation.teacher
          ? [mark('Orden', 1, HabitValue.S)] // the caller's own evaluation
          : [mark('Orden', 1, HabitValue.S), mark('Puntualidad', 2, HabitValue.R)];
      }),
    },
  };
  const home = new StudentHomeService(prisma as never, { now: () => NOW });
  return { service: new StudentSummaryService(prisma as never, home), prisma };
}

describe('StudentSummaryService (PPL-002-S01, FR .3)', () => {
  it('covers every course for a guardian, the student or an admin', async () => {
    const { service } = build();

    const summary = await service.summary('st-1', { sections: { grades: 'all' }, courseIds: [] }, 'u-parent');

    expect(summary.scope).toBe('all');
    expect(summary.period).toEqual({ id: 'p2', name: 'II Trimestre' });
    expect(summary.courses.map((c) => c.id)).toEqual(['c-math', 'c-sci']);
    // The home dashboards' one formula: mean of the course averages (4.6 and 2).
    expect(summary.average).toEqual({ value: 3.3, max: 5 });
    expect(summary.attendance).toEqual({ rate: 15 / 20, absences: 5, late: 1 });
    expect(summary.pending).toEqual({ total: 3, overdue: 1, nextDueAt: '2026-11-17T12:00:00.000Z' });
    expect(summary.habits).toEqual({ level: 'REGULAR', total: 2, satisfactory: 1, own: false });
  });

  it("limits a teacher's figures to the courses they teach the student", async () => {
    const { service, prisma } = build();

    const summary = await service.summary('st-1', { sections: { grades: 'own' }, courseIds: ['c-math'] }, 'u-teacher');

    expect(summary.scope).toBe('own');
    expect(summary.courses.map((c) => c.subjectName)).toEqual(['Matemáticas II']);
    expect(summary.average).toEqual({ value: 4.6, max: 5 });
    expect(summary.attendance).toEqual({ rate: 10 / 10, absences: 0, late: 1 });
    expect(summary.pending).toEqual({ total: 1, overdue: 0, nextDueAt: '2026-11-18T12:00:00.000Z' });
    // Their own evaluation, not the published one of all teachers.
    expect(summary.habits).toEqual({ level: 'SATISFACTORY', total: 1, satisfactory: 1, own: true });
    expect(prisma.studentHabitEvaluation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { studentId: 'st-1', habitEvaluation: { classGroupId: 'cg-1', periodId: 'p2', teacher: { userId: 'u-teacher' } } },
      }),
    );
  });

  it('gives a homeroom teacher with no course of their own the whole picture', async () => {
    const { service } = build();

    const summary = await service.summary('st-1', { sections: { grades: 'all' }, courseIds: [] }, 'u-homeroom');

    expect(summary.scope).toBe('all');
    expect(summary.courses).toHaveLength(2);
  });

  it('reads no figures for a row without grades (office staff)', async () => {
    const { service, prisma } = build();

    const summary = await service.summary('st-1', { sections: { grades: 'none' }, courseIds: [] }, 'u-sec');

    expect(summary).toEqual({ scope: 'none', period: null, courses: [], average: null, attendance: null, pending: null, habits: null });
    expect(prisma.student.findUnique).not.toHaveBeenCalled();
  });

  it('asks the database a constant number of questions however many courses there are', async () => {
    const { service, prisma } = build();

    await service.summary('st-1', { sections: { grades: 'all' }, courseIds: [] }, 'u-parent');

    const calls = Object.values(prisma).flatMap((model) => Object.values(model)).reduce((n, fn) => n + (fn as jest.Mock).mock.calls.length, 0);
    // student, periods, courses, group metric, scores, recent grades, attendance, habits, work.
    expect(calls).toBeLessThanOrEqual(10);
  });
});

describe('pendingSummary', () => {
  it('has no next date when nothing is left to fall due', () => {
    expect(pendingSummary({ timezone: 'UTC', today: '2026-11-16', classGroup: null, items: [] })).toEqual({
      total: 0,
      overdue: 0,
      nextDueAt: null,
    });
  });
});

describe('habitLevel', () => {
  it.each([
    [{ total: 0, satisfactory: 0, flagged: [] }, null],
    [{ total: 3, satisfactory: 3, flagged: [] }, 'SATISFACTORY'],
    [{ total: 3, satisfactory: 2, flagged: [{ name: 'a', value: 'R' as const }] }, 'REGULAR'],
    [{ total: 3, satisfactory: 1, flagged: [{ name: 'a', value: 'R' as const }, { name: 'b', value: 'X' as const }] }, 'ATTENTION'],
  ])('%j → %s', (habits, level) => {
    expect(habitLevel(habits)).toBe(level);
  });
});
