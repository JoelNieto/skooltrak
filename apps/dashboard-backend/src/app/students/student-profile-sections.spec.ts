// Serve the auth guards/decorators from source (the `@/auth` barrel loads better-auth's ESM build)
// and stub every heavy collaborator of the students module.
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
jest.mock('@generated/prisma', () => ({
  PrismaClient: class {
    options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
  },
  Prisma: {},
}));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));

import { Perm } from '@/auth';
import { maskDocumentId, sectionsFor, StudentRow, unreadableFields } from './student-profile';
import { STUDENT_DENIED, StudentsService } from './students.service';

/**
 * PPL-001-S01: a student profile returns only the sections the caller's row of the matrix allows
 * (FR .1 / .5, BR .1 / .2), and a teacher opens only their own students (FR .2).
 */

// Org 1: Ana (u-ana, parent u-parent, group G1 with homeroom u-homeroom) takes C1 (u-teacher) and C2
// (u-teacher2). Org 2: nobody here.
const COURSES = [
  { id: 'C1', teacherUserId: 'u-teacher', subject: { name: 'Matemáticas' } },
  { id: 'C2', teacherUserId: 'u-teacher2', subject: { name: 'Ciencias' } },
];

const ana = {
  id: 'ana',
  firstName: 'Ana',
  middleName: 'M',
  fatherName: 'Pérez',
  motherName: 'Ruiz',
  gender: 'FEMALE',
  enrollmentStatus: 'ACTIVE',
  organizationId: 'org-1',
  schoolId: 'SC1',
  classGroupId: 'G1',
  userId: 'u-ana',
  createdAt: 'then',
  updatedAt: 'then',
  documentId: '8-123-4545',
  birthDate: new Date('2012-03-15T12:00:00.000Z'),
  address: 'Calle 1',
  phone: '555-0101',
  emergencyContactName: 'Tía Rosa',
  emergencyContactPhone: '555-0102',
  bloodType: 'O+',
  allergies: 'Maní',
  medicalNotes: 'Asma leve',
  enrollmentCode: 'ABCD1234',
  enrollmentCodeGeneratedAt: 'then',
  classGroup: { id: 'G1', name: '5A', teacher: { userId: 'u-homeroom' }, studyPlan: { id: 'sp', gradeMetric: null, degree: null } },
  user: { id: 'u-ana', name: 'Ana Pérez', image: null, color: 'red', email: 'ana@x.test', emailVerified: true, password: 'hash' },
  parents: [
    {
      id: 'p1',
      firstName: 'Paco',
      fatherName: 'Pérez',
      relationship: 'Padre',
      userId: 'u-parent',
      phone: '555-0103',
      email: 'paco@x.test',
      createdAt: 'then',
    },
  ],
  courseEnrollments: COURSES.map((c) => ({ courseId: c.id, course: { id: c.id, subject: c.subject } })),
  studentGrades: [
    { id: 'sg1', grade: { courseId: 'C1' } },
    { id: 'sg2', grade: { courseId: 'C2' } },
  ],
};

type Select = Record<string, unknown>;

/** Minimal stand-in for Prisma's `select`: returns only the selected columns and filtered relations. */
function project(record: Record<string, any>, select: Select): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(select)) {
    const value = record[key];
    if (spec === true) out[key] = value;
    else if (spec && typeof spec === 'object') {
      const opts = spec as { select?: Select; where?: any };
      if (key === 'courseEnrollments' && opts.where?.courseId?.in) {
        out[key] = value.filter((e: { courseId: string }) => opts.where.courseId.in.includes(e.courseId));
      } else if (key === 'studentGrades' && opts.where?.grade?.courseId?.in) {
        out[key] = value.filter((g: { grade: { courseId: string } }) => opts.where.grade.courseId.in.includes(g.grade.courseId));
      } else if (opts.select) {
        out[key] = Array.isArray(value) ? value.map((v) => project(v, opts.select!)) : project(value, opts.select);
      } else out[key] = value;
    }
  }
  return out;
}

