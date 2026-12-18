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
jest.mock('@/api-contracts', () => ({
  FetchDataQueryDto: class {},
  PaginatedResponseDto: class {
    constructor(
      public data: unknown[],
      total: number,
      page: number,
      pageSize: number,
    ) {
      Object.assign(this, { meta: { total, page, pageSize } });
    }
  },
}));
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
  // grade-access.service reaches home-time's WeekDay through the period-state helper (ASM-002-S01).
  WeekDay: {},
}));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));
jest.mock('./student-summary.service', () => ({ StudentSummaryService: class {} }));

import { Perm, PERMISSIONS_KEY } from '@/auth';
import { BadRequestException, ForbiddenException, Logger, NotFoundException, ValidationPipe } from '@nestjs/common';
import { CreateStudentInput } from './dto/create-student.input';
import { maskDocumentId, sectionsFor, StudentRow, unreadableFields } from './student-profile';
import type { StudentSummaryService } from './student-summary.service';
import { StudentsController } from './students.controller';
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
  photoKey: 'profile-photos/students/ana/1.jpg' as string | null,
  photoUpdatedAt: null,
  photoConsent: { status: 'GRANTED', grantedAt: new Date('2026-12-01'), grantedByParent: { id: 'p1', firstName: 'Paco', fatherName: 'Pérez' } } as Record<string, unknown> | null,
  createdAt: 'then',
  updatedAt: 'then',
  documentId: '8-123-4545',
  birthDate: new Date('2012-03-15T12:00:00.000Z'),
  householdId: 'H1',
  // The family address and home phone are the household's (PPL-002 BR .4).
  household: { id: 'H1', name: 'Familia Pérez Ruiz', address: 'Calle 1', phone: '555-0100', addressNeedsReview: true },
  phone: '555-0101',
  accommodations: 'Sentarla cerca de la pizarra',
  emergencyContacts: [
    { id: 'ec1', name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102', priority: 1 },
    { id: 'ec2', name: 'Abuelo Luis', relationship: 'Abuelo', phone: '555-0104', priority: 2 },
  ],
  health: {
    bloodType: 'O+',
    medications: 'Ibuprofeno',
    emergencyPlanKey: 'student-health/org-1/ana/plan.pdf',
    emergencyPlanName: 'plan.pdf',
    emergencyPlanMime: 'application/pdf',
    items: [
      { id: 'h1', kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true },
      { id: 'h2', kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false },
    ],
  },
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
        const rows = Array.isArray(value) && opts.where?.showInClassroom === true ? value.filter((v) => v.showInClassroom) : value;
        out[key] = Array.isArray(rows) ? rows.map((v) => project(v, opts.select!)) : rows && project(rows, opts.select);
      } else out[key] = value;
    }
  }
  return out;
}

/** The guardians of the fake database: their organization and household. */
const GUARDIANS: Record<string, { organizationId: string; householdId: string | null }> = {
  p1: { organizationId: 'org-1', householdId: 'H1' },
  p3: { organizationId: 'org-1', householdId: null },
  p9: { organizationId: 'org-9', householdId: null },
};

/** How many pending photo proposals the fake database holds for the student. */
const pendingProposals = { value: 0 };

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
      update: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'ana', accommodations: ana.accommodations, ...(data as object) })),
      // No siblings here; `student-household.spec.ts` covers the Familia section.
      findMany: jest.fn(async (_args: unknown) => [] as unknown[]),
    },
    courseEnrollment: {
      findMany: jest.fn(async ({ where }: { where: any }) =>
        COURSES.filter((c) => c.teacherUserId === where.course.teacher.userId).map((c) => ({ courseId: c.id })),
      ),
    },
    // The organization's households: H1 and H2 are in org-1, nothing else is.
    household: {
      findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
        ['H1', 'H2'].includes(where.id) && where.organizationId === 'org-1' ? { id: where.id } : null,
      ),
    },
    // Guardians of org-1: p1 and p3 (no household yet) are linked to Ana; p9 belongs to org-9.
    parent: {
      findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) => {
        const parent = GUARDIANS[where.id];
        return parent && parent.organizationId === where.organizationId ? { id: where.id, householdId: parent.householdId } : null;
      }),
      update: jest.fn(async (_args: unknown) => ({ id: 'p1' })),
      findMany: jest.fn(async (_args: unknown) => [{ id: 'p1', firstName: 'Paco', fatherName: 'Pérez', relationship: 'Padre', userId: 'u-parent' }]),
    },
    studentPhotoProposal: { count: jest.fn(async (_args: unknown) => pendingProposals.value) },
    profileAccessLog: {
      createMany: jest.fn(async (_args: unknown) => ({ count: 0 })),
      findMany: jest.fn(async (_args: unknown) => [] as unknown[]),
      count: jest.fn(async (_args: unknown) => 0),
    },
    $transaction: jest.fn(async (arg: unknown) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg as unknown[]))),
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
    ['admin', callers.admin, { photo: 'edit', photoConsent: 'edit', photoProposal: 'none', documentId: 'full', birthDate: 'full', contact: 'full', household: 'edit', guardianContact: 'full', emergencyContacts: 'full', health: 'full', grades: 'all', supports: 'edit', enrollmentCode: true, activity: true }],
    ['staff', callers.staff, { photo: 'view', photoConsent: 'edit', photoProposal: 'none', documentId: 'full', birthDate: 'full', contact: 'full', household: 'view', guardianContact: 'names', emergencyContacts: 'full', health: 'alerts', grades: 'none', supports: 'none', enrollmentCode: false, activity: false }],
    ['teacher', callers.teacher, { photo: 'view', photoConsent: 'none', photoProposal: 'none', documentId: 'none', birthDate: 'dayMonth', contact: 'none', household: 'none', guardianContact: 'names', emergencyContacts: 'full', health: 'alerts', grades: 'own', supports: 'view', enrollmentCode: false, activity: false }],
    ['homeroom teacher', homeroom, { photo: 'view', photoConsent: 'none', photoProposal: 'none', documentId: 'none', birthDate: 'dayMonth', contact: 'none', household: 'none', guardianContact: 'names', emergencyContacts: 'full', health: 'alerts', grades: 'all', supports: 'view', enrollmentCode: false, activity: false }],
    ['guardian', callers.guardian, { photo: 'view', photoConsent: 'view', photoProposal: 'propose', documentId: 'full', birthDate: 'full', contact: 'full', household: 'view', guardianContact: 'full', emergencyContacts: 'full', health: 'full', grades: 'all', supports: 'view', enrollmentCode: false, activity: false }],
    ['self', callers.self, { photo: 'view', photoConsent: 'none', photoProposal: 'none', documentId: 'masked', birthDate: 'full', contact: 'full', household: 'view', guardianContact: 'names', emergencyContacts: 'none', health: 'alerts', grades: 'all', supports: 'none', enrollmentCode: false, activity: false }],
  ])('%s', async (_row, user, sections) => {
    expect((await profile(user)).sections).toEqual(sections);
  });
});

