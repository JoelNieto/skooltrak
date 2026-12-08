jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  OnboardingStep: { COMPLETED: 'COMPLETED' },
  sendUserInvitation: jest.fn(),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {}, PaginatedResponseDto: class {} }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({
  PrismaClient: class {},
  Prisma: {},
  EnrollmentSource: { PLAN: 'PLAN', MANUAL: 'MANUAL' },
  EnrollmentStatus: { ACTIVE: 'ACTIVE' },
}));
jest.mock('bcrypt', () => ({}));

import { Perm, PERMISSIONS_KEY } from '@/auth';
import { Reflector } from '@nestjs/core';
import { TeachersController } from './teachers.controller';
import { TEACHER_NO_ACCESS, TEACHER_ORG_DENIED, NO_OWN_TEACHER, TeachersService } from './teachers.service';
import { TeacherSummaryService, weeklyHours } from './teacher-summary.service';

/**
 * PPL-003-S05: `GET /teachers/:id/summary` and `GET /teachers/me/summary`. Access follows the profile's `stats`
 * section; each stat is one count or aggregate query and is `null` when it can't be computed.
 */

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const teachers = [
  { id: 'T1', organizationId: 'org-1', userId: 'u-teach' },
  { id: 'T9', organizationId: 'org-2', userId: 'u-other' },
];
const callers = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  manager: { userId: 'u-mgr', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] },
  self: { userId: 'u-teach', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  colleague: { userId: 'u-col', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  colleagueNoView: { userId: 'u-col', role: 'TEACHER', organizationId: 'org-1', permissions: [] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  student: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2' },
} satisfies Record<string, Caller>;

function access(caller: Caller) {
  const prisma = {
    teacher: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => teachers.find((t) => t.id === where.id) ?? null),
      findFirst: jest.fn(async ({ where }: { where: { userId: string; organizationId: string } }) =>
        teachers.find((t) => t.userId === where.userId && t.organizationId === where.organizationId) ?? null,
      ),
    },
  };
  return { service: new TeachersService(prisma as never, { user: caller } as never), user: caller as never, prisma };
}