function fakePrisma() {
  const prisma = {
    student: {
      findUnique: jest.fn(async ({ select }: { select: any }) =>
        select.parents
          ? {
              organizationId: ana.organizationId,
              userId: ana.userId,
              parents: ana.parents.filter((p) => p.userId === select.parents.where.userId).map((p) => ({ id: p.id })),
              classGroup: ana.classGroup,
            }
          : { organizationId: ana.organizationId },
      ),
      findUniqueOrThrow: jest.fn(async ({ select }: { select: Select }) => project(ana, select)),
      update: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'ana', ...(data as object) })),
    },
    courseEnrollment: {
      findMany: jest.fn(async ({ where }: { where: any }) =>
        COURSES.filter((c) => c.teacherUserId === where.course.teacher.userId).map((c) => ({ courseId: c.id })),
      ),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  return prisma;
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };

function build(user: Caller) {
  const prisma = fakePrisma();
  const service = new StudentsService(prisma as never, {} as never, { user: { permissions: [], ...user } } as never);
  return { service, prisma };
}

const callers: Record<StudentRow, Caller> = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  // A custom role (e.g. "Secretaría") holding MANAGE_STUDENTS.
  staff: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] },
  teacher: { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-9' },
  self: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1' },
};
const homeroom: Caller = { userId: 'u-homeroom', role: 'TEACHER', organizationId: 'org-1' };

const profile = async (user: Caller) => (await build(user).service.findOne('ana')) as Record<string, any>;
const ids = (list: { id: string }[]) => list.map((i) => i.id);

