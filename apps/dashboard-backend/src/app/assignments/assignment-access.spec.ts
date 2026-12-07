import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse. The
// controller only needs the guards, decorators and Perm enum, so serve those from source.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./assignments.service', () => ({ AssignmentsService: class {} }));

import { Perm, PERMISSIONS_KEY, PermissionsGuard } from '@/auth';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AssignmentAccessService,
  GROUP_MISMATCH,
  groupFilter,
  MOVE_DENIED,
  READ_DENIED,
  TEACHER_MISMATCH,
  WRITE_DENIED,
} from './assignment-access.service';
import { AssignmentsController } from './assignments.controller';

/**
 * Assignment endpoints check permission, organization and ownership. Runs the real controller and
 * AssignmentAccessService against an in-memory stand-in for the Prisma queries they make.
 */

// ── Fixture ────────────────────────────────────────────────────────────────────────────────────
// Org 1: school SCH1, course C1 taught by teacher-1. Groups G1 and G2 in SCH1. S1 (G1, parent
// u-parent) and S3 (G2) are enrolled in C1. Org 2: school SCH9, course C9, group G9, student S9.
const courses = [
  { id: 'C1', organizationId: 'org-1', schoolId: 'SCH1', teacherId: 'teacher-1' },
  { id: 'C9', organizationId: 'org-2', schoolId: 'SCH9', teacherId: 'teacher-9' },
  { id: 'C2', organizationId: 'org-1', schoolId: 'SCH2', teacherId: 'teacher-1' },
];
const schools = [
  { id: 'SCH1', organizationId: 'org-1' },
  { id: 'SCH9', organizationId: 'org-2' },
  { id: 'SCH2', organizationId: 'org-1' },
];
const teachers = [
  { id: 'teacher-1', userId: 'u-teacher', organizationId: 'org-1' },
  { id: 'teacher-2', userId: 'u-teacher2', organizationId: 'org-1' },
  { id: 'teacher-9', userId: 'u-teacher9', organizationId: 'org-2' },
];
const classGroups = [
  { id: 'G1', organizationId: 'org-1', schoolId: 'SCH1' },
  { id: 'G2', organizationId: 'org-1', schoolId: 'SCH1' },
  { id: 'G9', organizationId: 'org-2', schoolId: 'SCH9' },
];
const students = [
  { id: 'S1', userId: 'u-s1', organizationId: 'org-1', schoolId: 'SCH1', classGroupId: 'G1', courseIds: ['C1'], parentUserIds: ['u-parent'] },
  { id: 'S3', userId: 'u-s3', organizationId: 'org-1', schoolId: 'SCH1', classGroupId: 'G2', courseIds: ['C1'], parentUserIds: [] },
  { id: 'S4', userId: 'u-s4', organizationId: 'org-1', schoolId: 'SCH1', classGroupId: 'G2', courseIds: [], parentUserIds: [] },
  { id: 'S9', userId: 'u-s9', organizationId: 'org-2', schoolId: 'SCH9', classGroupId: 'G9', courseIds: ['C9'], parentUserIds: [] },
];
// MAT7-12 exists in SCH1, in SCH2 (same organization) and in SCH9 (another organization).
const assignments = [
  { id: 'A1', courseId: 'C1', schoolId: 'SCH1', key: 'MAT7-12' },
  { id: 'A3', courseId: 'C1', schoolId: 'SCH1', key: 'MAT7-13' },
  { id: 'A2', courseId: 'C2', schoolId: 'SCH2', key: 'MAT7-12' },
  { id: 'A9', courseId: 'C9', schoolId: 'SCH9', key: 'MAT7-12' },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function studentMatches(s: (typeof students)[number], where: any): boolean {
  if (where.userId && s.userId !== where.userId) return false;
  if (where.organizationId && s.organizationId !== where.organizationId) return false;
  if (where.schoolId && s.schoolId !== where.schoolId) return false;
  if (where.parents?.some?.userId && !s.parentUserIds.includes(where.parents.some.userId)) return false;
  const courseId = where.courseEnrollments?.some?.courseId;
  if (courseId && !s.courseIds.includes(courseId)) return false;
  return true;
}

function fakePrisma() {
  return {
    course: { findUnique: async ({ where }: { where: { id: string } }) => courses.find((c) => c.id === where.id) ?? null },
    school: { findUnique: async ({ where }: { where: { id: string } }) => schools.find((s) => s.id === where.id) ?? null },
    assignment: {
      findUnique: async ({ where }: { where: { id: string } }) => assignments.find((a) => a.id === where.id) ?? null,
      findMany: async ({ where }: { where: { key: string; school: { organizationId: { in: string[] } } } }) =>
        assignments.filter(
          (a) =>
            a.key === where.key &&
            where.school.organizationId.in.includes(schools.find((sc) => sc.id === a.schoolId)!.organizationId),
        ),
    },
    teacher: {
      findFirst: async ({ where }: { where: { userId: string; organizationId: string } }) =>
        teachers.find((t) => t.userId === where.userId && t.organizationId === where.organizationId) ?? null,
      count: async ({ where }: { where: { id: string; organizationId: string } }) =>
        teachers.filter((t) => t.id === where.id && t.organizationId === where.organizationId).length,
    },
    classGroup: {
      count: async ({ where }: { where: { id: { in: string[] }; organizationId: string; schoolId: string } }) =>
        classGroups.filter(
          (g) => where.id.in.includes(g.id) && g.organizationId === where.organizationId && g.schoolId === where.schoolId,
        ).length,
    },
    student: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      findMany: async ({ where }: { where: any }) =>
        students
          .filter((s) => studentMatches(s, where))
          .map((s) => ({ classGroupId: s.classGroupId, organizationId: s.organizationId })),
    },
  };
}