describe('student profile — pending photo proposal (PPL-001 FR .11)', () => {
  const photoManager: Caller = { userId: 'u-hr', role: 'RRHH', organizationId: 'org-1', permissions: [Perm.MANAGE_PROFILE_PHOTOS, Perm.MANAGE_STUDENTS] };
  afterEach(() => {
    pendingProposals.value = 0;
  });

  it.each([
    ['admin', callers.admin],
    ['a photo manager', photoManager],
  ])('tells %s that a proposal is pending', async (_who, user) => {
    pendingProposals.value = 1;
    expect((await profile(user)).photoProposalPending).toBe(true);
    pendingProposals.value = 0;
    expect((await profile(user)).photoProposalPending).toBe(false);
  });

  it.each([
    ['guardian', callers.guardian],
    ['self', callers.self],
    ['staff without MANAGE_PROFILE_PHOTOS', callers.staff],
    ['teacher', callers.teacher],
  ])('does not tell %s', async (_who, user) => {
    pendingProposals.value = 1;
    expect(await profile(user)).not.toHaveProperty('photoProposalPending');
  });
});

describe('student profile — image consent section (FR .10, BR .8)', () => {
  const consent = (status: string | null) => {
    ana.photoConsent = status ? { status, grantedAt: new Date('2026-12-01'), grantedByParent: { id: 'p1', firstName: 'Paco', fatherName: 'Pérez' } } : null;
  };
  afterEach(() => {
    consent('GRANTED');
    ana.photoKey = 'profile-photos/students/ana/1.jpg';
  });
  const photoManager: Caller = { userId: 'u-hr', role: 'RRHH', organizationId: 'org-1', permissions: [Perm.MANAGE_PROFILE_PHOTOS] };

  it.each([
    ['admin', callers.admin],
    ['staff', callers.staff],
    ['guardian', callers.guardian],
  ])('shows the status, guardian and date to %s', async (_who, user) => {
    consent('GRANTED');
    expect((await profile(user)).photoConsent).toEqual({
      status: 'GRANTED',
      grantedBy: { id: 'p1', name: 'Paco Pérez' },
      grantedAt: new Date('2026-12-01'),
    });
  });

  it('reads a student without a row as PENDING', async () => {
    consent(null);
    expect((await profile(callers.admin)).photoConsent).toEqual({ status: 'PENDING', grantedBy: null, grantedAt: null });
  });

  it('lets a photo manager (no MANAGE_STUDENTS) read it, but not record it', async () => {
    expect(sectionsFor('staff', false, [Perm.MANAGE_PROFILE_PHOTOS]).photoConsent).toBe('edit');
    expect(sectionsFor('teacher', false, [Perm.MANAGE_PROFILE_PHOTOS]).photoConsent).toBe('view');
    expect(sectionsFor('teacher', false, [Perm.MANAGE_STUDENTS]).photoConsent).toBe('edit');
    expect(sectionsFor('self', false, [Perm.MANAGE_PROFILE_PHOTOS]).photoConsent).toBe('none');
  });

  it.each([
    ['teacher', callers.teacher],
    ['homeroom teacher', homeroom],
    ['self', callers.self],
  ])('omits the section and hides the photo from %s when consent is pending', async (_who, user) => {
    consent('PENDING');
    const result = await profile(user);
    expect(result).not.toHaveProperty('photoConsent');
    expect(result['photoKey']).toBeNull();
  });

  it('keeps the photo for a teacher once it is granted, and for admin and guardian whatever the status', async () => {
    consent('GRANTED');
    expect((await profile(callers.teacher))['photoKey']).toBeTruthy();
    consent('DENIED');
    expect((await profile(callers.admin))['photoKey']).toBeTruthy();
    expect((await profile(callers.guardian))['photoKey']).toBeTruthy();
    expect((await profile(callers.teacher))['photoKey']).toBeNull();
  });
});

