// Serve the auth guards/decorators from source and stub the heavy collaborators of the students module.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  AuthService: class {},
  OnboardingStep: {},
  sendUserInvitation: jest.fn(),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {}, PaginatedResponseDto: class {} }));
jest.mock('@/shared', () => ({ TransformDateToNoon: () => () => undefined }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {} }));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));

import { Perm } from '@/auth';
import { StudentsService } from './students.service';

/**
 * PPL-002-S06 (FR .9): the Familia section lists a household's other students only when the caller could open that
 * student's profile (PPL-001 BR .2). `householdStudents` is the batch equivalent of `resolveAccess`; this suite
 * checks it row by row, and against `resolveAccess` itself, so the two cannot drift apart.
 */

// Household H1 of org-1 holds Ana (viewed), Luis (school B), Eva (no group) and Zoe (another organization's row, never listed).
interface Row {
  id: string;
  firstName: string;
  fatherName: string;
  householdId: string;
  organizationId: string;
  userId: string | null;
  school: { id: string; name: string };
  classGroup: { id: string; name: string; teacher: { userId: string } | null } | null;
  /** Guardian user ids. */
  guardians: string[];
}
const SCHOOL_A = { id: 'SA', name: 'Colegio A' };
const SCHOOL_B = { id: 'SB', name: 'Colegio B' };
const STUDENTS: Row[] = [
  { id: 'ana', firstName: 'Ana', fatherName: 'Castillo', householdId: 'H1', organizationId: 'org-1', userId: 'u-ana', school: SCHOOL_A, classGroup: { id: 'GA', name: '5A', teacher: { userId: 'u-homeroom-a' } }, guardians: ['u-mom', 'u-dad'] },
  { id: 'luis', firstName: 'Luis', fatherName: 'Castillo', householdId: 'H1', organizationId: 'org-1', userId: 'u-luis', school: SCHOOL_B, classGroup: { id: 'GB', name: '2B', teacher: { userId: 'u-homeroom-b' } }, guardians: ['u-mom'] },
  { id: 'eva', firstName: 'Eva', fatherName: 'Castillo', householdId: 'H1', organizationId: 'org-1', userId: null, school: SCHOOL_B, classGroup: null, guardians: [] },
  { id: 'zoe', firstName: 'Zoe', fatherName: 'Castillo', householdId: 'H1', organizationId: 'org-2', userId: null, school: SCHOOL_A, classGroup: null, guardians: ['u-mom'] },
];
/** Active course enrollments: u-math teaches Luis; nobody teaches Eva. */
const TAUGHT: Record<string, string[]> = { 'u-math': ['luis'] };

function fakePrisma() {
  const prisma = {
    student: {
      findMany: jest.fn(async ({ where, select }: { where: { householdId: string; organizationId: string; id?: { not: string } }; select: any }) =>
        // `orderBy: firstName, fatherName`, as the query asks.
        [...STUDENTS]
          .sort((a, b) => a.firstName.localeCompare(b.firstName))
          .filter((s) => s.householdId === where.householdId && s.organizationId === where.organizationId && s.id !== where.id?.not)
          .map((s) => ({
          ...s,
          parents: s.guardians.filter((g) => g === select.parents.where.userId).map((g) => ({ id: `p-${g}` })),
        })),
      ),
      // `resolveAccess`
      findUnique: jest.fn(async ({ where, select }: { where: { id: string }; select: any }) => {
        const s = STUDENTS.find((r) => r.id === where.id);
        return s && { ...s, parents: s.guardians.filter((g) => g === select.parents.where.userId).map((g) => ({ id: `p-${g}` })) };
      }),
    },
    courseEnrollment: {
      findMany: jest.fn(async ({ where }: { where: { studentId: string | { in: string[] }; course: { teacher: { userId: string } } } }) => {
        const ids = typeof where.studentId === 'string' ? [where.studentId] : where.studentId.in;
        return ids.filter((id) => TAUGHT[where.course.teacher.userId]?.includes(id)).map((studentId) => ({ studentId, courseId: `c-${studentId}` }));
      }),
    },
  };
  return prisma;
}