const user = (userId: string, role: string, organizationId: string | null = 'org-1') =>
  ({ userId, role, organizationId, permissions: [] }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const otherAdmin = user('u-admin9', 'ORG_ADMIN', 'org-2');
const teacher = user('u-teacher', 'TEACHER');
const colleague = user('u-teacher2', 'TEACHER');
const s1 = user('u-s1', 'STUDENT');
const outsider = user('u-s4', 'STUDENT');
const parent = user('u-parent', 'PARENT', null);
const req = (u: unknown) => ({ user: u }) as never;
const range = ['2026-01-01', '2026-12-31'] as const;

describe('Assignment access', () => {
  let access: AssignmentAccessService;
  let service: Record<string, jest.Mock>;
  let controller: AssignmentsController;

  beforeEach(() => {
    access = new AssignmentAccessService(fakePrisma() as never);
    service = {
      create: jest.fn(async () => ({})),
      findAll: jest.fn(async () => []),
      findAssignmentBySchoolId: jest.fn(async () => []),
      findAssignmentByCourseId: jest.fn(async () => []),
      findAssignmentDatesBySchoolId: jest.fn(async () => []),
      findAssignmentDatesByCourseId: jest.fn(async () => []),
      findOne: jest.fn(async (id: string) => ({ id })),
      update: jest.fn(async () => ({})),
      remove: jest.fn(async () => ({})),
    };
    controller = new AssignmentsController(service as never, access, { mentionable: jest.fn(async () => []) } as never);
  });

  it('needs VIEW_ASSIGNMENTS to read and MANAGE_ASSIGNMENTS to write', () => {
    const perms = (handler?: object) =>
      Reflect.getMetadata(PERMISSIONS_KEY, handler ?? AssignmentsController) as Perm[] | undefined;
    expect(perms()).toEqual([Perm.VIEW_ASSIGNMENTS]);
    for (const write of [controller.create, controller.update, controller.remove, controller.findAll]) {
      expect(perms(write)).toEqual([Perm.MANAGE_ASSIGNMENTS]);
    }
  });

  it('GET mentionable needs VIEW_ASSIGNMENTS (class level): STAFF without it gets 403 @FR-ACA-003.8', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, controller.mentionable)).toBeUndefined();
    const guard = new PermissionsGuard(new Reflector());
    const context = (u: object) =>
      ({
        getType: () => 'http',
        getHandler: () => controller.mentionable,
        getClass: () => AssignmentsController,
        switchToHttp: () => ({ getRequest: () => ({ user: u }) }),
      }) as unknown as ExecutionContext;
    const staff = { userId: 'u-staff', role: 'STAFF', organizationId: 'org-1', permissions: ['COMMUNICATION_INBOX'] };
    expect(() => guard.canActivate(context(staff))).toThrow(ForbiddenException);
    for (const role of ['TEACHER', 'STUDENT', 'PARENT']) {
      expect(guard.canActivate(context({ ...staff, role, permissions: [Perm.VIEW_ASSIGNMENTS] }))).toBe(true);
    }
  });

  describe('writes', () => {
    const input = { courseId: 'C1', schoolId: 'SCH9', teacherId: 'teacher-1', groupDates: [{ classGroupId: 'G1' }] };

    it("lets the course's teacher and its organization's admins create, taking the school from the course", async () => {
      await controller.create(req(teacher), input as never);
      await controller.create(req(admin), input as never);
      expect(service.create).toHaveBeenCalledTimes(2);
      expect(service.create).toHaveBeenCalledWith(input, 'SCH1');
    });

    it('refuses another teacher, another organization\'s admin, students and parents', async () => {
      for (const u of [colleague, otherAdmin, s1, parent]) {
        await expect(controller.create(req(u), input as never)).rejects.toThrow(new ForbiddenException(WRITE_DENIED));
        await expect(controller.update(req(u), { id: 'A1', title: 'x' } as never)).rejects.toThrow(
          new ForbiddenException(WRITE_DENIED),
        );
        await expect(controller.remove(req(u), 'A1')).rejects.toThrow(new ForbiddenException(WRITE_DENIED));
      }
      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });

    it("refuses another organization's group or teacher", async () => {
      await expect(
        controller.create(req(teacher), { ...input, groupDates: [{ classGroupId: 'G9' }] } as never),
      ).rejects.toThrow(new BadRequestException(GROUP_MISMATCH));
      await expect(controller.create(req(teacher), { ...input, teacherId: 'teacher-9' } as never)).rejects.toThrow(
        new BadRequestException(TEACHER_MISMATCH),
      );
    });

    it('refuses moving an assignment to another course or school', async () => {
      await expect(controller.update(req(admin), { id: 'A1', courseId: 'C9' } as never)).rejects.toThrow(
        new BadRequestException(MOVE_DENIED),
      );
      await expect(controller.update(req(admin), { id: 'A1', schoolId: 'SCH9' } as never)).rejects.toThrow(
        new BadRequestException(MOVE_DENIED),
      );
      await controller.update(req(teacher), { id: 'A1', courseId: 'C1', title: 'Nuevo' } as never);
      expect(service.update).toHaveBeenCalledTimes(1);
    });

    it("lists only the caller's organization", async () => {
      await controller.findAll(req(admin));
      expect(service.findAll).toHaveBeenCalledWith('org-1', undefined);
      await controller.findAll(req(admin), 'mat7');
      expect(service.findAll).toHaveBeenLastCalledWith('org-1', 'mat7');
    });
  });

  describe('reads', () => {
    it("shows staff of the organization every group's dates, or the one they pick", async () => {
      for (const u of [admin, teacher, colleague]) {
        await controller.findAssignmentDatesBySchoolId(req(u), 'SCH1', ...range);
        await controller.findAssignmentDatesByCourseId(req(u), 'C1', ...range, 'G2');
      }
      expect(service.findAssignmentDatesBySchoolId).toHaveBeenCalledWith('SCH1', expect.any(Date), expect.any(Date), undefined);
      expect(service.findAssignmentDatesByCourseId).toHaveBeenCalledWith('C1', expect.any(Date), expect.any(Date), ['G2']);
    });

    it('limits a student and a parent to their own groups', async () => {
      await controller.findAssignmentDatesBySchoolId(req(s1), 'SCH1', ...range);
      await controller.findAssignmentDatesByCourseId(req(parent), 'C1', ...range);
      await controller.findOne(req(s1), 'A1');
      expect(service.findAssignmentDatesBySchoolId).toHaveBeenCalledWith('SCH1', expect.any(Date), expect.any(Date), ['G1']);
      expect(service.findAssignmentDatesByCourseId).toHaveBeenCalledWith('C1', expect.any(Date), expect.any(Date), ['G1']);
      expect(service.findOne).toHaveBeenCalledWith('A1', ['G1']);
    });

    it("refuses a student asking for another group's dates", async () => {
      await expect(controller.findAssignmentDatesByCourseId(req(s1), 'C1', ...range, 'G2')).rejects.toThrow(
        new ForbiddenException(READ_DENIED),
      );
    });

    it('refuses other organizations and callers with no student in the course', async () => {
      await expect(controller.findOne(req(teacher), 'A9')).rejects.toThrow(new ForbiddenException(READ_DENIED));
      await expect(controller.findAssignmentDatesBySchoolId(req(admin), 'SCH9', ...range)).rejects.toThrow(
        new ForbiddenException(READ_DENIED),
      );
      await expect(controller.findAssignmentByCourseId(req(s1), 'C9', ...range)).rejects.toThrow(
        new ForbiddenException(READ_DENIED),
      );
      await expect(controller.findOne(req(user('u-nobody', 'PARENT', null)), 'A1')).rejects.toThrow(
        new ForbiddenException(READ_DENIED),
      );
    });
  });

  describe('by key (ACA-003)', () => {
    const NOT_FOUND = new NotFoundException('Asignación no encontrada');

    it('opens an assignment case-insensitively, as GET :id would (staff, student, parent) @FR-ACA-003.3', async () => {
      await expect(controller.findByKey(req(teacher), 'mat7-12', 'SCH1')).resolves.toEqual({ id: 'A1' });
      expect(service.findOne).toHaveBeenLastCalledWith('A1', undefined);
      await controller.findByKey(req(s1), 'mat7-12', 'SCH1');
      expect(service.findOne).toHaveBeenLastCalledWith('A1', ['G1']);
      await controller.findByKey(req(parent), 'Mat7-12', 'SCH1');
      expect(service.findOne).toHaveBeenLastCalledWith('A1', ['G1']);
    });

    it("uses the caller's only match when no school is given, and 404s when there are two @FR-ACA-003.3", async () => {
      await expect(controller.findByKey(req(s1), 'MAT7-13')).resolves.toEqual({ id: 'A3' });
      await expect(controller.findByKey(req(teacher), 'MAT7-12')).rejects.toThrow(NOT_FOUND);
      await expect(controller.findByKey(req(teacher), 'MAT7-12', 'SCH2')).resolves.toEqual({ id: 'A2' });
      await expect(controller.findByKey(req(teacher), 'MAT7-99')).rejects.toThrow(NOT_FOUND);
    });

    it('falls back to the only match when the given school has no such key', async () => {
      await expect(controller.findByKey(req(s1), 'MAT7-13', 'SCH2')).resolves.toEqual({ id: 'A3' });
    });

    it('answers 404, not 403, to a student outside the course groups @FR-ACA-003.3', async () => {
      await expect(controller.findByKey(req(outsider), 'MAT7-12', 'SCH1')).rejects.toThrow(NOT_FOUND);
      await expect(controller.findByKey(req(outsider), 'MAT7-13')).rejects.toThrow(NOT_FOUND);
      await expect(controller.findByKey(req(user('u-nobody', 'PARENT', null)), 'MAT7-13')).rejects.toThrow(NOT_FOUND);
    });

    it("never resolves another organization's key, even with its school id @FR-ACA-003.3", async () => {
      // org-2's own admin sees their MAT7-12, but is refused ours.
      await expect(controller.findByKey(req(otherAdmin), 'MAT7-12')).resolves.toEqual({ id: 'A9' });
      await expect(controller.findByKey(req(otherAdmin), 'MAT7-12', 'SCH1')).rejects.toThrow(NOT_FOUND);
      await expect(controller.findByKey(req(otherAdmin), 'MAT7-13')).rejects.toThrow(NOT_FOUND);
      await expect(controller.findByKey(req(user('u-t9', 'TEACHER', 'org-2')), 'MAT7-12', 'SCH1')).rejects.toThrow(NOT_FOUND);
      await expect(controller.findByKey(req(s1), 'MAT7-12', 'SCH9')).rejects.toThrow(NOT_FOUND);
    });

    it('is guarded by VIEW_ASSIGNMENTS only', () => {
      const method = AssignmentsController.prototype.findByKey;
      expect(Reflect.getMetadata(PERMISSIONS_KEY, method)).toBeUndefined();
      expect(Reflect.getMetadata(PERMISSIONS_KEY, AssignmentsController)).toEqual([Perm.VIEW_ASSIGNMENTS]);
    });
  });

  it('groupFilter keeps the requested group within the scope', () => {
    expect(groupFilter(null)).toBeUndefined();
    expect(groupFilter(null, 'G2')).toEqual(['G2']);
    expect(groupFilter(['G1'])).toEqual(['G1']);
    expect(() => groupFilter(['G1'], 'G2')).toThrow(ForbiddenException);
  });
});