describe('student profile — hidden sections are absent, not empty (BR .1)', () => {
  const rows = Object.entries({ ...callers, homeroom }) as [string, Caller][];

  describe.each([
    ['documentId', ['admin', 'staff', 'guardian'], ['teacher', 'homeroom']],
    ['household', ['admin', 'staff', 'guardian', 'self'], ['teacher', 'homeroom']],
    ['phone', ['admin', 'staff', 'guardian', 'self'], ['teacher', 'homeroom']],
    ['emergencyContacts', ['admin', 'staff', 'teacher', 'homeroom', 'guardian'], ['self']],
    ['enrollmentCode', ['admin'], ['staff', 'teacher', 'homeroom', 'guardian', 'self']],
    ['enrollmentCodeGeneratedAt', ['admin'], ['staff', 'teacher', 'homeroom', 'guardian', 'self']],
    ['birthDate', ['admin', 'staff', 'guardian', 'self'], ['teacher', 'homeroom']],
    ['accommodations', ['admin', 'teacher', 'homeroom', 'guardian'], ['staff', 'self']],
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

  it('gives the classroom alerts to every row that gets health alerts or the full record', async () => {
    for (const user of [callers.admin, callers.staff, callers.teacher, callers.guardian, callers.self]) {
      expect((await profile(user)).health.alerts).toEqual([{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA' }]);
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
    for (const column of ['documentId', 'address', 'household', 'phone', 'bloodType', 'allergies', 'medicalNotes', 'enrollmentCode', 'emergencyContactName', 'emergencyContactPhone']) {
      expect(select).not.toHaveProperty(column);
    }
    expect(select).toMatchObject({ emergencyContacts: expect.anything(), birthDate: true });
    // The alerts row reads only the shown items and the plan key from the database (BR .7).
    expect(select['health']).toEqual({
      select: {
        emergencyPlanKey: true,
        items: { where: { showInClassroom: true }, select: { kind: true, name: true, severity: true }, orderBy: { position: 'asc' } },
      },
    });
  });
});

describe('student profile — emergency contacts (PPL-002 FR .10)', () => {
  it.each(['admin', 'staff', 'teacher', 'guardian'] as const)('returns the ordered list to %s', async (name) => {
    const result = await profile(callers[name]);
    expect(result.emergencyContacts).toEqual([
      { id: 'ec1', name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102', priority: 1 },
      { id: 'ec2', name: 'Abuelo Luis', relationship: 'Abuelo', phone: '555-0104', priority: 2 },
    ]);
    expect(result).not.toHaveProperty('emergencyContactName');
    expect(result).not.toHaveProperty('emergencyContactPhone');
  });

  it('asks the database for the list in call order, and gives the student none', async () => {
    const { service, prisma } = build(callers.admin);
    await service.findOne('ana');
    const [{ select }] = prisma.student.findUniqueOrThrow.mock.calls[0] as unknown as [{ select: Record<string, any> }];
    expect(select.emergencyContacts).toMatchObject({ orderBy: { priority: 'asc' } });
    expect(await profile(callers.self)).not.toHaveProperty('emergencyContacts');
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
    // The address is the household's: a body that still sends it writes nothing (PPL-002 BR .4).
    address: 'Calle 2',
    // The old health columns are never written, whoever the caller is (PPL-002-S04).
    allergies: 'Ninguna',
    bloodType: 'A+',
    medicalNotes: 'Nada',
    emergencyContactName: 'X',
  };

  it('ignores the old health columns and the legacy contact, keeps what staff can read', async () => {
    const { service, prisma } = build(callers.staff);
    await service.update('ana', body as never);
    const [{ data }] = prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    // The legacy single-contact field in the body is ignored: the list has its own endpoint.
    expect(data).toEqual({ firstName: 'Ana' });
  });

  it('writes no health column for an admin either', async () => {
    const { service, prisma } = build(callers.admin);
    await service.update('ana', body as never);
    const [{ data }] = prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).toEqual({ firstName: 'Ana' });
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
    expect(unreadableFields(sectionsFor('staff'))).toEqual([]);
    expect(unreadableFields(sectionsFor('teacher'))).toEqual(['documentId', 'birthDate', 'phone']);
  });
});

/**
 * PPL-001-S02: `VIEW_STUDENT_HEALTH` and `VIEW_STUDENT_CONTACT` upgrade the staff and teacher rows
 * (footnotes 2 and 3 of the student matrix); a custom role with a teacher relationship gets the teacher row.
 */
describe('student profile — permission upgrades (S02)', () => {
  const withPerms = (base: Caller, ...permissions: string[]): Caller => ({
    ...base,
    permissions: [...(base.permissions ?? []), ...permissions],
  });

  it.each([
    ['staff', callers.staff],
    ['teacher', callers.teacher],
  ])('%s with VIEW_STUDENT_HEALTH reads the full health record', async (_n, base) => {
    const result = await profile(withPerms(base, Perm.VIEW_STUDENT_HEALTH));
    expect(result.sections.health).toBe('full');
    expect(result.health).toMatchObject({ bloodType: 'O+', medications: 'Ibuprofeno' });
    expect(result.health.items.map((i: { name: string }) => i.name)).toEqual(['Maní', 'Asma']);
    // The other upgrade is not implied.
    expect(result.sections.guardianContact).toBe('names');
    expect('phone' in result.parents[0]).toBe(false);
  });

  it.each([
    ['staff', callers.staff],
    ['teacher', callers.teacher],
  ])("%s with VIEW_STUDENT_CONTACT reads guardians' phones and emails", async (_n, base) => {
    const result = await profile(withPerms(base, Perm.VIEW_STUDENT_CONTACT));
    expect(result.sections.guardianContact).toBe('full');
    expect(result.parents[0]).toMatchObject({ phone: '555-0103', email: 'paco@x.test' });
    expect(result.sections.health).toBe('alerts');
    expect(result.health).not.toHaveProperty('medications');
  });

  it('upgrades nothing else for staff and teachers', async () => {
    for (const base of [callers.staff, callers.teacher]) {
      const { sections } = await profile(withPerms(base, Perm.VIEW_STUDENT_HEALTH, Perm.VIEW_STUDENT_CONTACT));
      expect(sections).toMatchObject({ health: 'full', guardianContact: 'full' });
    }
    const staff = (await profile(withPerms(callers.staff, Perm.VIEW_STUDENT_HEALTH, Perm.VIEW_STUDENT_CONTACT))).sections;
    expect(staff).toMatchObject({ documentId: 'full', grades: 'none', enrollmentCode: false, activity: false });
    const teacher = (await profile(withPerms(callers.teacher, Perm.VIEW_STUDENT_HEALTH, Perm.VIEW_STUDENT_CONTACT))).sections;
    expect(teacher).toMatchObject({ documentId: 'none', contact: 'none', grades: 'own', activity: false });
  });

  it('does not change the self row, which never has the full record', async () => {
    const self = withPerms(callers.self, Perm.VIEW_STUDENT_HEALTH, Perm.VIEW_STUDENT_CONTACT);
    expect((await profile(self)).sections).toMatchObject({ health: 'alerts', guardianContact: 'names' });
  });

  describe('a custom role with a Teacher record', () => {
    const nurseTeacher: Caller = {
      userId: 'u-teacher',
      role: 'Docente + Enfermería',
      organizationId: 'org-1',
      permissions: [Perm.VIEW_STUDENTS, Perm.VIEW_STUDENT_HEALTH],
    };

    it('gets the teacher row, with the health upgrade, for a student they teach', async () => {
      const { service } = build(nurseTeacher);
      expect(await service.resolveAccess('ana')).toMatchObject({ row: 'teacher', courseIds: ['C1'] });
      const result = await profile(nurseTeacher);
      expect(result.sections).toMatchObject({ documentId: 'none', health: 'full', grades: 'own' });
      expect(result.health.medications).toBe('Ibuprofeno');
      expect(ids(result.studentGrades)).toEqual(['sg1']);
    });

    it('is the homeroom teacher row when it leads the group', async () => {
      const access = await build({ ...nurseTeacher, userId: 'u-homeroom' }).service.resolveAccess('ana');
      expect(access).toMatchObject({ row: 'teacher', homeroom: true });
    });

    it.each([
      ['has no course or group of the student', { ...nurseTeacher, userId: 'u-nobody' }],
      ['is in another organization', { ...nurseTeacher, organizationId: 'org-2' }],
    ])('is refused when it %s', async (_why, user) => {
      await expect(build(user).service.findOne('ana')).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
    });

    it('keeps the staff row when it also holds MANAGE_STUDENTS', async () => {
      const both = { ...nurseTeacher, permissions: [Perm.MANAGE_STUDENTS] };
      expect((await build(both).service.resolveAccess('ana')).row).toBe('staff');
    });
  });
});

describe('student update — contact and health reads (S02, S04)', () => {
  const body = { id: 'ana', firstName: 'Ana', allergies: 'Ninguna', bloodType: 'A+', medicalNotes: 'Nada' };
  const written = async (user: Caller) => {
    const { service, prisma } = build(user);
    await service.update('ana', body as never);
    return (prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown>; include: { parents: unknown } }])[0];
  };

  it.each([
    ['staff', callers.staff],
    ['a TEACHER with MANAGE_STUDENTS', { ...callers.teacher, permissions: [Perm.MANAGE_STUDENTS] }],
  ])('never writes the old health columns, with or without VIEW_STUDENT_HEALTH (%s)', async (_n, user) => {
    expect((await written(user)).data).toEqual({ firstName: 'Ana' });
    const { data } = await written({ ...user, permissions: [...(user.permissions ?? []), Perm.VIEW_STUDENT_HEALTH] });
    expect(data).toEqual({ firstName: 'Ana' });
  });

  it("answers with guardians' phones and emails only for VIEW_STUDENT_CONTACT", async () => {
    const plain = await written(callers.staff);
    expect(plain.include.parents).toEqual({ select: { id: true, firstName: true, fatherName: true, relationship: true } });
    const withContact = await written({ ...callers.staff, permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_CONTACT] });
    expect(withContact.include.parents).toEqual({
      select: { id: true, firstName: true, fatherName: true, relationship: true, phone: true, email: true },
    });
  });

  it('lists the unreadable columns by permission', () => {
    expect(unreadableFields(sectionsFor('staff', false, [Perm.VIEW_STUDENT_HEALTH]))).toEqual([]);
    expect(unreadableFields(sectionsFor('staff', false, [Perm.VIEW_STUDENT_CONTACT]))).toEqual([]);
  });
});

describe('student profile — sensitive-read log (FR .6, BR .4)', () => {
  const logged = async (user: Caller) => {
    const { service, prisma } = build(user);
    await service.findOne('ana');
    return prisma.profileAccessLog.createMany.mock.calls.map(([args]) => (args as { data: Record<string, unknown>[] }).data);
  };
  const both = [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH, Perm.VIEW_STUDENT_CONTACT];

  it('records the full health record and the guardians contact read by an admin, in one createMany', async () => {
    const calls = await logged(callers.admin);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([
      { organizationId: 'org-1', subjectType: 'STUDENT', subjectId: 'ana', section: 'health', actorId: 'u-admin' },
      { organizationId: 'org-1', subjectType: 'STUDENT', subjectId: 'ana', section: 'guardianContact', actorId: 'u-admin' },
    ]);
  });

  it.each([
    ['staff with VIEW_STUDENT_HEALTH', { ...callers.staff, permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH] }, ['health']],
    ['staff with VIEW_STUDENT_CONTACT', { ...callers.staff, permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_CONTACT] }, ['guardianContact']],
    ['staff with both', { ...callers.staff, permissions: both }, ['health', 'guardianContact']],
    ['a teacher with VIEW_STUDENT_HEALTH', { ...callers.teacher, permissions: [Perm.VIEW_STUDENT_HEALTH] }, ['health']],
  ])('records %s', async (_n, user, sections) => {
    const calls = await logged(user);
    expect(calls).toHaveLength(1);
    expect(calls[0].map((r) => r.section)).toEqual(sections);
    expect(calls[0].every((r) => r.actorId === user.userId && r.organizationId === 'org-1')).toBe(true);
  });

  it.each([
    ['the guardian', callers.guardian],
    ['the student', callers.self],
    ['staff without the permissions', callers.staff],
    ['a teacher', callers.teacher],
    ['the homeroom teacher', homeroom],
  ])('does not record a read by %s', async (_n, user) => {
    expect(await logged(user)).toEqual([]);
  });

  it('does not log a refused read', async () => {
    const { service, prisma } = build({ userId: 'u-nobody', role: 'TEACHER', organizationId: 'org-1' });
    await service.findOne('ana').catch(() => undefined);
    expect(prisma.profileAccessLog.createMany).not.toHaveBeenCalled();
  });

  it('still returns the profile when the log write fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { service, prisma } = build(callers.admin);
    prisma.profileAccessLog.createMany.mockRejectedValueOnce(new Error('db down'));
    const result = (await service.findOne('ana')) as Record<string, any>;
    expect(result.health.medications).toBe('Ibuprofeno');
  });

  it('never updates or deletes log rows', async () => {
    const { service, prisma } = build(callers.admin);
    await service.findOne('ana');
    expect(Object.keys(prisma.profileAccessLog).sort()).toEqual(['count', 'createMany', 'findMany']);
  });
});

describe('student activity log endpoint (FR .6)', () => {
  const query = { page: 1, pageSize: 10, skip: 0 } as never;

  it('lists the entries of an admin of the same organization, newest first', async () => {
    const { service, prisma } = build(callers.admin);
    const entry = { id: 'l1', section: 'health', createdAt: new Date(), actor: { id: 'u-sec', name: 'Sec' } };
    prisma.profileAccessLog.findMany.mockResolvedValueOnce([entry]);
    prisma.profileAccessLog.count.mockResolvedValueOnce(1);
    const page = (await service.activity('ana', query)) as unknown as { data: unknown[]; meta: { total: number } };
    expect(page.data).toEqual([entry]);
    expect(page.meta.total).toBe(1);
    const [args] = prisma.profileAccessLog.findMany.mock.calls[0] as unknown as [Record<string, any>];
    expect(args['where']).toEqual({ organizationId: 'org-1', subjectType: 'STUDENT', subjectId: 'ana' });
    expect(args['orderBy'][0]).toEqual({ createdAt: 'desc' });
    expect(args['select'].actor).toEqual({ select: { id: true, name: true } });
    expect(args).toMatchObject({ skip: 0, take: 10 });
  });

  it.each([
    ['an admin of another organization', { ...callers.admin, organizationId: 'org-2' }],
    ['staff', { ...callers.staff, permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH] }],
    ['a teacher of the student', callers.teacher],
    ['the guardian', callers.guardian],
    ['the student', callers.self],
  ])('refuses %s', async (_n, user) => {
    const { service, prisma } = build(user);
    await expect(service.activity('ana', query)).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
    expect(prisma.profileAccessLog.findMany).not.toHaveBeenCalled();
  });
});

