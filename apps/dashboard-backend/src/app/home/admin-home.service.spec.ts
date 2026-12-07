import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AttendanceStatus, WeekDay } from '@generated/prisma';
import { AdminHomeService } from './admin-home.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/** HOM-001-S08: admin attention tiles, period banner and KPIs (BR-HOM-001.10, .14, .15, .16). */
describe('AdminHomeService (HOM-001-S08)', () => {
  const ORG = 'org-1';
  const SCHOOL = 'school-1';
  const admin = { userId: 'user-admin', organizationId: ORG, role: 'ORG_ADMIN', permissions: [] as string[] };
  // Monday 16 Nov 2026, 09:15 in Panama.
  const NOW = new Date('2026-11-16T14:15:00Z');
  const decimal = (n: number) => ({ toNumber: () => n });
  const PERIOD = {
    id: 'p2',
    name: 'II Trimestre',
    startDate: new Date('2026-09-01T05:00:00Z'),
    endDate: new Date('2026-11-26T05:00:00Z'),
  };

  function build(o: Record<string, unknown> = {}) {
    const absent = (o['absent'] as string[] | undefined) ?? [];
    const exists = (step: string) => jest.fn().mockResolvedValue(absent.includes(step) ? null : { id: `${step}-1` });
    const prisma = {
      school: {
        findFirst: jest.fn().mockResolvedValue(
          o['school'] === undefined
            ? { id: SCHOOL, name: 'Colegio', currentYear: 2026, timezone: 'America/Panama', currencyCode: 'USD' }
            : o['school'],
        ),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ firstName: 'Ana', name: 'Ana Admin' }) },
      period: { findMany: jest.fn().mockResolvedValue(o['periods'] ?? [PERIOD]) },
      joinRequest: { findMany: jest.fn().mockResolvedValue(o['joinRequests'] ?? []) },
      classGroupWeeklySchedule: { findMany: jest.fn().mockResolvedValue(o['slots'] ?? []) },
      attendanceSession: { findMany: jest.fn().mockResolvedValue(o['sessions'] ?? []) },
      charge: {
        findMany: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve(where.dueDate.gte ? (o['monthCharges'] ?? []) : (o['overdueCharges'] ?? [])),
        ),
      },
      importJob: { count: jest.fn().mockResolvedValue(o['imports'] ?? 0) },
      studyPlan: { count: jest.fn().mockResolvedValue(o['plans'] ?? 0), findFirst: exists('studyPlan') },
      // BR-HOM-001.22 setup steps: present unless the case lists them in `absent`.
      degree: { findFirst: exists('degree') },
      classGroup: { findFirst: exists('classGroup') },
      teacher: { findFirst: exists('teacher') },
      // COM-004 FR .13: the school inbox's open conversations.
      directConversation: { findMany: jest.fn().mockResolvedValue(o['inbox'] ?? []) },
      course: {
        findMany: jest.fn().mockImplementation(({ select }) =>
          Promise.resolve(select._count ? (o['courseCounts'] ?? []) : (o['courseScales'] ?? [])),
        ),
        findFirst: exists('course'),
      },
      grade: { findMany: jest.fn().mockResolvedValue(o['grades'] ?? []) },
      student: { groupBy: jest.fn().mockResolvedValue(o['statuses'] ?? []), findFirst: exists('student') },
      attendanceRecord: {
        groupBy: jest.fn().mockImplementation(({ where }) => {
          const from = where.attendanceSession.date.gte.toISOString().slice(0, 10);
          return Promise.resolve(from === '2026-11-16' ? (o['today'] ?? []) : (o['lastWeek'] ?? []));
        }),
      },
      $queryRaw: jest.fn().mockResolvedValue(o['averages'] ?? []),
    };
    return { service: new AdminHomeService(prisma as never, { now: () => NOW }), prisma };
  }

  describe('attention (FR-HOM-001.24)', () => {
    it('counts every tile for the school', async () => {
      const { service, prisma } = build({
        joinRequests: [
          { requestedRole: 'TEACHER', createdAt: new Date('2026-11-13T10:00:00Z') },
          { requestedRole: 'TEACHER', createdAt: new Date('2026-11-15T10:00:00Z') },
          { requestedRole: 'PARENT', createdAt: new Date('2026-11-14T10:00:00Z') },
        ],
        slots: [
          { courseId: 'c1', classGroupId: 'g1', startTime: '08:00' },
          { courseId: 'c1', classGroupId: 'g1', startTime: '08:50' }, // same class twice today
          { courseId: 'c2', classGroupId: 'g1', startTime: '08:50' },
          { courseId: 'c3', classGroupId: 'g2', startTime: '07:40' },
        ],
        sessions: [{ courseId: 'c2', classGroupId: 'g1' }],
        overdueCharges: [
          // 285 − 85 = 200 owed, account A1
          { accountId: 'A1', netAmount: decimal(285), paidAmount: decimal(85), dueDate: new Date('2026-11-01'), cancelledAt: null },
          // sibling of s1: same family account
          { accountId: 'A1', netAmount: decimal(100), paidAmount: decimal(0), dueDate: new Date('2026-11-01'), cancelledAt: null },
          // another family
          { accountId: 'A2', netAmount: decimal(50), paidAmount: decimal(0), dueDate: new Date('2026-11-01'), cancelledAt: null },
          // fully paid → not overdue
          { accountId: 'A3', netAmount: decimal(70), paidAmount: decimal(70), dueDate: new Date('2026-11-01'), cancelledAt: null },
        ],
        imports: 1,
        plans: 3,
        // Unassigned and awaiting; unassigned after a staff answer; assigned and awaiting; assigned and answered.
        inbox: [
          { assigneeUserId: null, parentUserId: 'p1', messages: [{ senderId: 'p1' }] },
          { assigneeUserId: null, parentUserId: 'p2', messages: [{ senderId: 'staff' }] },
          { assigneeUserId: 'staff', parentUserId: 'p3', messages: [{ senderId: 'p3' }] },
          { assigneeUserId: 'staff', parentUserId: 'p4', messages: [{ senderId: 'staff' }] },
        ],
      });

      const { tiles, firstName } = await service.attention(admin, SCHOOL);

      expect(firstName).toBe('Ana');
      expect(tiles).toEqual({
        joinRequests: { total: 3, teachers: 2, parents: 1, others: 0, oldestAt: '2026-11-13T10:00:00.000Z' },
        missedAttendance: 2,
        missedAttendanceSince: '07:40',
        overdueCharges: { count: 3, amount: 350, families: 2 },
        failedImports: 1,
        plansWithoutScale: 3,
        inbox: { total: 3, unassigned: 2, awaitingAnswer: 2 },
      });
      // COM-004: only the school's own open inbox conversations.
      expect(prisma.directConversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { organizationId: ORG, schoolId: SCHOOL },
              { kind: 'SCHOOL_INBOX', status: 'OPEN', messages: { some: {} } },
            ],
          },
        }),
      );
      expect(prisma.classGroupWeeklySchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            weekday: WeekDay.MONDAY,
            recess: false,
            startTime: { lte: '09:15' },
            classGroup: { organizationId: ORG, schoolId: SCHOOL, active: true },
          },
        }),
      );
      expect(prisma.joinRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { schoolId: SCHOOL, status: 'PENDING', school: { organizationId: ORG } } }),
      );
    });

    it('has no missed-attendance start when every started class has a session', async () => {
      const { service } = build();

      expect((await service.attention(admin, SCHOOL)).tiles).toMatchObject({ missedAttendance: 0, missedAttendanceSince: null });
    });

    it('reports the setup steps still missing (BR-HOM-001.22)', async () => {
      const { service, prisma } = build({ absent: ['teacher', 'student'] });

      const { setup } = await service.attention(admin, SCHOOL);

      expect(setup).toEqual({ done: 4, total: 6, missing: ['teacher', 'student'] });
      // Scoped to the school and organization; the admin's own teacher record does not count.
      expect(prisma.student.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: ORG, schoolId: SCHOOL, enrollmentStatus: 'ACTIVE' } }),
      );
      expect(prisma.teacher.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: ORG, OR: [{ userId: null }, { userId: { not: admin.userId } }] } }),
      );
      expect(prisma.degree.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { schoolId: SCHOOL } }));
    });

    it('has a complete setup when every step exists', async () => {
      const { service } = build();

      expect((await service.attention(admin, SCHOOL)).setup).toEqual({ done: 6, total: 6, missing: [] });
    });

    it('names the running period close even when it is far away (FR-HOM-001.32)', async () => {
      const { service } = build({ periods: [{ ...PERIOD, endDate: new Date('2026-12-20T05:00:00Z') }] });

      expect((await service.attention(admin, SCHOOL)).nextPeriodClose).toEqual({ name: 'II Trimestre', endDate: '2026-12-20' });
    });

    it('has no next close once the period has ended', async () => {
      const { service } = build({ periods: [{ ...PERIOD, endDate: new Date('2026-11-10T05:00:00Z') }] });

      expect((await service.attention(admin, SCHOOL)).nextPeriodClose).toBeNull();
    });

    it('omits overdue charges without VIEW_FINANCIALS', async () => {
      const { service, prisma } = build();

      const { tiles } = await service.attention({ ...admin, role: 'COORDINATOR', permissions: ['VIEW_SCHOOL_DASHBOARD'] }, SCHOOL);

      expect(tiles.overdueCharges).toBeNull();
      expect(prisma.charge.findMany).not.toHaveBeenCalled();
    });

    it('shows the period banner with courses missing grades while the period closes within 14 days', async () => {
      const { service } = build({
        courseCounts: [
          { id: 'c1', _count: { enrollments: 3 } },
          { id: 'c2', _count: { enrollments: 2 } },
        ],
        grades: [
          { courseId: 'c1', _count: { studentGrades: 1 } },
          { courseId: 'c2', _count: { studentGrades: 2 } },
        ],
      });

      expect((await service.attention(admin, SCHOOL)).periodClose).toEqual({
        name: 'II Trimestre',
        endDate: '2026-11-26',
        daysLeft: 10,
        coursesWithMissingGrades: 1,
        totalCourses: 2,
      });
    });

    it('has no banner when the period ends later', async () => {
      const { service, prisma } = build({ periods: [{ ...PERIOD, endDate: new Date('2026-12-20T05:00:00Z') }] });

      expect((await service.attention(admin, SCHOOL)).periodClose).toBeNull();
      expect(prisma.grade.findMany).not.toHaveBeenCalled();
    });

    it('refuses a school of another organization and requires a schoolId', async () => {
      const { service, prisma } = build({ school: null });

      await expect(service.attention(admin, 'school-x')).rejects.toThrow(new ForbiddenException('School not in your organization'));
      expect(prisma.school.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'school-x', organizationId: ORG } }));
      await expect(service.attention(admin, undefined)).rejects.toThrow(BadRequestException);
      await expect(service.attention({ ...admin, organizationId: null }, SCHOOL)).rejects.toThrow(ForbiddenException);
      // Nothing about the setup of a foreign school is read.
      expect(prisma.student.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('kpis (FR-HOM-001.25)', () => {
    const metric = (minimumApproval: number, minimumExcellence: number) => ({
      studyPlan: { gradeMetric: { maximum: 5, minimumApproval, minimumExcellence } },
    });

    it('computes students, attendance today vs last week, collection and passing', async () => {
      const { service, prisma } = build({
        statuses: [
          { enrollmentStatus: 'ACTIVE', _count: { _all: 1248 } },
          { enrollmentStatus: 'CANDIDATE', _count: { _all: 12 } },
          { enrollmentStatus: 'RETIRED', _count: { _all: 40 } },
        ],
        today: [
          { status: AttendanceStatus.PRESENT, _count: { _all: 90 } },
          { status: AttendanceStatus.LATE, _count: { _all: 3 } },
          { status: AttendanceStatus.ABSENT, _count: { _all: 7 } },
        ],
        lastWeek: [{ status: AttendanceStatus.PRESENT, _count: { _all: 10 } }],
        monthCharges: [
          { netAmount: decimal(285), paidAmount: decimal(285) },
          { netAmount: decimal(285), paidAmount: decimal(300) }, // overpaid counts up to the charge
          { netAmount: decimal(430), paidAmount: decimal(0) },
        ],
        courseScales: [
          { id: 'c-math', ...metric(3, 4.5) },
          { id: 'c-art', studyPlan: { gradeMetric: null } },
        ],
        averages: [
          { studentId: 's1', courseId: 'c-math', average: 4.8 },
          { studentId: 's2', courseId: 'c-math', average: 2.4 },
          { studentId: 's3', courseId: 'c-math', average: { toString: () => '3.5' } },
          { studentId: 's4', courseId: 'c-art', average: 1 }, // no scale: not evaluated
          { studentId: 's5', courseId: 'c-math', average: null },
        ],
      });

      const kpis = await service.kpis(admin, SCHOOL);

      expect(kpis.students).toEqual({ active: 1248, candidates: 12 });
      expect(kpis.attendanceToday).toEqual({ rate: 0.93, absent: 7, late: 3, lastWeekRate: 1 });
      expect(kpis.collection).toEqual({ rate: 570 / 1000, collected: 570, billed: 1000 });
      expect(kpis.passing).toEqual({ evaluated: 3, rate: 2 / 3, belowPass: 1, allExcellent: 1 });
      expect(prisma.attendanceRecord.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            attendanceSession: {
              organizationId: ORG,
              classGroup: { schoolId: SCHOOL },
              date: { gte: new Date('2026-11-09T00:00:00Z'), lte: new Date('2026-11-15T00:00:00Z') },
            },
          },
        }),
      );
      expect(prisma.charge.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId: SCHOOL,
            cancelledAt: null,
            dueDate: { gte: new Date('2026-11-01T00:00:00Z'), lt: new Date('2026-12-01T00:00:00Z') },
          },
        }),
      );
    });

    it('has no passing figures without a period and no collection without VIEW_FINANCIALS', async () => {
      const { service, prisma } = build({ periods: [] });

      const kpis = await service.kpis({ ...admin, role: 'COORDINATOR', permissions: [] }, SCHOOL);

      expect(kpis.passing).toBeNull();
      expect(kpis.collection).toBeNull();
      expect(kpis.attendanceToday).toEqual({ rate: null, absent: 0, late: 0, lastWeekRate: null });
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('today (FR-HOM-001.35, BR-HOM-001.21)', () => {
    const slot = (courseId: string, classGroupId: string, startTime: string, endTime: string, recess = false) => ({
      courseId,
      classGroupId,
      startTime,
      endTime,
      recess,
    });
    // Monday, 09:15 in Panama: block 1 and 2 started, block 2 in progress, block 3 ahead.
    const DAY = [
      slot('c1', 'g1', '07:40', '08:25'),
      slot('c2', 'g2', '07:40', '08:30'),
      slot('r', 'g1', '08:30', '08:50', true),
      slot('c3', 'g1', '08:50', '09:35'),
      slot('c4', 'g2', '08:50', '09:35'),
      slot('c5', 'g1', '10:00', '10:45'),
    ];

    it('groups the day into numbered blocks, breaks and attendance totals', async () => {
      const { service, prisma } = build({
        slots: DAY,
        sessions: [
          { courseId: 'c1', classGroupId: 'g1' },
          { courseId: 'c2', classGroupId: 'g2' },
          { courseId: 'c3', classGroupId: 'g1' },
        ],
        today: [
          { status: AttendanceStatus.ABSENT, _count: { _all: 4 } },
          { status: AttendanceStatus.LATE, _count: { _all: 2 } },
          { status: AttendanceStatus.PRESENT, _count: { _all: 40 } },
        ],
      });

      const day = await service.today(admin, SCHOOL);

      expect(day).toEqual({
        date: '2026-11-16',
        now: '09:15',
        blocks: [
          { start: '07:40', end: '08:30', kind: 'class', label: 'Bloque 1', slots: 2, started: true, inProgress: false, missed: 0 },
          { start: '08:30', end: '08:50', kind: 'break', label: 'Recreo', slots: 0, started: true, inProgress: false, missed: 0 },
          { start: '08:50', end: '09:35', kind: 'class', label: 'Bloque 2', slots: 2, started: true, inProgress: true, missed: 1 },
          { start: '10:00', end: '10:45', kind: 'class', label: 'Bloque 3', slots: 1, started: false, inProgress: false, missed: 0 },
        ],
        totals: { slots: 5, taken: 3, absent: 4, late: 2 },
      });
      expect(prisma.classGroupWeeklySchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { weekday: WeekDay.MONDAY, classGroup: { organizationId: ORG, schoolId: SCHOOL, active: true } },
        }),
      );
      expect(prisma.attendanceSession.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: ORG, date: new Date('2026-11-16T00:00:00Z'), classGroup: { schoolId: SCHOOL } },
        }),
      );
    });

    it('counts missed classes with the same rule as the attention tile (BR-HOM-001.15)', async () => {
      const { service } = build({ slots: DAY.filter((s) => !s.recess && s.startTime <= '09:15') });

      const day = await service.today(admin, SCHOOL);
      const attention = await service.attention(admin, SCHOOL);

      expect(day.blocks.reduce((sum, b) => sum + b.missed, 0)).toBe(attention.tiles.missedAttendance);
    });

    it('reads the school day, not the UTC day, around midnight', async () => {
      // 01:30 UTC on Tuesday is still Monday 20:30 in Panama.
      const prisma = build({ slots: [slot('c1', 'g1', '19:00', '21:00')] }).prisma;
      const service = new AdminHomeService(prisma as never, { now: () => new Date('2026-11-17T01:30:00Z') });

      const day = await service.today(admin, SCHOOL);

      expect(day.date).toBe('2026-11-16');
      expect(day.now).toBe('20:30');
      expect(day.blocks).toEqual([
        { start: '19:00', end: '21:00', kind: 'class', label: 'Bloque 1', slots: 1, started: true, inProgress: true, missed: 1 },
      ]);
      expect(prisma.classGroupWeeklySchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ weekday: WeekDay.MONDAY }) }),
      );
    });

    it('has no blocks on a day without schedule rows', async () => {
      const { service } = build();

      expect(await service.today(admin, SCHOOL)).toEqual({
        date: '2026-11-16',
        now: '09:15',
        blocks: [],
        totals: { slots: 0, taken: 0, absent: 0, late: 0 },
      });
    });

    it('refuses a school of another organization and requires a schoolId', async () => {
      const { service, prisma } = build({ school: null });

      await expect(service.today(admin, 'school-x')).rejects.toThrow(new ForbiddenException('School not in your organization'));
      expect(prisma.school.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'school-x', organizationId: ORG } }));
      await expect(service.today(admin, undefined)).rejects.toThrow(BadRequestException);
      await expect(service.today({ ...admin, organizationId: null }, SCHOOL)).rejects.toThrow(ForbiddenException);
      expect(prisma.classGroupWeeklySchedule.findMany).not.toHaveBeenCalled();
      expect(prisma.attendanceRecord.groupBy).not.toHaveBeenCalled();
    });
  });
});