describe('teacher summary — access per row', () => {
  it.each([
    ['an admin', callers.admin],
    ['a MANAGE_TEACHERS holder', callers.manager],
    ['the teacher themself', callers.self],
  ])('lets %s read it', async (_who, caller) => {
    const { service, user } = access(caller);
    await expect(service.summaryTarget(user, 'T1')).resolves.toEqual({ teacherId: 'T1', organizationId: 'org-1' });
  });

  it.each([
    ['a colleague', callers.colleague],
    ['a colleague without VIEW_TEACHERS', callers.colleagueNoView],
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('refuses %s with 403', async (_who, caller) => {
    const { service, user } = access(caller);
    await expect(service.summaryTarget(user, 'T1')).rejects.toMatchObject({ status: 403, message: expect.stringMatching(new RegExp(TEACHER_NO_ACCESS)) });
  });

  it('refuses another organization with 403, even an admin of it, and a teacher of another organization to ours', async () => {
    const a = access(callers.otherOrgAdmin);
    await expect(a.service.summaryTarget(a.user, 'T1')).rejects.toMatchObject({ status: 403, message: TEACHER_ORG_DENIED });
    const b = access(callers.admin);
    await expect(b.service.summaryTarget(b.user, 'T9')).rejects.toMatchObject({ status: 403, message: TEACHER_ORG_DENIED });
  });

  it('is 404 for a teacher that does not exist and 403 without a signed-in user', async () => {
    const a = access(callers.admin);
    await expect(a.service.summaryTarget(a.user, 'nope')).rejects.toMatchObject({ status: 404 });
    await expect(a.service.summaryTarget(undefined, 'T1')).rejects.toMatchObject({ status: 403 });
  });

  it('GET me/summary targets the caller\'s own teacher, whatever their role, and is 404 without one', async () => {
    const own = access({ ...callers.self, role: 'ORG_ADMIN' });
    await expect(own.service.summaryTargetOwn(own.user)).resolves.toEqual({ teacherId: 'T1', organizationId: 'org-1' });
    const none = access(callers.colleague);
    await expect(none.service.summaryTargetOwn(none.user)).rejects.toThrow(NO_OWN_TEACHER);
  });

  it('wires the routes: me/summary needs no permission, :id/summary needs VIEW_TEACHERS, both return the service result', async () => {
    const reflector = new Reflector();
    const perms = (fn: object) => reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [fn as never, TeachersController]);
    expect(perms(TeachersController.prototype.mySummary)).toEqual([]);
    expect(perms(TeachersController.prototype.summary)).toEqual([Perm.VIEW_TEACHERS]);

    const result = { weeklyHours: 22, courses: 3, homeroom: false, students: 90, toGrade: 9 };
    const summary = jest.fn(async () => result);
    const target = jest.fn(async () => ({ teacherId: 'T1', organizationId: 'org-1' }));
    const c = new TeachersController({ summaryTarget: target, summaryTargetOwn: target } as never, {} as never, { summary } as never);
    const req = { user: callers.admin } as never;
    await expect(c.summary(req, 'T1')).resolves.toBe(result);
    await expect(c.mySummary(req)).resolves.toBe(result);
    expect(summary).toHaveBeenCalledWith('T1', 'org-1');
  });

  it('does not reach the stats for a refused caller', async () => {
    const summary = jest.fn();
    const c = new TeachersController({ summaryTarget: jest.fn().mockRejectedValue(new Error('403')) } as never, {} as never, { summary } as never);
    await expect(c.summary({ user: callers.colleague } as never, 'T1')).rejects.toThrow('403');
    expect(summary).not.toHaveBeenCalled();
  });
});

type Block = { startTime: string; endTime: string; count: number };
function stats(over: { blocks?: Block[]; courses?: number; homeroom?: number; students?: number; assignments?: number; toGrade?: number } = {}) {
  const o = { blocks: [] as Block[], courses: 0, homeroom: 0, students: 0, assignments: 0, toGrade: 0, ...over };
  const prisma = {
    classGroupWeeklySchedule: {
      groupBy: jest.fn(async () => o.blocks.map((b) => ({ startTime: b.startTime, endTime: b.endTime, _count: { _all: b.count } }))),
    },
    course: { count: jest.fn(async () => o.courses) },
    classGroup: { count: jest.fn(async () => o.homeroom) },
    student: { count: jest.fn(async () => o.students) },
    assignment: { count: jest.fn(async () => o.assignments) },
    assignmentSubmission: { count: jest.fn(async () => o.toGrade) },
  };
  return { prisma, service: new TeacherSummaryService(prisma as never) };
}

describe('teacher summary — the four stats', () => {
  it('reads 22 hours, 3 courses, 90 students and 9 to grade', async () => {
    // 22 class hours: 20 blocks of 60 minutes plus 4 of 30.
    const { service } = stats({
      blocks: [
        { startTime: '07:00', endTime: '08:00', count: 20 },
        { startTime: '10:00', endTime: '10:30', count: 4 },
      ],
      courses: 3,
      students: 90,
      assignments: 12,
      toGrade: 9,
    });
    await expect(service.summary('T1', 'org-1')).resolves.toEqual({ weeklyHours: 22, courses: 3, homeroom: false, students: 90, toGrade: 9 });
  });

  it('sums hours from the schedule blocks, recess excluded, in the active schedule of the teacher\'s courses', async () => {
    const { service, prisma } = stats({ blocks: [{ startTime: '07:00', endTime: '07:45', count: 2 }] });
    expect((await service.summary('T1', 'org-1')).weeklyHours).toBe(1.5);
    expect(prisma.classGroupWeeklySchedule.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['startTime', 'endTime'],
        where: { recess: false, course: { organizationId: 'org-1', teacherId: 'T1' }, classGroup: { organizationId: 'org-1', active: true } },
      }),
    );
  });

  it('weeklyHours is null without blocks, and rounds to one decimal', () => {
    expect(weeklyHours([])).toBeNull();
    expect(weeklyHours([{ startTime: '07:00', endTime: '07:40', count: 1 }])).toBe(0.7);
  });

  it('counts active courses: of the teacher, in the organization, whose study plan has an active group', async () => {
    const { service, prisma } = stats({ courses: 2 });
    await service.summary('T1', 'org-1');
    expect(prisma.course.count).toHaveBeenCalledWith({
      where: { organizationId: 'org-1', teacherId: 'T1', studyPlan: { classGroups: { some: { active: true } } } },
    });
  });

  it('marks the homeroom teacher of an active group', async () => {
    const yes = stats({ homeroom: 1 });
    expect((await yes.service.summary('T1', 'org-1')).homeroom).toBe(true);
    expect(yes.prisma.classGroup.count).toHaveBeenCalledWith({ where: { organizationId: 'org-1', teacherId: 'T1', active: true } });
    expect((await stats({ homeroom: 0 }).service.summary('T1', 'org-1')).homeroom).toBe(false);
  });

  it('counts distinct students with one count over active enrollments of those courses', async () => {
    const { service, prisma } = stats({ courses: 2, students: 40 });
    expect((await service.summary('T1', 'org-1')).students).toBe(40);
    expect(prisma.student.count).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-1',
        enrollmentStatus: 'ACTIVE',
        courseEnrollments: {
          some: { excluded: false, course: { organizationId: 'org-1', teacherId: 'T1', studyPlan: { classGroups: { some: { active: true } } } } },
        },
      },
    });
  });

  it('counts submissions not yet reviewed, of assignments of the teacher\'s courses', async () => {
    const { service, prisma } = stats({ assignments: 3, toGrade: 9 });
    expect((await service.summary('T1', 'org-1')).toGrade).toBe(9);
    expect(prisma.assignmentSubmission.count).toHaveBeenCalledWith({
      where: { reviewedAt: null, assignment: { course: { organizationId: 'org-1', teacherId: 'T1' } } },
    });
  });

  it('keeps a real zero: assignments with nothing waiting is 0, not null', async () => {
    expect((await stats({ assignments: 3, toGrade: 0, courses: 1 }).service.summary('T1', 'org-1')).toGrade).toBe(0);
  });

  it('is null where nothing can be computed: no schedule, no active courses (students), no assignments', async () => {
    const { service } = stats({ students: 5, toGrade: 4 });
    await expect(service.summary('T1', 'org-1')).resolves.toEqual({ weeklyHours: null, courses: 0, homeroom: false, students: null, toGrade: null });
  });
});