describe('student profile — header actions, homeroom teacher and tabs per row (PPL-002-S01, FR .1, .4)', () => {
  const withPerms = (user: Caller, ...permissions: string[]): Caller => ({ ...user, permissions });
  const actionIds = async (user: Caller) => ((await profile(user)).actions as { id: string }[]).map((a) => a.id);
  const tabIds = async (user: Caller) => ((await profile(user)).tabs as { id: string }[]).map((t) => t.id);

  it.each(Object.entries(callers))('tells the %s which row they are', async (row, user) => {
    expect((await profile(user)).viewer).toBe(row);
  });

  it.each([
    ['admin', callers.admin, ['summary', 'grades', 'attendance', 'family', 'health', 'activity']],
    ['staff', callers.staff, ['summary', 'family', 'health']],
    ['teacher', callers.teacher, ['summary', 'grades', 'attendance']],
    ['guardian', callers.guardian, ['summary', 'grades', 'attendance', 'health']],
    ['self', callers.self, ['summary', 'grades', 'attendance', 'schedule']],
  ])('sends the %s their tabs', async (_row, user, tabs) => {
    expect(await tabIds(user)).toEqual(tabs);
  });

  it('sends the actions of each row, only those the caller may use at their target', async () => {
    expect(await actionIds(callers.admin)).toEqual(['edit', 'message-guardians', 'report-card']);
    expect(await actionIds(withPerms(callers.teacher, Perm.VIEW_STUDENTS, Perm.COMMUNICATION_DIRECT, Perm.MANAGE_GRADES))).toEqual([
      'message-guardians',
      'open-gradebook',
    ]);
    expect(await actionIds(withPerms(callers.guardian, Perm.COMMUNICATION_DIRECT, Perm.VIEW_FINANCIALS))).toEqual([
      'write-homeroom',
      'account-statement',
    ]);
    expect(await actionIds(callers.self)).toEqual(['my-grades']);
    // Without the permission the target would refuse them.
    expect(await actionIds(callers.teacher)).toEqual([]);
  });

  it('opens the gradebook on the teacher\'s own course', async () => {
    const teacher = withPerms(callers.teacher, Perm.MANAGE_GRADES);
    expect((await profile(teacher)).actions).toEqual([
      { id: 'open-gradebook', label: 'Abrir en libreta', link: '/teacher/gradebook', queryParams: { course: 'C1' } },
    ]);
  });

  it('offers no message when no guardian has an account', async () => {
    const [guardian] = ana.parents;
    ana.parents = [{ ...guardian, userId: null as unknown as string }];
    try {
      expect(await actionIds(callers.admin)).toEqual(['edit', 'report-card']);
    } finally {
      ana.parents = [guardian];
    }
  });

  it('names the homeroom teacher without leaking their account', async () => {
    const group = ana.classGroup;
    ana.classGroup = { ...group, teacher: { id: 't-home', firstName: 'Lucía', fatherName: 'Mora', userId: 'u-homeroom' } } as never;
    try {
      const result = await profile(callers.guardian);
      expect(result['homeroomTeacher']).toEqual({ id: 't-home', name: 'Lucía Mora' });
      expect(result['classGroup']).not.toHaveProperty('teacher');
    } finally {
      ana.classGroup = group;
    }
  });
});

