import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { resolveCourseColor } from '@/shared';
import { loadSchoolPeriods } from '../periods/school-periods';
import {
  ASSIGNMENT_NOT_FOUND,
  COURSE_NOT_FOUND,
  mondayOf,
  ParentCoursesService,
  PERIOD_NOT_FOUND,
  SUBMISSION_NOT_FOUND,
  WEEK_OUT_OF_YEAR,
} from './parent-courses.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../periods/school-periods', () => ({ loadSchoolPeriods: jest.fn() }));

/**
 * MOB-003-S04: a guardian's Cursos. Linked children only (BR-HOM-001.9), enrolled courses and
 * published grades only (BR-MOB-003.7), periods of the child's school year (BR-MOB-003.8).
 */
describe('ParentCoursesService (MOB-003-S04)', () => {
  const parent = { userId: 'user-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_GRADES'] };
  const decimal = (n: number) => ({ toNumber: () => n });
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  const periods = [
    { id: 'p1', year: 2026, name: 'I Trimestre', shortName: 'I', startDate: day('2026-02-01'), endDate: day('2026-05-15'), custom: false },
    { id: 'p2', year: 2026, name: 'II Trimestre', shortName: 'II', startDate: day('2026-06-01'), endDate: day('2026-12-15'), custom: false },
  ];
  const now = new Date('2026-11-16T14:00:00.000Z');
  const ctx = {
    organizationId: 'org-1',
    userId: null,
    student: { id: 'st-ana', firstName: 'Ana', classGroup: { id: 'cg', name: '7°A' }, school: { id: 'school-1', currentYear: 2026, timezone: 'UTC' } },
    local: { timezone: 'UTC', date: '2026-11-16', time: '14:00', weekday: 'MONDAY', weekStart: '2026-11-16', weekEnd: '2026-11-22' },
  };
  const linked = {
    id: 'st-ana',
    firstName: 'Ana',
    fatherName: 'Pérez',
    classGroup: { id: 'cg', name: '7°A' },
    school: { id: 'school-1', name: 'Colegio' },
  };
  const math = { id: 'c-math', name: 'Matemáticas', shortName: 'MAT', color: 'TEAL', icon: null, subject: { code: 'M1', name: 'Matemáticas II', icon: 'sigma' }, teacher: { firstName: 'Luis', fatherName: 'Herrera' } };
  const science = { id: 'c-sci', name: 'Ciencias', shortName: '', color: null, icon: null, subject: { code: 'CN', name: 'Ciencias Naturales', icon: null }, teacher: null };

  const score = (courseId: string, value: number, bucketId = 'b1', weight = 1) => ({
    studentId: 'st-ana',
    score: decimal(value),
    grade: { courseId, periodId: 'p2', bucketId, bucket: { weight: decimal(weight) } },
  });
  const assignment = (
    id: string,
    courseId: string,
    due: string,
    opts: { requireSubmission?: boolean; submitted?: boolean; graded?: number } = {},
  ) => ({
    date: new Date(due),
    assignment: {
      id,
      title: id,
      type: 'HOMEWORK',
      requireSubmission: opts.requireSubmission ?? true,
      course: { id: courseId, name: courseId, subject: { name: `Materia ${courseId}` } },
      submissions: opts.submitted ? [{ submittedAt: new Date('2026-11-10T10:00:00Z') }] : [],
      grade: opts.graded === undefined ? null : { published: true, studentGrades: [{ score: decimal(opts.graded), excused: false }] },
    },
  });

  function build(
    opts: { linked?: unknown; courses?: unknown[]; course?: unknown; scores?: unknown[]; work?: unknown[]; due?: unknown } = {},
  ) {
    (loadSchoolPeriods as jest.Mock).mockResolvedValue(periods);
    const prisma = {
      student: { findFirst: jest.fn().mockResolvedValue(opts.linked === undefined ? linked : opts.linked) },
      classGroup: {
        findUnique: jest.fn().mockResolvedValue({
          studyPlan: { gradeMetric: { maximum: decimal(5), minimumApproval: decimal(3), minimumExcellence: decimal(4.5) }, degree: null },
        }),
      },
      course: {
        findMany: jest.fn().mockResolvedValue(opts.courses ?? [math, science]),
        findFirst: jest.fn().mockResolvedValue(opts.course === undefined ? math : opts.course),
      },
      studentGrade: { findMany: jest.fn().mockResolvedValue(opts.scores ?? []) },
      assignmentDate: {
        findMany: jest.fn().mockResolvedValue(opts.work ?? []),
        findFirst: jest.fn().mockResolvedValue(opts.due ?? null),
      },
      classGroupWeeklySchedule: { findMany: jest.fn().mockResolvedValue([]) },
      grade: { findMany: jest.fn().mockResolvedValue([]) },
      attendanceRecord: { groupBy: jest.fn().mockResolvedValue([]) },
      directConversation: { count: jest.fn().mockResolvedValue(0) },
    };
    const studentHome = { contextForStudent: jest.fn().mockResolvedValue(ctx) };
    const clock = { now: () => now };
    const files = { downloadUrl: jest.fn(async (key: string) => `https://r2/${key}?signed`) };
    const avatars = { getAvatarUrl: jest.fn(async (key: string) => `https://r2/${key}?avatar`) };
    return {
      service: new ParentCoursesService(prisma as never, studentHome as never, clock, files as never, avatars as never),
      prisma,
      files,
      avatars,
    };
  }

  describe('courses (FR-MOB-003.9)', () => {
    it('lists the enrolled courses of the current period with averages, bands and work counts', async () => {
      const { service, prisma } = build({
        scores: [score('c-math', 4), score('c-math', 5, 'b2'), score('c-sci', 2)],
        work: [
          assignment('late', 'c-sci', '2026-11-10T12:00:00Z'),
          assignment('soon', 'c-sci', '2026-11-20T12:00:00Z'),
          assignment('done', 'c-math', '2026-11-12T12:00:00Z', { submitted: true }),
        ],
      });

      const res = await service.courses(parent, 'st-ana');

      expect(res.period).toEqual({ id: 'p2', name: 'II Trimestre', startDate: '2026-06-01', endDate: '2026-12-15' });
      expect(res.periods.map((p) => p.id)).toEqual(['p1', 'p2']);
      expect(res.scale).toEqual({ maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 });
      expect(res.student).toEqual({ id: 'st-ana', name: 'Ana Pérez', classGroup: { id: 'cg', name: '7°A' }, school: { id: 'school-1', name: 'Colegio' } });
      expect(res.courses).toEqual([
        { id: 'c-math', name: 'Matemáticas', subjectName: 'Matemáticas II', code: 'MAT', color: 'TEAL', icon: 'sigma', teacherName: 'Luis Herrera', average: 4.5, band: 'EXCELLENT', overdue: 0, pending: 0 },
        { id: 'c-sci', name: 'Ciencias', subjectName: 'Ciencias Naturales', code: 'CN', color: resolveCourseColor('c-sci', null), icon: 'book-open', teacherName: null, average: 2, band: 'BELOW', overdue: 1, pending: 1 },
      ]);
      expect(res.average).toBe(3.3); // (4.5 + 2) / 2, one decimal

      // Published grades of this period, enrolled courses, in the child's organization only.
      const gradeWhere = prisma.studentGrade.findMany.mock.calls[0][0].where;
      expect(gradeWhere).toMatchObject({
        studentId: 'st-ana',
        grade: { published: true, periodId: 'p2', courseId: { in: ['c-math', 'c-sci'] }, course: { organizationId: 'org-1' } },
      });
      expect(prisma.course.findMany.mock.calls[0][0].where).toMatchObject({ organizationId: 'org-1' });
      expect(prisma.assignmentDate.findMany.mock.calls[0][0].where).toMatchObject({
        classGroupId: 'cg',
        date: { gte: new Date('2026-06-01T00:00:00.000Z'), lt: new Date('2026-12-16T00:00:00.000Z') },
      });
    });

    it('reads another period of the school year when asked', async () => {
      const { service, prisma } = build();

      const res = await service.courses(parent, 'st-ana', 'p1');

      expect(res.period?.id).toBe('p1');
      expect(prisma.studentGrade.findMany.mock.calls[0][0].where.grade.periodId).toBe('p1');
    });

    it('has no averages or counts when the school has no periods', async () => {
      const { service, prisma } = build();
      (loadSchoolPeriods as jest.Mock).mockResolvedValue([]);

      const res = await service.courses(parent, 'st-ana');

      expect(res.period).toBeNull();
      expect(res.average).toBeNull();
      expect(res.courses.every((c) => c.average === null && c.overdue === 0)).toBe(true);
      expect(prisma.studentGrade.findMany).not.toHaveBeenCalled();
    });

    it('refuses a child who is not linked to the caller with 403', async () => {
      const { service, prisma } = build({ linked: null });

      await expect(service.courses(parent, 'st-other')).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.student.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'st-other', parents: { some: { userId: 'user-parent' } } } }),
      );
      expect(prisma.course.findMany).not.toHaveBeenCalled();
    });

    it('refuses a period outside the child’s school year with 404 (BR-MOB-003.8)', async () => {
      const { service } = build();

      await expect(service.courses(parent, 'st-ana', 'p-other-school')).rejects.toThrow(new NotFoundException(PERIOD_NOT_FOUND));
    });
  });

  describe('course (FR-MOB-003.13)', () => {
    it('returns the course’s figures, work, published grades and attendance for the period', async () => {
      const { service, prisma } = build({
        scores: [score('c-math', 4)],
        work: [
          assignment('late', 'c-math', '2026-11-10T12:00:00Z'),
          assignment('done', 'c-math', '2026-11-12T12:00:00Z', { submitted: true }),
          assignment('graded', 'c-math', '2026-11-05T12:00:00Z', { graded: 4.5 }),
          assignment('exam', 'c-math', '2026-11-18T12:00:00Z', { requireSubmission: false }),
        ],
      });
      prisma.classGroupWeeklySchedule.findMany.mockResolvedValue([
        { weekday: 'WEDNESDAY', startTime: '08:40', endTime: '09:20', location: 'Aula 12' },
        { weekday: 'MONDAY', startTime: '08:40', endTime: '09:20', location: 'Aula 12' },
      ]);
      prisma.grade.findMany.mockResolvedValue([
        { id: 'g2', title: 'Quiz', date: new Date('2026-11-12T00:00:00Z'), bucket: { name: 'Pruebas' }, studentGrades: [{ score: decimal(4), excused: false }] },
        { id: 'g1', title: 'Laboratorio', date: new Date('2026-11-05T00:00:00Z'), bucket: null, studentGrades: [] },
        { id: 'g0', title: 'Exposición', date: new Date('2026-11-01T00:00:00Z'), bucket: null, studentGrades: [{ score: null, excused: true }] },
      ]);
      prisma.attendanceRecord.groupBy.mockResolvedValue([
        { status: 'PRESENT', _count: { _all: 9 } },
        { status: 'ABSENT', _count: { _all: 1 } },
      ]);

      const res = await service.course(parent, 'st-ana', 'c-math');

      expect(res.course).toEqual({ id: 'c-math', name: 'Matemáticas', subjectName: 'Matemáticas II', code: 'MAT', color: 'TEAL', icon: 'sigma', teacherName: 'Luis Herrera' });
      expect(res.schedule.map((s) => s.weekday)).toEqual(['MONDAY', 'WEDNESDAY']);
      expect(res.average).toBe(4);
      expect(res.band).toBe('PASSING');
      expect(res.attendance).toEqual({ rate: 0.9, counts: { PRESENT: 9, ABSENT: 1 } });
      expect(res.work.map((w) => [w.assignmentId, w.status])).toEqual([
        ['late', 'VENCIDA'],
        ['done', 'ENTREGADO'],
        ['graded', 'CALIFICADA'],
        ['exam', 'PRESENCIAL'],
      ]);
      expect(res.submissions).toEqual({ handedIn: 2, total: 3 }); // the exam needs no submission
      expect(res.grades).toEqual([
        { id: 'g2', title: 'Quiz', date: '2026-11-12T00:00:00.000Z', bucket: 'Pruebas', score: 4, excused: false, band: 'PASSING' },
        { id: 'g1', title: 'Laboratorio', date: '2026-11-05T00:00:00.000Z', bucket: null, score: null, excused: false, band: null },
        { id: 'g0', title: 'Exposición', date: '2026-11-01T00:00:00.000Z', bucket: null, score: null, excused: true, band: null },
      ]);
      expect(prisma.grade.findMany.mock.calls[0][0].where).toEqual({ courseId: 'c-math', periodId: 'p2', published: true });
      // Attendance in this course, in the child's organization, up to today.
      expect(prisma.attendanceRecord.groupBy.mock.calls[0][0].where).toEqual({
        studentId: 'st-ana',
        attendanceSession: {
          organizationId: 'org-1',
          courseId: 'c-math',
          date: { gte: new Date('2026-06-01T00:00:00.000Z'), lte: new Date('2026-11-16T00:00:00.000Z') },
        },
      });
    });

    it('@FR-MOB-003.18 offers Escribir when the teacher accepts guardians’ messages', async () => {
      const { service, prisma } = build({ course: { ...math, teacher: { ...math.teacher, userId: 'user-luis', acceptsParentMessages: true } } });

      const res = await service.course(parent, 'st-ana', 'c-math');

      expect(res).toMatchObject({ teacherUserId: 'user-luis', canWrite: true });
      expect(prisma.directConversation.count).not.toHaveBeenCalled();
    });

    it('@FR-MOB-003.18 hides Escribir when the teacher opted out and there is no conversation yet (COM-004 BR .12)', async () => {
      const { service, prisma } = build({ course: { ...math, teacher: { ...math.teacher, userId: 'user-luis', acceptsParentMessages: false } } });

      const res = await service.course(parent, 'st-ana', 'c-math');

      expect(res).toMatchObject({ teacherUserId: 'user-luis', canWrite: false });
      expect(prisma.directConversation.count.mock.calls[0][0].where).toEqual({
        organizationId: 'org-1',
        staffUserId: 'user-luis',
        parentUserId: parent.userId,
        studentId: 'st-ana',
        messages: { some: {} },
      });
    });

    it('@FR-MOB-003.18 keeps Escribir for a conversation that already has messages', async () => {
      const { service, prisma } = build({ course: { ...math, teacher: { ...math.teacher, userId: 'user-luis', acceptsParentMessages: false } } });
      prisma.directConversation.count.mockResolvedValue(1);

      expect((await service.course(parent, 'st-ana', 'c-math')).canWrite).toBe(true);
    });

    it('@FR-MOB-003.18 has nobody to write to without a teacher account', async () => {
      const { service } = build({ course: { ...math, teacher: null } });

      expect(await service.course(parent, 'st-ana', 'c-math')).toMatchObject({ teacherUserId: null, canWrite: false });
    });

    describe('teacher photo (@FR-DSG-001.8)', () => {
      const withImage = (image: string | null) => ({ course: { ...math, teacher: { ...math.teacher, userId: 'user-luis', user: { image } } } });

      it('signs a stored photo key', async () => {
        const { service, avatars } = build(withImage('avatars/user-luis/1.png'));

        expect((await service.course(parent, 'st-ana', 'c-math')).teacherImageUrl).toBe('https://r2/avatars/user-luis/1.png?avatar');
        expect(avatars.getAvatarUrl).toHaveBeenCalledWith('avatars/user-luis/1.png');
      });

      it('passes an external URL through as it is', async () => {
        const { service, avatars } = build(withImage('https://lh3.example.com/me.jpg'));

        expect((await service.course(parent, 'st-ana', 'c-math')).teacherImageUrl).toBe('https://lh3.example.com/me.jpg');
        expect(avatars.getAvatarUrl).not.toHaveBeenCalled();
      });

      it('is null without a photo or without a teacher', async () => {
        expect((await build(withImage(null)).service.course(parent, 'st-ana', 'c-math')).teacherImageUrl).toBeNull();
        expect((await build({ course: { ...math, teacher: null } }).service.course(parent, 'st-ana', 'c-math')).teacherImageUrl).toBeNull();
      });
    });

    it('refuses a course the child is not enrolled in with 404 (BR-MOB-003.7)', async () => {
      const { service, prisma } = build({ course: null });

      await expect(service.course(parent, 'st-ana', 'c-8th')).rejects.toThrow(new NotFoundException(COURSE_NOT_FOUND));
      expect(prisma.course.findFirst.mock.calls[0][0].where).toMatchObject({ id: 'c-8th', organizationId: 'org-1' });
      expect(prisma.grade.findMany).not.toHaveBeenCalled();
    });

    it('refuses a child who is not linked to the caller with 403', async () => {
      const { service } = build({ linked: null });

      await expect(service.course(parent, 'st-other', 'c-math')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('assignment (FR-MOB-003.15, BR-MOB-003.11)', () => {
    const due = (opts: { submitted?: boolean; reviewed?: boolean; graded?: number; requireSubmission?: boolean; date?: string } = {}) => ({
      date: new Date(opts.date ?? '2026-11-19T12:00:00Z'),
      assignment: {
        id: 'a-1',
        title: 'Taller de fracciones',
        type: 'HOMEWORK',
        details: '<p>Resolver la guía.</p>',
        requireSubmission: opts.requireSubmission ?? true,
        course: { ...math, teacher: { ...math.teacher, userId: 'user-luis' } },
        submissions: opts.submitted
          ? [
              {
                submittedAt: new Date('2026-11-12T10:00:00Z'),
                reviewedAt: opts.reviewed ? new Date('2026-11-13T10:00:00Z') : null,
                file: { name: 'fracciones.pdf', storageKey: 'org-1/sub/fracciones.pdf' },
              },
            ]
          : [],
        grade: opts.graded === undefined ? null : { published: true, studentGrades: [{ score: decimal(opts.graded), excused: false }] },
      },
    });

    it('@FR-MOB-003.15 shows the assignment for the child: course, teacher, due date for the group, details and status', async () => {
      const { service, prisma } = build({ due: due() });
      const res = await service.assignment(parent, 'st-ana', 'a-1');

      expect(prisma.assignmentDate.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            assignmentId: 'a-1',
            classGroupId: 'cg',
            assignment: { course: expect.objectContaining({ organizationId: 'org-1', enrollments: expect.anything() }) },
          },
        }),
      );
      expect(res).toMatchObject({
        id: 'a-1',
        title: 'Taller de fracciones',
        details: '<p>Resolver la guía.</p>',
        dueAt: '2026-11-19T12:00:00.000Z',
        status: 'PENDIENTE',
        score: null,
        submission: null,
        teacherUserId: 'user-luis',
        course: { id: 'c-math', name: 'Matemáticas', teacherName: 'Luis Herrera' },
        student: { id: 'st-ana', name: 'Ana Pérez' },
      });
    });

    it('@FR-MOB-003.15 shows the child’s reviewed submission, and the published score', async () => {
      const { service } = build({ due: due({ submitted: true, reviewed: true, graded: 4.5 }) });
      const res = await service.assignment(parent, 'st-ana', 'a-1');
      expect(res.status).toBe('CALIFICADA');
      expect(res.score).toBe(4.5);
      expect(res.submission).toEqual({
        fileName: 'fracciones.pdf',
        submittedAt: '2026-11-12T10:00:00.000Z',
        reviewedAt: '2026-11-13T10:00:00.000Z',
      });
    });

    it('@FR-MOB-003.15 an assignment handed in class is Presencial; a missed one is Vencida', async () => {
      expect((await build({ due: due({ requireSubmission: false }) }).service.assignment(parent, 'st-ana', 'a-1')).status).toBe('PRESENCIAL');
      expect((await build({ due: due({ date: '2026-11-10T12:00:00Z' }) }).service.assignment(parent, 'st-ana', 'a-1')).status).toBe('VENCIDA');
    });

    it('@BR-MOB-003.11 404 for an assignment not due for the child’s group or course; 403 for a child who isn’t linked', async () => {
      await expect(build({ due: null }).service.assignment(parent, 'st-ana', 'a-x')).rejects.toEqual(new NotFoundException(ASSIGNMENT_NOT_FOUND));
      await expect(build({ linked: null, due: due() }).service.assignment(parent, 'st-ana', 'a-1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('@BR-MOB-003.11 the file link is for the child’s own submission only', async () => {
      const { service, prisma, files } = build({ due: due({ submitted: true }) });
      await expect(service.submissionFile(parent, 'st-ana', 'a-1')).resolves.toEqual({
        fileName: 'fracciones.pdf',
        downloadUrl: 'https://r2/org-1/sub/fracciones.pdf?signed',
      });
      // Only the child's submission is ever read.
      const select = prisma.assignmentDate.findFirst.mock.calls[0][0].select.assignment.select;
      expect(select.submissions.where).toEqual({ studentId: 'st-ana' });
      expect(files.downloadUrl).toHaveBeenCalledWith('org-1/sub/fracciones.pdf', 'fracciones.pdf');

      const none = build({ due: due() });
      await expect(none.service.submissionFile(parent, 'st-ana', 'a-1')).rejects.toEqual(new NotFoundException(SUBMISSION_NOT_FOUND));
      expect(none.files.downloadUrl).not.toHaveBeenCalled();
    });
  });
  describe('week (FR-MOB-003.16, BR-MOB-003.12)', () => {
    it('finds the Monday of any day', () => {
      expect(mondayOf('2026-11-16')).toBe('2026-11-16');
      expect(mondayOf('2026-11-22')).toBe('2026-11-16');
      expect(mondayOf('2026-11-19')).toBe('2026-11-16');
      expect(mondayOf('2026-11-01')).toBe('2026-10-26');
    });

    it('@FR-MOB-003.16 opens on the current week: its items with the course avatar, the last 7 days’ overdue first', async () => {
      const { service, prisma } = build({
        work: [
          assignment('late', 'c-sci', '2026-11-12T12:00:00Z'),
          assignment('handed', 'c-math', '2026-11-13T12:00:00Z', { submitted: true }),
          assignment('today', 'c-math', '2026-11-16T20:00:00Z'),
          assignment('friday', 'c-sci', '2026-11-20T12:00:00Z'),
        ],
      });

      const res = await service.week(parent, 'st-ana');

      expect(res).toMatchObject({ today: '2026-11-16', week: '2026-11-16', firstWeek: '2026-01-26', lastWeek: '2026-12-14' });
      expect(res.overdue.map((w) => w.assignmentId)).toEqual(['late']);
      expect(res.items.map((w) => [w.assignmentId, w.status])).toEqual([
        ['today', 'PENDIENTE'],
        ['friday', 'PENDIENTE'],
      ]);
      expect(res.items[0].course).toEqual({ id: 'c-math', name: 'Matemáticas', subjectName: 'Matemáticas II', code: 'MAT', color: 'TEAL', icon: 'sigma', teacherName: 'Luis Herrera' });
      const where = prisma.assignmentDate.findMany.mock.calls[0][0].where;
      expect(where.classGroupId).toBe('cg');
      expect(where.date).toEqual({ gte: new Date('2026-11-09T00:00:00.000Z'), lt: new Date('2026-11-23T00:00:00.000Z') });
      expect(where.assignment.courseId).toEqual({ in: ['c-math', 'c-sci'] });
    });

    it('@FR-MOB-003.16 another week has only its own items, without Vencidas', async () => {
      const { service, prisma } = build({ work: [assignment('next', 'c-math', '2026-11-25T12:00:00Z')] });

      const res = await service.week(parent, 'st-ana', '2026-11-26');

      expect(res.week).toBe('2026-11-23');
      expect(res.overdue).toEqual([]);
      expect(res.items.map((w) => w.assignmentId)).toEqual(['next']);
      expect(prisma.assignmentDate.findMany.mock.calls[0][0].where.date).toEqual({
        gte: new Date('2026-11-23T00:00:00.000Z'),
        lt: new Date('2026-11-30T00:00:00.000Z'),
      });
    });

    it('@BR-MOB-003.12 refuses a week outside the school year with 404, a malformed one with 400', async () => {
      const { service } = build();
      await expect(service.week(parent, 'st-ana', '2026-12-21')).rejects.toThrow(new NotFoundException(WEEK_OUT_OF_YEAR));
      await expect(service.week(parent, 'st-ana', '2026-01-25')).rejects.toThrow(new NotFoundException(WEEK_OUT_OF_YEAR));
      await expect(service.week(parent, 'st-ana', '2026-01-26')).resolves.toMatchObject({ week: '2026-01-26' });
      await expect(service.week(parent, 'st-ana', '2026-02-30')).rejects.toThrow(BadRequestException);
    });

    it('refuses a child who is not linked to the caller with 403', async () => {
      const { service } = build({ linked: null });
      await expect(service.week(parent, 'st-ana')).rejects.toThrow(ForbiddenException);
    });
  });
});