type Caller = { userId: string; role: string; organizationId: string; permissions?: string[] };
const callers: Record<string, { user: Caller; siblings: string[] }> = {
  admin: { user: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' }, siblings: ['eva', 'luis'] },
  staff: { user: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] }, siblings: ['eva', 'luis'] },
  'a guardian of Ana and Luis': { user: { userId: 'u-mom', role: 'PARENT', organizationId: 'org-1' }, siblings: ['luis'] },
  'a guardian of Ana only': { user: { userId: 'u-dad', role: 'PARENT', organizationId: 'org-1' }, siblings: [] },
  'the student Ana': { user: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1' }, siblings: [] },
  'a teacher of Luis': { user: { userId: 'u-math', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] }, siblings: ['luis'] },
  "Luis's homeroom teacher": { user: { userId: 'u-homeroom-b', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] }, siblings: ['luis'] },
  "Ana's homeroom teacher (not a teacher of her siblings)": { user: { userId: 'u-homeroom-a', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] }, siblings: [] },
  'an unrelated teacher': { user: { userId: 'u-other', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] }, siblings: [] },
  'the seeded STAFF role without MANAGE_STUDENTS': { user: { userId: 'u-staff', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] }, siblings: [] },
  'an admin of another organization': { user: { userId: 'u-admin-2', role: 'ORG_ADMIN', organizationId: 'org-2' }, siblings: [] },
};

function build(user: Caller) {
  const prisma = fakePrisma();
  return { prisma, service: new StudentsService(prisma as never, {} as never, { user: { permissions: [], ...user } } as never) };
}

describe('household siblings — only the students the caller could open (PPL-002-S06)', () => {
  it.each(Object.entries(callers))('shows %s the right siblings of Ana', async (_who, { user, siblings }) => {
    const { service } = build(user);
    const list = await service.householdStudents('H1', 'org-1', 'ana');
    expect(list.map((s) => s.id).sort()).toEqual(siblings);
  });

  it.each(Object.entries(callers))('agrees with resolveAccess for %s on every student of the household', async (_who, { user }) => {
    const { service } = build(user);
    const listed = new Set((await service.householdStudents('H1', 'org-1')).map((s) => s.id));
    for (const student of STUDENTS.filter((s) => s.organizationId === 'org-1')) {
      const opens = await service.resolveAccess(student.id).then(
        () => true,
        () => false,
      );
      expect(listed.has(student.id)).toBe(opens);
    }
  });

  it('returns name, school and group, across the schools of the organization', async () => {
    const { service } = build(callers['admin'].user);
    expect(await service.householdStudents('H1', 'org-1', 'ana')).toEqual([
      { id: 'eva', name: 'Eva Castillo', school: SCHOOL_B, group: null },
      { id: 'luis', name: 'Luis Castillo', school: SCHOOL_B, group: { id: 'GB', name: '2B' } },
    ]);
  });

  it("never lists another organization's student, even in the same household", async () => {
    const { service } = build(callers['admin'].user);
    expect((await service.householdStudents('H1', 'org-1')).map((s) => s.id)).not.toContain('zoe');
    // And an admin of org-2 asking with their own organization does not get org-1's students.
    const other = build(callers['an admin of another organization'].user);
    expect((await other.service.householdStudents('H1', 'org-1')).map((s) => s.id)).toEqual([]);
  });

  it('reads the household in one query, plus one for every teacher candidate together (no N+1)', async () => {
    const admin = build(callers['admin'].user);
    await admin.service.householdStudents('H1', 'org-1');
    expect(admin.prisma.student.findMany).toHaveBeenCalledTimes(1);
    expect(admin.prisma.courseEnrollment.findMany).not.toHaveBeenCalled();

    const teacher = build(callers['a teacher of Luis'].user);
    await teacher.service.householdStudents('H1', 'org-1');
    expect(teacher.prisma.student.findMany).toHaveBeenCalledTimes(1);
    expect(teacher.prisma.courseEnrollment.findMany).toHaveBeenCalledTimes(1);
  });
});