describe('student profile — which row the caller gets', () => {
  it.each(Object.entries(callers))('resolves %s', async (row, user) => {
    expect((await build(user).service.resolveAccess('ana')).row).toBe(row);
  });

  it('resolves a homeroom teacher with no course of their own', async () => {
    const access = await build(homeroom).service.resolveAccess('ana');
    expect(access).toMatchObject({ row: 'teacher', homeroom: true, courseIds: [] });
  });

  it.each([
    ['a teacher with no course or group of the student', { userId: 'u-nobody', role: 'TEACHER', organizationId: 'org-1' }],
    ['a teacher of another organization', { ...homeroom, organizationId: 'org-2' }],
    ['an admin of another organization', { ...callers.admin, organizationId: 'org-2' }],
    ['a classmate', { userId: 'u-bob', role: 'STUDENT', organizationId: 'org-1' }],
    ['an unlinked parent', { userId: 'u-other', role: 'PARENT', organizationId: 'org-1' }],
    ['the seeded STAFF role without MANAGE_STUDENTS', { userId: 'u-staff', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] }],
    ['a custom role with MANAGE_STUDENTS in another organization', { ...callers.staff, organizationId: 'org-2' }],
  ])('refuses %s with STUDENT_DENIED', async (_who, user) => {
    const { service } = build(user);
    await expect(service.findOne('ana')).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
  });

  it('does not read the record for a refused caller', async () => {
    const { service, prisma } = build({ userId: 'u-nobody', role: 'TEACHER', organizationId: 'org-1' });
    await service.findOne('ana').catch(() => undefined);
    expect(prisma.student.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});

describe('student profile — sections map (FR .5)', () => {
  it.each([
    ['admin', callers.admin, { documentId: 'full', birthDate: 'full', contact: 'full', guardianContact: 'full', emergencyContacts: 'full', health: 'full', grades: 'all', enrollmentCode: true }],
    ['staff', callers.staff, { documentId: 'full', birthDate: 'full', contact: 'full', guardianContact: 'names', emergencyContacts: 'full', health: 'alerts', grades: 'none', enrollmentCode: false }],
    ['teacher', callers.teacher, { documentId: 'none', birthDate: 'dayMonth', contact: 'none', guardianContact: 'names', emergencyContacts: 'full', health: 'alerts', grades: 'own', enrollmentCode: false }],
    ['homeroom teacher', homeroom, { documentId: 'none', birthDate: 'dayMonth', contact: 'none', guardianContact: 'names', emergencyContacts: 'full', health: 'alerts', grades: 'all', enrollmentCode: false }],
    ['guardian', callers.guardian, { documentId: 'full', birthDate: 'full', contact: 'full', guardianContact: 'full', emergencyContacts: 'full', health: 'full', grades: 'all', enrollmentCode: false }],
    ['self', callers.self, { documentId: 'masked', birthDate: 'full', contact: 'full', guardianContact: 'names', emergencyContacts: 'none', health: 'alerts', grades: 'all', enrollmentCode: false }],
  ])('%s', async (_row, user, sections) => {
    expect((await profile(user)).sections).toEqual(sections);
  });
});

describe('student profile — hidden sections are absent, not empty (BR .1)', () => {
  const rows = Object.entries({ ...callers, homeroom }) as [string, Caller][];

  describe.each([
    ['documentId', ['admin', 'staff', 'guardian'], ['teacher', 'homeroom']],
    ['address', ['admin', 'staff', 'guardian', 'self'], ['teacher', 'homeroom']],
    ['phone', ['admin', 'staff', 'guardian', 'self'], ['teacher', 'homeroom']],
    ['emergencyContactName', ['admin', 'staff', 'teacher', 'homeroom', 'guardian'], ['self']],
    ['emergencyContactPhone', ['admin', 'staff', 'teacher', 'homeroom', 'guardian'], ['self']],
    ['bloodType', ['admin', 'guardian'], ['staff', 'teacher', 'homeroom', 'self']],
    ['medicalNotes', ['admin', 'guardian'], ['staff', 'teacher', 'homeroom', 'self']],
    ['enrollmentCode', ['admin'], ['staff', 'teacher', 'homeroom', 'guardian', 'self']],
    ['enrollmentCodeGeneratedAt', ['admin'], ['staff', 'teacher', 'homeroom', 'guardian', 'self']],
    ['birthDate', ['admin', 'staff', 'guardian', 'self'], ['teacher', 'homeroom']],
    ['studentGrades', ['admin', 'teacher', 'homeroom', 'guardian', 'self'], ['staff']],
  ])('%s', (field, present, absent) => {
    it.each(present)('is returned to %s', async (name) => {
      const user = rows.find(([n]) => n === name)![1];
      expect(await profile(user)).toHaveProperty(field);
    });
    it.each(absent)('is absent for %s', async (name) => {
      const user = rows.find(([n]) => n === name)![1];
      const result = await profile(user);
      expect(Object.keys(result)).not.toContain(field);
    });
  });

  it('gives allergies to every row that gets health alerts or the full record', async () => {
    for (const user of [callers.admin, callers.staff, callers.teacher, callers.guardian, callers.self]) {
      expect(await profile(user)).toHaveProperty('allergies', 'Maní');
    }
  });

  it('shows a teacher only the day and month of the birth date, never the year', async () => {
    for (const user of [callers.teacher, homeroom]) {
      const result = await profile(user);
      expect(result.birthDayMonth).toEqual({ day: 15, month: 3 });
      expect(JSON.stringify(result)).not.toContain('2012');
    }
  });

  it.each([
    ['admin', callers.admin],
    ['staff', callers.staff],
    ['guardian', callers.guardian],
    ['self', callers.self],
  ])('does not add birthDayMonth for %s', async (_n, user) => {
    expect(Object.keys(await profile(user))).not.toContain('birthDayMonth');
  });

  it('masks the document of the student themself and nobody else', async () => {
    expect((await profile(callers.self)).documentId).toBe('8-•••-••45');
    expect((await profile(callers.guardian)).documentId).toBe('8-123-4545');
    expect(maskDocumentId('8-123-4545')).toBe('8-•••-••45');
    expect(maskDocumentId('PE-12-3456')).toBe('PE-••-••56');
    expect(maskDocumentId('1234')).toBe('1•34');
    expect(maskDocumentId('12')).toBe('••');
  });

  it.each([
    ['admin', callers.admin, true],
    ['guardian', callers.guardian, true],
    ['staff', callers.staff, false],
    ['teacher', callers.teacher, false],
    ['self', callers.self, false],
  ])("guardians' phone and email for %s", async (_n, user, full) => {
    const [parent] = (await profile(user)).parents;
    expect(parent).toMatchObject({ id: 'p1', firstName: 'Paco', fatherName: 'Pérez', relationship: 'Padre', userId: 'u-parent' });
    expect('phone' in parent).toBe(full);
    expect('email' in parent).toBe(full);
  });

  it.each([
    ['staff', callers.staff, ['id', 'name', 'image', 'color', 'email', 'emailVerified']],
    ['guardian', callers.guardian, ['id', 'name', 'image', 'color', 'email', 'emailVerified']],
    ['teacher', callers.teacher, ['id', 'name', 'image', 'color']],
    ['self', callers.self, ['id', 'name', 'image', 'color', 'email', 'emailVerified']],
  ])('limits the user of a profile read by %s to display fields', async (_n, user, keys) => {
    expect(Object.keys((await profile(user)).user).sort()).toEqual([...keys].sort());
  });

  it('selects only allowed columns from the database, not just filters afterwards', async () => {
    const { service, prisma } = build(callers.teacher);
    await service.findOne('ana');
    const [{ select }] = prisma.student.findUniqueOrThrow.mock.calls[0] as unknown as [{ select: Select }];
    for (const column of ['documentId', 'address', 'phone', 'bloodType', 'medicalNotes', 'enrollmentCode']) {
      expect(select).not.toHaveProperty(column);
    }
    expect(select).toMatchObject({ allergies: true, emergencyContactName: true, birthDate: true });
  });
});

describe('student profile — grades and courses by relationship', () => {
  it('a course teacher sees only the grades and courses of the courses they teach', async () => {
    const result = await profile(callers.teacher);
    expect(ids(result.studentGrades)).toEqual(['sg1']);
    expect(result.courses.map((c: { id: string }) => c.id)).toEqual(['C1']);
  });

  it.each([
    ['the homeroom teacher', homeroom],
    ['an admin', callers.admin],
    ['a guardian', callers.guardian],
    ['the student', callers.self],
  ])('%s sees every course and grade', async (_who, user) => {
    const result = await profile(user);
    expect(ids(result.studentGrades)).toEqual(['sg1', 'sg2']);
    expect(result.courses.map((c: { id: string }) => c.id)).toEqual(['C1', 'C2']);
  });

  it('staff get the course list without grades', async () => {
    const result = await profile(callers.staff);
    expect(result.courses).toHaveLength(2);
    expect(Object.keys(result)).not.toContain('studentGrades');
  });

  it('a teacher who is both homeroom and course teacher sees everything', async () => {
    const both = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1' };
    const { service, prisma } = build(both);
    // Make u-teacher the homeroom teacher too.
    prisma.student.findUnique.mockResolvedValueOnce({
      organizationId: 'org-1',
      userId: 'u-ana',
      parents: [],
      classGroup: { teacher: { userId: 'u-teacher' } },
    } as never);
    const result = (await service.findOne('ana')) as Record<string, any>;
    expect(result.sections.grades).toBe('all');
    expect(ids(result.studentGrades)).toEqual(['sg1', 'sg2']);
  });
});

describe('student update — never writes what the caller could not read', () => {
  const body = {
    id: 'ana',
    firstName: 'Ana',
    address: 'Calle 2',
    allergies: 'Ninguna',
    bloodType: '',
    medicalNotes: '',
    emergencyContactName: 'X',
  };

  it('drops blood type and medical notes for staff, keeps what they can read', async () => {
    const { service, prisma } = build(callers.staff);
    await service.update('ana', body as never);
    const [{ data }] = prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).toEqual({ firstName: 'Ana', address: 'Calle 2', allergies: 'Ninguna', emergencyContactName: 'X' });
  });

  it('writes everything for an admin', async () => {
    const { service, prisma } = build(callers.admin);
    await service.update('ana', body as never);
    const [{ data }] = prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).toMatchObject({ bloodType: '', medicalNotes: '' });
  });

  it('does not answer a staff update with guardians phones and emails', async () => {
    const { service, prisma } = build(callers.staff);
    await service.update('ana', body as never);
    const [{ include }] = prisma.student.update.mock.calls[0] as unknown as [{ include: { parents: unknown } }];
    expect(include.parents).toEqual({ select: { id: true, firstName: true, fatherName: true, relationship: true } });
  });

  it('refuses an unrelated teacher holding MANAGE_STUDENTS', async () => {
    const { service, prisma } = build({ userId: 'u-nobody', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] });
    await expect(service.update('ana', body as never)).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
    expect(prisma.student.update).not.toHaveBeenCalled();
  });

  it('lists the writable columns each row cannot read in full', () => {
    expect(unreadableFields(sectionsFor('admin'))).toEqual([]);
    expect(unreadableFields(sectionsFor('staff'))).toEqual(['bloodType', 'medicalNotes']);
    expect(unreadableFields(sectionsFor('teacher'))).toEqual(
      expect.arrayContaining(['documentId', 'address', 'phone', 'bloodType', 'medicalNotes']),
    );
  });
});