describe('GET /students/:id/summary — same access as the profile (PPL-002-S01, FR .3)', () => {
  const stats = { scope: 'all' } as never;

  function endpoint(user: Caller) {
    const { service } = build(user);
    const summary = { summary: jest.fn().mockResolvedValue(stats) } as unknown as StudentSummaryService;
    const controller = new StudentsController(service, {} as never, {} as never, summary);
    const call = () => controller.summary({ user } as never, 'ana');
    return { call, summary: summary.summary as jest.Mock };
  }

  it.each([
    ['admin', callers.admin, 'all', []],
    ['teacher', callers.teacher, 'own', ['C1']],
    ['homeroom teacher', homeroom, 'all', []],
    ['guardian', callers.guardian, 'all', []],
    ['self', callers.self, 'all', []],
  ])('serves the %s, scoped like their profile', async (_row, user, grades, courseIds) => {
    const { call, summary } = endpoint(user);
    await expect(call()).resolves.toBe(stats);
    expect(summary).toHaveBeenCalledWith('ana', expect.objectContaining({ sections: expect.objectContaining({ grades }), courseIds }), user.userId);
  });

  it('serves office staff, who read no figures', async () => {
    const { call, summary } = endpoint(callers.staff);
    await call();
    expect(summary.mock.calls[0][1].sections.grades).toBe('none');
  });

  it.each([
    ['a teacher with no course or group of the student', { userId: 'u-nobody', role: 'TEACHER', organizationId: 'org-1' }],
    ['a teacher of another organization', { ...homeroom, organizationId: 'org-2' }],
    ['an admin of another organization', { ...callers.admin, organizationId: 'org-2' }],
    ['a classmate', { userId: 'u-bob', role: 'STUDENT', organizationId: 'org-1' }],
    ['an unlinked parent', { userId: 'u-other', role: 'PARENT', organizationId: 'org-1' }],
  ])('refuses %s with 403 and computes nothing', async (_who, user) => {
    const { call, summary } = endpoint(user);
    await expect(call()).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED, status: 403 }));
    expect(summary).not.toHaveBeenCalled();
  });
});

/**
 * PPL-002-S04: the profile's `health` section. Full access gets the record; every other row gets the
 * classroom alerts only (BR .7), and only the student never learns of the emergency plan.
 */
describe('student profile — structured health (PPL-002-S04)', () => {
  const LEAKS = ['Asma', 'O+', 'Ibuprofeno', 'student-health/', 'plan.pdf', 'h1', 'h2', 'showInClassroom', 'bloodType', 'medications'];

  it.each([
    ['staff', callers.staff, true],
    ['a course teacher', callers.teacher, true],
    ['the homeroom teacher', homeroom, true],
    ['the student', callers.self, false],
  ])('%s gets only the alerts: no hidden item, blood type, medications or plan key', async (_n, user, planFlag) => {
    const { health } = await profile(user);
    expect(health).toEqual({
      alerts: [{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA' }],
      ...(planFlag ? { hasEmergencyPlan: true } : {}),
    });
    expect(JSON.stringify(health)).not.toMatch(new RegExp(LEAKS.map((l) => l.replace(/[+/.]/g, '\\$&')).join('|')));
    expect(JSON.stringify(await profile(user))).not.toMatch(/Asma|Ibuprofeno|student-health\//);
  });

  it.each([
    ['admin', callers.admin],
    ['guardian', callers.guardian],
  ])('%s gets the full record with the alerts and no storage key', async (_n, user) => {
    const { health } = await profile(user);
    expect(health).toEqual({
      alerts: [{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA' }],
      hasEmergencyPlan: true,
      bloodType: 'O+',
      medications: 'Ibuprofeno',
      items: [
        { id: 'h1', kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true },
        { id: 'h2', kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false },
      ],
      emergencyPlan: { name: 'plan.pdf', mimeType: 'application/pdf' },
    });
    expect(JSON.stringify(health)).not.toContain('student-health/');
  });

  it('reports no plan and no alerts for a student without a record', async () => {
    const original = ana.health;
    (ana as Record<string, unknown>)['health'] = null;
    try {
      expect((await profile(callers.teacher)).health).toEqual({ alerts: [], hasEmergencyPlan: false });
      expect((await profile(callers.admin)).health).toMatchObject({ alerts: [], hasEmergencyPlan: false, items: [], emergencyPlan: null, bloodType: '' });
    } finally {
      (ana as Record<string, unknown>)['health'] = original;
    }
  });

  it('hides a plan-less alerts row from the plan link', async () => {
    const original = ana.health.emergencyPlanKey;
    (ana.health as Record<string, unknown>)['emergencyPlanKey'] = null;
    try {
      expect((await profile(callers.teacher)).health.hasEmergencyPlan).toBe(false);
    } finally {
      ana.health.emergencyPlanKey = original;
    }
  });
});

/** PPL-002-S05: learning supports (FR .12) are written by admins, read by teachers and guardians, and hidden from the rest. */
describe('student profile — learning supports (PPL-002-S05)', () => {
  const rows = Object.entries({ ...callers, homeroom }) as [string, Caller][];
  const writeRows = Object.entries(callers) as [StudentRow, Caller][];

  it.each([
    ['admin', 'edit'],
    ['staff', 'none'],
    ['teacher', 'view'],
    ['guardian', 'view'],
    ['self', 'none'],
  ] as const)('the %s row gets supports %s', (row, access) => {
    expect(sectionsFor(row).supports).toBe(access);
  });

  it('keeps supports view for a homeroom teacher and for upgraded staff or teacher rows', () => {
    expect(sectionsFor('teacher', true).supports).toBe('view');
    const all = [Perm.MANAGE_STUDENTS, Perm.MANAGE_PROFILE_PHOTOS, Perm.VIEW_STUDENT_HEALTH, Perm.VIEW_STUDENT_CONTACT];
    expect(sectionsFor('teacher', true, all).supports).toBe('view');
    expect(sectionsFor('staff', false, all).supports).toBe('none');
  });

  it.each(rows)('read: %s', async (name, user) => {
    const result = await profile(user);
    if (['admin', 'teacher', 'homeroom', 'guardian'].includes(name)) expect(result['accommodations']).toBe('Sentarla cerca de la pizarra');
    else expect(result).not.toHaveProperty('accommodations');
  });

  it('refuses a cross-organization admin and teacher on read', async () => {
    for (const user of [{ ...callers.admin, organizationId: 'org-2' }, { ...homeroom, organizationId: 'org-2' }]) {
      await expect(build(user).service.findOne('ana')).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
    }
  });

  describe('write', () => {
    it.each(writeRows.filter(([row]) => row !== 'admin'))('refuses %s with 403 and writes nothing', async (_row, user) => {
      const { service, prisma } = build(user);
      await expect(service.update('ana', { id: 'ana', accommodations: 'x' } as never)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.student.update).not.toHaveBeenCalled();
    });

    it('refuses an upgraded teacher and the homeroom teacher too', async () => {
      for (const user of [homeroom, { ...callers.teacher, permissions: [Perm.MANAGE_STUDENTS] }]) {
        const { service, prisma } = build(user);
        await expect(service.update('ana', { id: 'ana', accommodations: 'x' } as never)).rejects.toBeInstanceOf(ForbiddenException);
        expect(prisma.student.update).not.toHaveBeenCalled();
      }
    });

    it('saves it for an admin, trimmed, and allows clearing it', async () => {
      const { service, prisma } = build(callers.admin);
      await service.update('ana', { id: 'ana', accommodations: '  Más tiempo en pruebas  ' } as never);
      expect(prisma.student.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { accommodations: 'Más tiempo en pruebas' } }));
      await service.update('ana', { id: 'ana', accommodations: '' } as never);
      expect(prisma.student.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { accommodations: '' } }));
    });

    it('still lets staff save the rest of the record when the field is not sent', async () => {
      const { service, prisma } = build(callers.staff);
      await service.update('ana', { id: 'ana', phone: '555-0199' } as never);
      expect(prisma.student.update).toHaveBeenCalled();
    });

    it('does not echo the supports to staff in the update response', async () => {
      const { service } = build(callers.staff);
      const updated = (await service.update('ana', { id: 'ana', phone: '555-0199' } as never)) as Record<string, unknown>;
      expect(updated).not.toHaveProperty('accommodations');
    });

    it('refuses a cross-organization admin before writing', async () => {
      const { service, prisma } = build({ ...callers.admin, organizationId: 'org-2' });
      await expect(service.update('ana', { id: 'ana', accommodations: 'x' } as never)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.student.update).not.toHaveBeenCalled();
    });

    it.each(writeRows.filter(([row]) => row !== 'admin'))('create refuses %s with 403 before anything is written', async (_row, user) => {
      const { service, prisma } = build(user);
      await expect(service.create({ accommodations: 'x' } as never)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('length (2,000 characters)', () => {
    const pipe = new ValidationPipe({ transform: true });
    const check = (accommodations: unknown) => pipe.transform({ accommodations }, { type: 'body', metatype: CreateStudentInput });

    it('accepts 2,000 characters, trims, and treats the field as optional', async () => {
      await expect(check('a'.repeat(2000))).resolves.toBeDefined();
      expect(((await check('  hola  ')) as CreateStudentInput).accommodations).toBe('hola');
      await expect(pipe.transform({}, { type: 'body', metatype: CreateStudentInput })).resolves.toBeDefined();
    });

    it('refuses 2,001 characters with 400', async () => {
      await expect(check('a'.repeat(2001))).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

/**
 * PPL-002-S06: the household is where the family address and home phone live (FR .9, BR .4). The profile carries it
 * for the rows whose `contact` section is full; admins edit, nobody else does (PPL-001 matrix, "Family address and phones").
 */
describe('student profile — household (PPL-002-S06)', () => {
  const rowsTable = Object.entries({ ...callers, homeroom }) as [string, Caller][];

  it.each([
    ['admin', 'edit'],
    ['staff', 'view'],
    ['guardian', 'view'],
    ['self', 'view'],
    ['teacher', 'none'],
    ['homeroom', 'none'],
  ])('gives the %s row household: %s', async (name, access) => {
    const user = rowsTable.find(([n]) => n === name)![1];
    expect((await profile(user)).sections.household).toBe(access);
  });

  it('follows the contact section: the household is hidden exactly where contact is', () => {
    for (const row of ['admin', 'staff', 'teacher', 'guardian', 'self'] as const) {
      const sections = sectionsFor(row);
      expect(sections.household === 'none').toBe(sections.contact === 'none');
    }
    // A permission upgrade never opens the household to the teacher row.
    expect(sectionsFor('teacher', true, [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_CONTACT]).household).toBe('none');
    // Only the admin row edits.
    expect((['admin', 'staff', 'teacher', 'guardian', 'self'] as const).filter((row) => sectionsFor(row).household === 'edit')).toEqual(['admin']);
  });

  it.each(['admin', 'staff', 'guardian', 'self'])('returns the household with its address and phone to %s, and no address on the student', async (name) => {
    const result = await profile(rowsTable.find(([n]) => n === name)![1]);
    expect(result.household).toMatchObject({ id: 'H1', name: 'Familia Pérez Ruiz', address: 'Calle 1', phone: '555-0100', siblings: [] });
    expect(result).not.toHaveProperty('address');
  });

  it.each(['teacher', 'homeroom'])('omits the household for %s, and never selects it from the database', async (name) => {
    const user = rowsTable.find(([n]) => n === name)![1];
    expect(await profile(user)).not.toHaveProperty('household');
    const { service, prisma } = build(user);
    await service.findOne('ana');
    const [{ select }] = prisma.student.findUniqueOrThrow.mock.calls[0] as unknown as [{ select: Select }];
    expect(select).not.toHaveProperty('household');
    expect(prisma.student.findMany).not.toHaveBeenCalled();
  });

  it('shows Revisar dirección to the admin only', async () => {
    expect((await profile(callers.admin)).household.addressNeedsReview).toBe(true);
    for (const user of [callers.staff, callers.guardian, callers.self]) {
      expect((await profile(user)).household).not.toHaveProperty('addressNeedsReview');
    }
  });

  it("lists the household's other students the caller could open, from the viewed student's organization", async () => {
    const { service, prisma } = build(callers.admin);
    prisma.student.findMany.mockResolvedValueOnce([
      { id: 'luis', firstName: 'Luis', fatherName: 'Pérez', organizationId: 'org-1', userId: null, school: { id: 'SB', name: 'Colegio B' }, classGroup: { id: 'G9', name: '2B', teacher: null }, parents: [] },
    ]);
    const result = (await service.findOne('ana')) as Record<string, any>;
    expect(result.household.siblings).toEqual([{ id: 'luis', name: 'Luis Pérez', school: { id: 'SB', name: 'Colegio B' }, group: { id: 'G9', name: '2B' } }]);
    expect(prisma.student.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.student.findMany.mock.calls[0][0]).toMatchObject({ where: { householdId: 'H1', organizationId: 'org-1', id: { not: 'ana' } } });
  });

  describe('update — the household is checked only when the request changes it (BR .4)', () => {
    const data = (prisma: ReturnType<typeof build>['prisma']) => (prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;

    it('lets an admin move the student to another household of the organization', async () => {
      const { service, prisma } = build(callers.admin);
      await service.update('ana', { id: 'ana', householdId: 'H2' } as never);
      expect(data(prisma)).toEqual({ householdId: 'H2' });
      expect(prisma.household.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'H2', organizationId: 'org-1' } }));
    });

    it('refuses a household of another organization with 404, before writing', async () => {
      const { service, prisma } = build(callers.admin);
      await expect(service.update('ana', { id: 'ana', householdId: 'H-other' } as never)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.student.update).not.toHaveBeenCalled();
    });

    it('refuses to clear the household: 400 "Asigna un hogar al estudiante."', async () => {
      for (const blank of ['', '  ', null]) {
        const { service, prisma } = build(callers.admin);
        await expect(service.update('ana', { id: 'ana', householdId: blank } as never)).rejects.toMatchObject({
          message: 'Asigna un hogar al estudiante.',
          response: expect.objectContaining({ missingFields: ['householdId'] }),
        });
        expect(prisma.student.update).not.toHaveBeenCalled();
      }
    });

    it('does not check the household when the request leaves it out, and resending the current one is a no-op', async () => {
      const first = build(callers.admin);
      await first.service.update('ana', { id: 'ana', firstName: 'Ana' } as never);
      expect(data(first.prisma)).toEqual({ firstName: 'Ana' });
      expect(first.prisma.household.findFirst).not.toHaveBeenCalled();

      const second = build(callers.staff);
      await second.service.update('ana', { id: 'ana', firstName: 'Ana', householdId: 'H1' } as never);
      expect(data(second.prisma)).toEqual({ firstName: 'Ana' });
      expect(second.prisma.household.findFirst).not.toHaveBeenCalled();
    });

    it('refuses staff moving a student to another household: only admins edit households', async () => {
      const { service, prisma } = build(callers.staff);
      await expect(service.update('ana', { id: 'ana', householdId: 'H2' } as never)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.student.update).not.toHaveBeenCalled();
    });

    it('never writes the student address, whatever the body sends', async () => {
      const { service, prisma } = build(callers.admin);
      await service.update('ana', { id: 'ana', firstName: 'Ana', address: 'Calle 99' } as never);
      expect(data(prisma)).not.toHaveProperty('address');
    });
  });

  describe('guardian link and unlink (Vincular acudiente existente, Desvincular)', () => {
    it.each([
      ['admin', callers.admin],
      ['staff', callers.staff],
    ])('lets %s link and unlink a guardian of the organization', async (_row, user) => {
      const { service, prisma } = build(user);
      const linked = await service.linkGuardian('ana', 'p1');
      expect(prisma.parent.update).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'p1' }, data: { students: { connect: { id: 'ana' } } } }));
      expect(linked).toEqual([expect.objectContaining({ id: 'p1' })]);
      await service.unlinkGuardian('ana', 'p1');
      expect(prisma.parent.update).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'p1' }, data: { students: { disconnect: { id: 'ana' } } } }));
    });

    it("gives a guardian without a household the student's", async () => {
      const { service, prisma } = build(callers.admin);
      await service.linkGuardian('ana', 'p3');
      expect(prisma.parent.update).toHaveBeenCalledWith(expect.objectContaining({ data: { students: { connect: { id: 'ana' } }, householdId: 'H1' } }));
    });

    it("answers 404 for a guardian of another organization, and links nothing", async () => {
      const { service, prisma } = build(callers.admin);
      await expect(service.linkGuardian('ana', 'p9')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.unlinkGuardian('ana', 'p9')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.parent.update).not.toHaveBeenCalled();
    });

    it.each([
      ['a teacher', callers.teacher],
      ['the student', callers.self],
      ['a guardian', callers.guardian],
      ['an admin of another organization', { ...callers.admin, organizationId: 'org-2' }],
    ])('refuses %s with 403', async (_who, user) => {
      const { service, prisma } = build(user);
      await expect(service.linkGuardian('ana', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.unlinkGuardian('ana', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.parent.update).not.toHaveBeenCalled();
    });

    it('guards the routes with MANAGE_STUDENTS', () => {
      for (const method of ['linkGuardian', 'unlinkGuardian'] as const) {
        expect(Reflect.getMetadata(PERMISSIONS_KEY, StudentsController.prototype[method] as object)).toEqual([Perm.MANAGE_STUDENTS]);
      }
    });
  });
});
