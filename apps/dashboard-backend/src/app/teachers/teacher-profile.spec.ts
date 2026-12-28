// Serve the auth guards/decorators from source (the `@/auth` barrel loads better-auth's ESM build)
// and stub the heavy collaborators of the teachers module.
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
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {}, EnrollmentSource: { PLAN: 'PLAN', MANUAL: 'MANUAL' } }));
jest.mock('bcrypt', () => ({}));

import { DEFAULT_ROLE_PERMISSIONS, Perm } from '@/auth';
import { Logger } from '@nestjs/common';
import { matchTeacherRow, teacherSectionsFor, unreadableTeacherFields, writableTeacherData } from './teacher-profile';
import { TEACHER_NO_ACCESS, TEACHER_ORG_DENIED, TeachersService } from './teachers.service';

/**
 * PPL-001-S02: a teacher profile returns only the sections the caller's row of the matrix allows
 * (FR .3 / .5, BR .1 / .3), private details are never overwritten by a caller who can't read them,
 * and reads of private details are logged (FR .6).
 */

// Org 1: teacher T1 (user u-teach) teaches K1 (subject S1) and K2 (S2), and leads group G1.
// Ana (u-ana, parent u-parent) is in G1 and takes K1. Bob (u-bob, parent u-parent2) is in G3 and takes K2.
// Cris (u-cris, parent u-parent3) takes only a course of another teacher.
const T1 = {
  id: 'T1',
  firstName: 'Tomás',
  middleName: 'J',
  fatherName: 'Rojas',
  motherName: 'Díaz',
  gender: 'MALE',
  organizationId: 'org-1',
  userId: 'u-teach',
  title: 'Dra.',
  employeeCode: 'EMP-0417',
  education: [
    { id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015, position: 0 },
    { id: 'E2', degree: 'Maestría en Educación', institution: '', year: null, position: 1 },
  ],
  bio: 'Matemáticas',
  teacherSince: 2010,
  hiredAt: new Date('2015-01-01T12:00:00.000Z'),
  officeHours: 'Lunes 3pm',
  acceptsParentMessages: true,
  createdAt: 'then',
  updatedAt: 'then',
  private: {
    teacherId: 'T1',
    documentId: '8-111-2222',
    birthDate: new Date('1980-05-20T12:00:00.000Z'),
    address: 'Av. 1',
    phoneNumber: '555-0001',
    personalEmail: 'tomas@personal.test',
    shareBirthday: false,
  },
  user: {
    id: 'u-teach',
    name: 'Tomás Rojas',
    image: null,
    color: 'blue',
    email: 'tomas@school.test',
    emailVerified: true,
    password: 'hash',
    roleId: 'r-teacher',
    role: { name: 'TEACHER', organizationId: null, permissions: [{ descriptiveId: 'VIEW_TEACHERS', description: 'x' }] },
  },
  classGroups: [
    { id: 'G1', name: '5A', _count: { students: 24 } },
    { id: 'G2', name: '5B', _count: { students: 22 } },
  ],
  // K1 is taken by 5A (2 students) and 5B (1); K2 by nobody yet. Slots are Mon/Wed for 5A and Fri for 5B.
  courses: [
    {
      id: 'K1',
      name: 'Matemáticas 5',
      shortName: 'MAT5',
      subject: { name: 'Matemáticas' },
      weeklySchedules: [
        { classGroupId: 'G1', weekday: 'WEDNESDAY' },
        { classGroupId: 'G1', weekday: 'MONDAY' },
        { classGroupId: 'G2', weekday: 'FRIDAY' },
      ],
      enrollments: [
        { student: { classGroupId: 'G1', classGroup: { name: '5A' } } },
        { student: { classGroupId: 'G1', classGroup: { name: '5A' } } },
        { student: { classGroupId: 'G2', classGroup: { name: '5B' } } },
      ],
    },
    { id: 'K2', name: 'Geometría 5', shortName: 'GEO5', subject: { name: 'Geometría' }, weeklySchedules: [], enrollments: [] },
  ],
  subjects: [
    { id: 'S1', name: 'Matemáticas' },
    { id: 'S2', name: 'Geometría' },
  ],
};

const STUDENTS = [
  { firstName: 'Ana', userId: 'u-ana', parentUserIds: ['u-parent'], classGroupId: 'G1', classGroup: { name: '5A', teacherId: 'T1' }, enrolled: [{ id: 'K1', subjectId: 'S1', teacherId: 'T1' }] },
  { firstName: 'Bob', userId: 'u-bob', parentUserIds: ['u-parent2'], classGroupId: 'G3', classGroup: { name: '5C', teacherId: 'T9' }, enrolled: [{ id: 'K2', subjectId: 'S2', teacherId: 'T1' }] },
  { firstName: 'Cris', userId: 'u-cris', parentUserIds: ['u-parent3'], classGroupId: 'G4', classGroup: { teacherId: 'T9' }, enrolled: [{ id: 'K7', subjectId: 'S7', teacherId: 'T9' }] },
];

type Select = Record<string, unknown>;

/** Minimal stand-in for Prisma's `select`: returns only the selected columns and `id in` filtered relations. */
function project(record: Record<string, any>, select: Select): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(select)) {
    const value = record[key];
    if (spec === true) out[key] = value;
    else if (spec && typeof spec === 'object') {
      const opts = spec as { select?: Select; where?: { id?: { in: string[] } } };
      const rows = Array.isArray(value) && opts.where?.id?.in ? value.filter((v: { id: string }) => opts.where!.id!.in.includes(v.id)) : value;
      if (opts.select && Array.isArray(rows)) out[key] = rows.map((row) => project(row, opts.select!));
      else if (opts.select) out[key] = rows ? project(rows, opts.select) : rows;
      else out[key] = rows;
    }
  }
  return out;
}

function fakePrisma() {
  return {
    teacherPrivate: {
      // The colleague's birthday lookup: only when the teacher shares it.
      findFirst: jest.fn(async ({ where, select }: { where: { teacherId: string; shareBirthday: boolean }; select: Select }) =>
        where.teacherId === 'T1' && T1.private.shareBirthday === where.shareBirthday ? project(T1.private, select) : null,
      ),
    },
    teacher: {
      findUnique: jest.fn(async ({ where, select }: { where: { id: string }; select: Select }) =>
        where.id === 'T1' ? project(T1, select) : null,
      ),
      update: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'T1', ...(data as object), user: { id: 'u-teach', email: 'tomas@school.test' } })),
    },
    student: {
      findMany: jest.fn(async ({ where }: { where: { OR: { userId?: string; parents?: { some: { userId: string } } }[] } }) => {
        const userId = where.OR[0].userId;
        return STUDENTS.filter((s) => s.userId === userId || s.parentUserIds.includes(userId as string)).map((s) => ({
          firstName: s.firstName,
          classGroupId: s.classGroupId,
          classGroup: s.classGroup,
          courseEnrollments: s.enrolled.filter((c) => c.teacherId === 'T1').map((course) => ({ course })),
        }));
      }),
    },
    profileAccessLog: { createMany: jest.fn(async (_args: unknown) => ({ count: 0 })) },
    user: { update: jest.fn() },
  };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };

function build(user: Caller) {
  const prisma = fakePrisma();
  const service = new TeachersService(prisma as never, { user } as never);
  return { service, prisma, user: { permissions: [], ...user } };
}

const callers = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  self: { userId: 'u-teach', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  colleague: { userId: 'u-col', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  colleagueWithPrivate: { userId: 'u-col', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.VIEW_STAFF_PRIVATE] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  student: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
} satisfies Record<string, Caller>;

const profile = async (caller: Caller, id = 'T1') => {
  const { service, user } = build(caller);
  return (await service.findProfile(user as never, id)) as Record<string, any>;
};
const PRIVATE = ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail'];
const PRIVATE_ALL = [...PRIVATE, 'shareBirthday'];
const share = (on: boolean) => {
  T1.private.shareBirthday = on;
};
afterEach(() => share(false));
const ids = (list: { id: string }[]) => list.map((i) => i.id);

describe('teacher profile — which row the caller gets', () => {
  const facts = { organizationId: 'org-1', userId: 'u-teach' };
  const user = (over: Partial<Caller>) => ({ userId: 'u-x', role: 'TEACHER', organizationId: 'org-1', ...over });

  it.each([
    ['admin', user({ role: 'ORG_ADMIN' }), 'admin'],
    ['an ADMIN', user({ role: 'ADMIN' }), 'admin'],
    ['a SYSADMIN', user({ role: 'sysadmin' }), 'admin'],
    ['the teacher, even as an admin', user({ userId: 'u-teach', role: 'ORG_ADMIN' }), 'admin'],
    ['self', user({ userId: 'u-teach' }), 'self'],
    ['a parent', user({ role: 'PARENT' }), 'family'],
    ['a student', user({ role: 'STUDENT' }), 'family'],
    ['a colleague', user({}), 'colleague'],
    ['office staff', user({ role: 'STAFF' }), 'colleague'],
    ['a custom role', user({ role: 'Secretaría' }), 'colleague'],
  ])('resolves %s', (_who, caller, row) => {
    expect(matchTeacherRow(caller, facts)).toBe(row);
  });

  it('refuses another organization, whatever the role', () => {
    for (const role of ['ORG_ADMIN', 'TEACHER', 'PARENT', 'STUDENT']) {
      expect(matchTeacherRow(user({ role, organizationId: 'org-2' }), facts)).toBeNull();
    }
    expect(matchTeacherRow(user({ organizationId: null }), facts)).toBeNull();
  });

  it('does not make a teacher without an account their own self', () => {
    expect(matchTeacherRow(user({ userId: 'u-x' }), { organizationId: 'org-1', userId: null })).toBe('colleague');
  });
});

describe('teacher profile — title, education and employee code (PPL-003-S03)', () => {
  it.each([
    ['an admin', callers.admin],
    ['the teacher', callers.self],
    ['a colleague', callers.colleague],
  ])('gives %s the employee code, the title and the education in order', async (_who, caller) => {
    const p = await profile(caller);
    expect(p).toMatchObject({ title: 'Dra.', employeeCode: 'EMP-0417', bio: 'Matemáticas' });
    expect(p['education']).toEqual([
      { id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015 },
      { id: 'E2', degree: 'Maestría en Educación', institution: '', year: null },
    ]);
  });

  it.each([
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('never gives %s the employee code, but shows the title and the education (FR .4)', async (_who, caller) => {
    const p = await profile(caller);
    expect(p).not.toHaveProperty('employeeCode');
    expect(p).toMatchObject({ title: 'Dra.' });
    expect(p['education']).toHaveLength(2);
    expect(p['education'][0]).toEqual({ id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015 });
  });

  it('asks the database for the education ordered by position and for the code only outside family', async () => {
    const select = async (caller: Caller) => {
      const { service, prisma, user } = build(caller);
      await service.findProfile(user as never, 'T1');
      return (prisma.teacher.findUnique.mock.calls[prisma.teacher.findUnique.mock.calls.length - 1]?.[0] as unknown as { select: Record<string, any> }).select;
    };
    expect((await select(callers.admin))['education'].orderBy).toEqual({ position: 'asc' });
    expect(await select(callers.admin)).toHaveProperty('employeeCode', true);
    expect(await select(callers.guardian)).not.toHaveProperty('employeeCode');
  });

  it('gives the roleId (for the form) only to whoever may change the role', async () => {
    expect((await profile(callers.admin))['user']).toMatchObject({ roleId: 'r-teacher' });
    expect((await profile({ ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] }))['user']).toMatchObject({ roleId: 'r-teacher' });
    expect((await profile(callers.self))['user']).not.toHaveProperty('roleId');
    expect((await profile(callers.colleague))['user']).not.toHaveProperty('roleId');
  });
});

describe('teacher profile — sections map (FR .5)', () => {
  it.each([
    ['admin', callers.admin, { photo: 'edit', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'full', stats: true }],
    ['self', callers.self, { photo: 'edit', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'self', stats: true }],
    ['colleague', callers.colleague, { photo: 'view', private: 'none', birthday: 'none', workEmail: true, courses: 'all', edit: 'none', stats: false }],
    ['colleague with VIEW_STAFF_PRIVATE', callers.colleagueWithPrivate, { photo: 'view', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'none', stats: false }],
    ['guardian', callers.guardian, { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none', stats: false }],
    ['student', callers.student, { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none', stats: false }],
  ])('%s', async (_row, caller, sections) => {
    expect((await profile(caller)).sections).toEqual(sections);
  });

  it('does not let VIEW_STAFF_PRIVATE open private details to family or change admin and self', () => {
    expect(teacherSectionsFor('family', [Perm.VIEW_STAFF_PRIVATE]).private).toBe('none');
    expect(teacherSectionsFor('self', []).private).toBe('full');
    expect(teacherSectionsFor('admin', []).private).toBe('full');
  });

  it('gives the stats flag to admin, self and a MANAGE_TEACHERS holder, never to a plain colleague or family (PPL-003-S05)', () => {
    expect(teacherSectionsFor('admin').stats).toBe(true);
    expect(teacherSectionsFor('self', []).stats).toBe(true);
    expect(teacherSectionsFor('colleague', [Perm.MANAGE_TEACHERS]).stats).toBe(true);
    expect(teacherSectionsFor('colleague', [Perm.VIEW_STAFF_PRIVATE]).stats).toBe(false);
    expect(teacherSectionsFor('colleague', []).stats).toBe(false);
    expect(teacherSectionsFor('family', [Perm.MANAGE_TEACHERS]).stats).toBe(false);
  });

  it('opens the birthday to a colleague only as day and month, and only when shared; never to family', () => {
    expect(teacherSectionsFor('colleague', [], true).birthday).toBe('dayMonth');
    expect(teacherSectionsFor('colleague', [], false).birthday).toBe('none');
    expect(teacherSectionsFor('colleague', [Perm.VIEW_STAFF_PRIVATE], false).birthday).toBe('full');
    expect(teacherSectionsFor('family', [Perm.VIEW_STAFF_PRIVATE], true).birthday).toBe('none');
    expect(teacherSectionsFor('colleague', [], true).private).toBe('none');
  });
});

describe('teacher profile — hidden sections are absent, not empty (BR .1)', () => {
  describe.each([
    ['bio', ['admin', 'self', 'colleague', 'colleagueWithPrivate', 'guardian', 'student']],
    ['teacherSince', ['admin', 'self', 'colleague', 'guardian', 'student']],
    ['hiredAt', ['admin', 'self', 'colleague', 'guardian', 'student']],
    ['officeHours', ['admin', 'self', 'colleague', 'guardian', 'student']],
    ['acceptsParentMessages', ['admin', 'self', 'colleague', 'guardian', 'student']],
  ])('%s', (field, present) => {
    it.each(present)('is returned to %s', async (name) => {
      expect(await profile(callers[name as keyof typeof callers])).toHaveProperty(field);
    });
  });

  describe.each(PRIVATE_ALL)('private.%s', (field) => {
    it.each(['admin', 'self', 'colleagueWithPrivate'])('is returned to %s, inside `private`', async (name) => {
      const result = await profile(callers[name as keyof typeof callers]);
      expect(result.private).toHaveProperty(field);
      expect(result).not.toHaveProperty(field);
    });
    it.each(['colleague', 'guardian', 'student'])('is absent for %s, with no `private` at all', async (name) => {
      const result = await profile(callers[name as keyof typeof callers]);
      expect(result).not.toHaveProperty('private');
      expect(result).not.toHaveProperty(field);
    });
  });

  it.each([
    ['admin', callers.admin, true],
    ['self', callers.self, true],
    ['colleague', callers.colleague, true],
    ['guardian', callers.guardian, false],
    ['student', callers.student, false],
  ])('work email for %s', async (_n, caller, shown) => {
    const { user } = await profile(caller);
    expect('email' in user).toBe(shown);
    expect('emailVerified' in user).toBe(shown);
  });

  it.each(Object.entries(callers))('limits the user to display fields for %s, never a password', async (_n, caller) => {
    const { user } = await profile(caller);
    expect(Object.keys(user)).toEqual(expect.arrayContaining(['id', 'name', 'image', 'color']));
    expect(Object.keys(user)).not.toContain('password');
  });

  it('gives a colleague no birthday, birth date or private record while the teacher does not share it', async () => {
    for (const caller of [callers.colleague, callers.guardian, callers.student]) {
      const result = await profile(caller);
      expect(JSON.stringify(result)).not.toContain('1980');
      for (const key of ['birthday', 'private', 'birthDate', ...PRIVATE]) expect(result).not.toHaveProperty(key);
    }
    expect((await profile(callers.colleague)).sections.birthday).toBe('none');
  });

  it('gives a colleague only { day, month } once the teacher shares it: no year, no other private field', async () => {
    share(true);
    const result = await profile(callers.colleague);
    expect(result.birthday).toEqual({ day: 20, month: 5 });
    expect(result.sections).toMatchObject({ private: 'none', birthday: 'dayMonth' });
    for (const key of ['private', 'birthDate', ...PRIVATE_ALL]) expect(result).not.toHaveProperty(key);
    const json = JSON.stringify(result);
    for (const leaked of ['1980', '8-111-2222', 'Av. 1', '555-0001', 'tomas@personal.test']) expect(json).not.toContain(leaked);
  });

  it('turning the switch off takes the birthday away again', async () => {
    share(true);
    expect(await profile(callers.colleague)).toHaveProperty('birthday');
    share(false);
    expect(await profile(callers.colleague)).not.toHaveProperty('birthday');
  });

  it('never gives family a birthday, even when it is shared; the work email stays out too', async () => {
    share(true);
    for (const caller of [callers.guardian, callers.student]) {
      const result = await profile(caller);
      for (const key of ['birthday', 'private', 'birthDate', ...PRIVATE_ALL]) expect(result).not.toHaveProperty(key);
      expect(result.user).not.toHaveProperty('email');
      expect(JSON.stringify(result)).not.toContain('personal.test');
    }
  });

  it('the day and month are those of the stored calendar day, whatever the server time zone', async () => {
    share(true);
    const original = T1.private.birthDate;
    T1.private.birthDate = new Date('2000-01-01T12:00:00.000Z');
    expect((await profile(callers.colleague)).birthday).toEqual({ day: 1, month: 1 });
    T1.private.birthDate = new Date('1999-12-31T12:00:00.000Z');
    expect((await profile(callers.colleague)).birthday).toEqual({ day: 31, month: 12 });
    T1.private.birthDate = original;
  });

  it('shows the whole birthday inside `private` to those who read the record, not a separate `birthday`', async () => {
    share(true);
    for (const caller of [callers.admin, callers.self, callers.colleagueWithPrivate]) {
      const result = await profile(caller);
      expect(result).not.toHaveProperty('birthday');
      expect(result.private.birthDate).toEqual(new Date('1980-05-20T12:00:00.000Z'));
      expect(result.private.shareBirthday).toBe(true);
    }
  });

  it('selects only allowed columns from the database, not just filters afterwards', async () => {
    for (const caller of [callers.colleague, callers.guardian]) {
      const { service, prisma, user } = build(caller);
      await service.findProfile(user as never, 'T1');
      const [{ select }] = prisma.teacher.findUnique.mock.calls[1] as unknown as [{ select: Select }];
      for (const column of [...PRIVATE_ALL, 'private']) expect(select).not.toHaveProperty(column);
      expect(select).not.toHaveProperty('assignments');
    }
    for (const caller of [callers.admin, callers.self, callers.colleagueWithPrivate]) {
      const { service, prisma, user } = build(caller);
      await service.findProfile(user as never, 'T1');
      const [{ select }] = prisma.teacher.findUnique.mock.calls[1] as unknown as [{ select: Select }];
      expect(select).toHaveProperty('private.select');
      for (const column of PRIVATE_ALL) expect((select['private'] as { select: Select }).select).toHaveProperty(column, true);
    }
  });

  it('reads the private record for a colleague only to ask whether the birthday is shared, and for no one else', async () => {
    const colleague = build(callers.colleague);
    await colleague.service.findProfile(colleague.user as never, 'T1');
    expect(colleague.prisma.teacherPrivate.findFirst).toHaveBeenCalledWith({ where: { teacherId: 'T1', shareBirthday: true }, select: { birthDate: true } });
    for (const caller of [callers.admin, callers.self, callers.colleagueWithPrivate, callers.guardian, callers.student]) {
      const { service, prisma, user } = build(caller);
      await service.findProfile(user as never, 'T1');
      expect(prisma.teacherPrivate.findFirst).not.toHaveBeenCalled();
    }
    // A refused caller reads nothing.
    const other = build({ ...callers.colleague, organizationId: 'org-2' });
    await other.service.findProfile(other.user as never, 'T1').catch(() => undefined);
    expect(other.prisma.teacherPrivate.findFirst).not.toHaveBeenCalled();
  });
});

describe('teacher profile — courses by relationship (BR .3)', () => {
  it.each([
    ['admin', callers.admin],
    ['self', callers.self],
    ['colleague', callers.colleague],
  ])('%s sees every course, subject and group', async (_n, caller) => {
    const result = await profile(caller);
    expect(ids(result.courses)).toEqual(['K1', 'K2']);
    expect(ids(result.subjects)).toEqual(['S1', 'S2']);
    expect(ids(result.classGroups)).toEqual(['G1', 'G2']);
  });

  it("a guardian sees only the courses, subjects and groups of their child's link", async () => {
    const result = await profile(callers.guardian);
    expect(ids(result.courses)).toEqual(['K1']);
    expect(ids(result.subjects)).toEqual(['S1']);
    expect(ids(result.classGroups)).toEqual(['G1']);
  });

  it('a student sees only their own link', async () => {
    const result = await profile(callers.student);
    expect(ids(result.courses)).toEqual(['K1']);
    expect(ids(result.classGroups)).toEqual(['G1']);
  });

  it('a guardian of a child in a course (not homeroom) sees the course and subject, no group', async () => {
    const result = await profile({ ...callers.guardian, userId: 'u-parent2' });
    expect(ids(result.courses)).toEqual(['K2']);
    expect(ids(result.subjects)).toEqual(['S2']);
    expect(result.classGroups).toEqual([]);
  });

  it('a guardian of a homeroom child with no course of the teacher is allowed, with the group only', async () => {
    const { service, prisma, user } = build(callers.guardian);
    prisma.student.findMany.mockResolvedValueOnce([
      { classGroupId: 'G1', classGroup: { teacherId: 'T1' }, courseEnrollments: [] },
    ] as never);
    const result = (await service.findProfile(user as never, 'T1')) as Record<string, any>;
    expect(ids(result.classGroups)).toEqual(['G1']);
    expect(result.courses).toEqual([]);
  });

  it.each([
    ['a parent with no child of the teacher', { ...callers.guardian, userId: 'u-parent3' }],
    ['an unlinked parent', { ...callers.guardian, userId: 'u-other' }],
    ['a student with no course of the teacher', { ...callers.student, userId: 'u-cris' }],
    ['a classmate of nobody', { ...callers.student, userId: 'u-zed' }],
  ])('refuses %s with "No tienes acceso a este docente."', async (_who, caller) => {
    const { service, user } = build(caller);
    await expect(service.findProfile(user as never, 'T1')).rejects.toEqual(expect.objectContaining({ message: TEACHER_NO_ACCESS }));
    expect(TEACHER_NO_ACCESS).toBe('No tienes acceso a este docente.');
  });

  it('refuses a family member of another organization, and does not read the record', async () => {
    for (const caller of [{ ...callers.guardian, organizationId: 'org-2' }, { ...callers.student, organizationId: 'org-2' }]) {
      const { service, prisma, user } = build(caller);
      await expect(service.findProfile(user as never, 'T1')).rejects.toEqual(expect.objectContaining({ message: TEACHER_ORG_DENIED }));
      expect(prisma.student.findMany).not.toHaveBeenCalled();
      expect(prisma.teacher.findUnique).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    ['an admin', callers.admin],
    ['a colleague', callers.colleague],
    ['the teacher', callers.self],
  ])('refuses %s of another organization', async (_who, caller) => {
    const { service, user } = build({ ...caller, organizationId: 'org-2' });
    await expect(service.findProfile(user as never, 'T1')).rejects.toEqual(expect.objectContaining({ message: TEACHER_ORG_DENIED }));
  });

  it('refuses a colleague role without VIEW_TEACHERS, and a missing teacher is 404', async () => {
    const { service, user } = build({ ...callers.colleague, permissions: [] });
    await expect(service.findProfile(user as never, 'T1')).rejects.toEqual(expect.objectContaining({ message: TEACHER_NO_ACCESS }));
    await expect(build(callers.admin).service.findProfile(callers.admin as never, 'T404')).rejects.toEqual(
      expect.objectContaining({ message: 'Docente no encontrado' }),
    );
  });
});

describe('teacher update — never writes what the caller could not read', () => {
  const body = {
    id: 'T1',
    firstName: 'Tomás',
    bio: 'Nuevo',
    documentId: '9-999-9999',
    birthDate: new Date('1981-02-03T12:00:00.000Z'),
    address: 'x',
    phoneNumber: 'y',
    personalEmail: 'z',
    shareBirthday: true,
    email: 'tomas@school.test',
  };
  // The birthday switch is the teacher's alone (BR .6): only the teacher's own request carries it.
  const bodyFor = (caller: Caller) => (caller.userId === 'u-teach' ? body : (({ shareBirthday: _s, ...rest }) => rest)(body));
  const written = async (caller: Caller) => {
    const { service, prisma, user } = build(caller);
    await service.update('T1', bodyFor(caller) as never, user as never);
    return (prisma.teacher.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
  };

  it.each([
    ['a colleague without VIEW_STAFF_PRIVATE', { ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] }],
    ['a parent holding MANAGE_TEACHERS', { ...callers.guardian, permissions: [Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
  ])('drops private fields for %s, keeps the rest', async (_n, caller) => {
    const data = await written(caller);
    expect(data).toEqual({ firstName: 'Tomás', bio: 'Nuevo' });
    expect(data).not.toHaveProperty('private');
  });

  it.each([
    ['an admin', callers.admin],
    ['the teacher', { ...callers.self, permissions: [Perm.MANAGE_TEACHERS] }],
    ['a colleague with VIEW_STAFF_PRIVATE', { ...callers.colleagueWithPrivate, permissions: [Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
  ])('writes everything for %s', async (_n, caller) => {
    const data = await written(caller);
    // The personal details go to the private record, not to the teacher row.
    expect(data).toMatchObject({ firstName: 'Tomás', bio: 'Nuevo' });
    expect(data).not.toHaveProperty('id');
    for (const field of PRIVATE_ALL) expect(data).not.toHaveProperty(field);
    const everything = { documentId: '9-999-9999', birthDate: new Date('1981-02-03T12:00:00.000Z'), address: 'x', phoneNumber: 'y', personalEmail: 'z' };
    expect(data['private']).toEqual({ update: caller.userId === 'u-teach' ? { ...everything, shareBirthday: true } : everything });
  });

  it.each([
    ['an admin', callers.admin],
    ['a MANAGE_TEACHERS holder', { ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
    ['a MANAGE_TEACHERS holder without VIEW_STAFF_PRIVATE', { ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] }],
    ['a VIEW_STAFF_PRIVATE holder', { ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
  ])('refuses shareBirthday from %s with 403, and writes nothing (BR .6)', async (_n, caller) => {
    for (const shareBirthday of [true, false]) {
      const { service, prisma, user } = build(caller);
      await expect(service.update('T1', { id: 'T1', bio: 'x', shareBirthday } as never, user as never)).rejects.toMatchObject({
        status: 403,
        message: 'Solo la docente puede cambiar esta opción.',
      });
      expect(prisma.teacher.update).not.toHaveBeenCalled();
    }
  });

  it('lets an ORG_ADMIN who is the teacher change shareBirthday on their own record', async () => {
    const { service, prisma, user } = build({ ...callers.admin, userId: 'u-teach' });
    await service.update('T1', { id: 'T1', shareBirthday: true } as never, user as never);
    expect((prisma.teacher.update.mock.calls[0] as unknown as [{ data: unknown }])[0].data).toEqual({ private: { update: { shareBirthday: true } } });
  });

  it('lets the teacher change it', async () => {
    const { service, prisma, user } = build(callers.self);
    await service.update('T1', { id: 'T1', shareBirthday: false } as never, user as never);
    expect((prisma.teacher.update.mock.calls[0] as unknown as [{ data: unknown }])[0].data).toEqual({ private: { update: { shareBirthday: false } } });
  });

  it('refuses a teacher of another organization without writing', async () => {
    const { service, prisma, user } = build({ ...callers.admin, organizationId: 'org-2' });
    await expect(service.update('T1', body as never, user as never)).rejects.toEqual(expect.objectContaining({ message: TEACHER_ORG_DENIED }));
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('lists the private columns a caller cannot read', () => {
    expect(unreadableTeacherFields(teacherSectionsFor('admin'))).toEqual([]);
    expect(unreadableTeacherFields(teacherSectionsFor('colleague'))).toEqual(PRIVATE_ALL);
  });
});

describe('teacher profile — sensitive-read log (FR .6, BR .4)', () => {
  const logged = async (caller: Caller) => {
    const { service, prisma, user } = build(caller);
    await service.findProfile(user as never, 'T1').catch(() => undefined);
    return prisma.profileAccessLog.createMany.mock.calls.map(([args]) => (args as { data: unknown[] }).data);
  };

  it.each([
    ['an admin', callers.admin, 'u-admin'],
    ['a colleague with VIEW_STAFF_PRIVATE', callers.colleagueWithPrivate, 'u-col'],
  ])('records the private details read by %s', async (_n, caller, actorId) => {
    expect(await logged(caller)).toEqual([
      [{ organizationId: 'org-1', subjectType: 'TEACHER', subjectId: 'T1', section: 'private', actorId }],
    ]);
  });

  it.each([
    ['the teacher themself', callers.self],
    ['a colleague without VIEW_STAFF_PRIVATE', callers.colleague],
    ['a guardian', callers.guardian],
    ['a student', callers.student],
    ['an unrelated parent (refused)', { ...callers.guardian, userId: 'u-other' }],
    ['an admin of another organization (refused)', { ...callers.admin, organizationId: 'org-2' }],
  ])('does not record a read by %s', async (_n, caller) => {
    expect(await logged(caller)).toEqual([]);
  });

  it('still returns the profile when the log write fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { service, prisma, user } = build(callers.admin);
    prisma.profileAccessLog.createMany.mockRejectedValueOnce(new Error('db down'));
    expect(await service.findProfile(user as never, 'T1')).toMatchObject({ id: 'T1', private: { documentId: '8-111-2222' } });
  });
});

describe('teacher self-edit (PPL-001 §2, "The teacher")', () => {
  const body = {
    id: 'T1',
    firstName: 'Hack',
    middleName: 'x',
    fatherName: 'x',
    motherName: 'x',
    gender: 'FEMALE',
    documentId: '0-000-0000',
    birthDate: '2000-01-01',
    hiredAt: '2020-01-01',
    organizationId: 'org-9',
    email: 'other@school.test',
    title: 'Lic.',
    employeeCode: 'EMP-HACK',
    education: [{ degree: 'Doctorado' }],
    bio: 'Hola',
    teacherSince: 2012,
    officeHours: '  Martes 2pm ',
    acceptsParentMessages: false,
    address: 'Calle 2',
    phoneNumber: '555-0002',
    personalEmail: 'new@personal.test',
    shareBirthday: true,
  };
  const selfEdit = async (input: Record<string, unknown> = body, caller: Caller = callers.self) => {
    const { service, prisma, user } = build(caller);
    const result = await service.update('T1', input as never, user as never);
    return { result, prisma, written: (prisma.teacher.update.mock.calls[0]?.[0] as { data: Record<string, unknown> } | undefined)?.data };
  };

  it('writes only the whitelisted fields; names, document, birth date, employee code, hire date, education (own endpoint) and email are dropped', async () => {
    const { written, prisma } = await selfEdit();
    expect(written).toEqual({
      title: 'Lic.',
      bio: 'Hola',
      teacherSince: 2012,
      officeHours: 'Martes 2pm',
      acceptsParentMessages: false,
      // Phone, personal email, address and the birthday switch are written to the private record.
      private: { update: { address: 'Calle 2', phoneNumber: '555-0002', personalEmail: 'new@personal.test', shareBirthday: true } },
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses a switch that is not true or false, without writing', async () => {
    const bad = await selfEdit({ id: 'T1', shareBirthday: 'sí' }).catch((e) => e);
    expect(bad.status).toBe(400);
  });

  it('turns the birthday switch on or off on its own, touching nothing else', async () => {
    expect((await selfEdit({ id: 'T1', shareBirthday: false })).written).toEqual({ private: { update: { shareBirthday: false } } });
  });

  it('does not touch fields that are not in the body (no data loss)', async () => {
    const { written } = await selfEdit({ id: 'T1', bio: 'Solo esto' });
    expect(written).toEqual({ bio: 'Solo esto' });
  });

  it('clears an empty horario de atención, as the COM-004 preferences do', async () => {
    expect((await selfEdit({ id: 'T1', officeHours: '  ' })).written).toEqual({ officeHours: null });
  });

  it('refuses an horario de atención over 120 characters and a non-boolean switch, without writing', async () => {
    const long = await selfEdit({ id: 'T1', officeHours: 'x'.repeat(121) }).catch((e) => e);
    expect(long.message).toBe('El horario de atención debe tener hasta 120 caracteres');
    const bad = await selfEdit({ id: 'T1', acceptsParentMessages: 'no' }).catch((e) => e);
    expect(bad.status).toBe(400);
  });

  it.each([
    ['a colleague', callers.colleague],
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('refuses %s editing another teacher, without writing', async (_who, caller) => {
    const { service, prisma, user } = build(caller);
    await expect(service.update('T1', { id: 'T1', bio: 'x' } as never, user as never)).rejects.toEqual(
      expect.objectContaining({ message: TEACHER_NO_ACCESS }),
    );
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('refuses a teacher of another organization editing, without writing', async () => {
    const { service, prisma, user } = build({ ...callers.self, organizationId: 'org-2' });
    await expect(service.update('T1', { id: 'T1', bio: 'x' } as never, user as never)).rejects.toEqual(
      expect.objectContaining({ message: TEACHER_ORG_DENIED }),
    );
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('the sections of a self caller with MANAGE_TEACHERS say full', () => {
    expect(teacherSectionsFor('self', [Perm.MANAGE_TEACHERS]).edit).toBe('full');
    expect(writableTeacherData({ firstName: 'A', bio: 'b' }, teacherSectionsFor('self'))).toEqual({ bio: 'b' });
    expect(writableTeacherData({ documentId: 'x', shareBirthday: true }, teacherSectionsFor('self'))).toEqual({ shareBirthday: true });
  });
});

describe('guardians open their children\'s teachers (PPL-001 decision 2026-12-07)', () => {
  it('seeds VIEW_TEACHERS for PARENT', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.PARENT).toContain(Perm.VIEW_TEACHERS);
    expect(DEFAULT_ROLE_PERMISSIONS.PARENT).not.toContain(Perm.MANAGE_TEACHERS);
    expect(DEFAULT_ROLE_PERMISSIONS.PARENT).not.toContain(Perm.VIEW_STAFF_PRIVATE);
  });

  it("a guardian opens their child's teacher: family fields only", async () => {
    const p = await profile(callers.guardian);
    expect(p.sections).toEqual({ photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none', stats: false });
    for (const field of PRIVATE) expect(p).not.toHaveProperty(field);
    expect(p.user).not.toHaveProperty('email');
    expect(ids(p.courses)).toEqual(['K1']);
  });

  it("a guardian is refused another family's teacher", async () => {
    const { service, user } = build({ ...callers.guardian, userId: 'u-parent3' });
    await expect(service.findProfile(user as never, 'T1')).rejects.toEqual(expect.objectContaining({ message: TEACHER_NO_ACCESS }));
  });
});

describe('teacher lists for family callers', () => {
  function listed(caller: Caller) {
    const findMany = jest.fn(async () => []);
    const count = jest.fn(async () => 0);
    const prisma = { teacher: { findMany, count }, $transaction: jest.fn(async (qs: Promise<unknown>[]) => Promise.all(qs)) };
    const user = { permissions: [], ...caller };
    return { service: new TeachersService(prisma as never, { user } as never), findMany, count };
  }
  const query = { skip: 0, pageSize: 10, page: 1, search: '' } as never;

  it.each([
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('scopes the list, count and by-organization of %s to their teachers, with no email', async (_who, caller) => {
    const { service, findMany, count } = listed(caller);
    await service.findAll(query);
    await service.findManyByOrganizationId('org-1');
    await service.findCount(query);
    const [list, byOrg] = findMany.mock.calls as unknown as [{ where: any; select?: any; include?: any }][];
    for (const [args] of [list, byOrg]) {
      expect(args.where.AND).toHaveLength(1);
      expect(args.where.AND[0].OR).toHaveLength(2);
      expect(args.include).toBeUndefined();
      expect(args.select.user).toEqual({ select: { id: true, name: true, image: true, color: true } });
      for (const field of [...PRIVATE, 'hiredAt']) expect(args.select).not.toHaveProperty(field);
    }
    expect(JSON.stringify(list[0].where.OR)).not.toContain('email');
    expect(count.mock.calls.every(([a]: any[]) => a.where.AND?.length === 1 && !JSON.stringify(a.where.OR).includes('email'))).toBe(true);
  });

  it('leaves the organization-wide list as it was for staff and teachers', async () => {
    const { service, findMany } = listed(callers.colleague);
    await service.findAll(query);
    const [args] = findMany.mock.calls[0] as unknown as [{ where: any; include: any }];
    expect(args.where.AND).toBeUndefined();
    expect(args.include).toEqual({ user: true });
  });
});

describe('teacher profile — course rows with counts and days (PPL-003-S02 FR .4)', () => {
  it.each([
    ['admin', callers.admin],
    ['self', callers.self],
    ['colleague', callers.colleague],
  ])('%s gets a row per course and group with the student count and the class days', async (_n, caller) => {
    const result = await profile(caller);
    expect(result.courseRows).toEqual([
      { courseId: 'K2', subject: 'Geometría', groupId: null, groupName: null, studentCount: 0, days: [], childNames: [] },
      { courseId: 'K1', subject: 'Matemáticas', groupId: 'G1', groupName: '5A', studentCount: 2, days: ['MONDAY', 'WEDNESDAY'], childNames: [] },
      { courseId: 'K1', subject: 'Matemáticas', groupId: 'G2', groupName: '5B', studentCount: 1, days: ['FRIDAY'], childNames: [] },
    ]);
  });

  it('keeps the plain course list and gives each homeroom group its size', async () => {
    const result = await profile(callers.admin);
    expect(result.courses).toEqual([
      { id: 'K1', name: 'Matemáticas 5', shortName: 'MAT5' },
      { id: 'K2', name: 'Geometría 5', shortName: 'GEO5' },
    ]);
    expect(result.classGroups).toEqual([
      { id: 'G1', name: '5A', studentCount: 24 },
      { id: 'G2', name: '5B', studentCount: 22 },
    ]);
  });

  it('reads the courses, roster and schedule in the one teacher query (no N+1)', async () => {
    const { service, prisma, user } = build(callers.admin);
    await service.findProfile(user as never, 'T1');
    expect(prisma.teacher.findUnique).toHaveBeenCalledTimes(2); // access check + profile
    expect(prisma.student.findMany).not.toHaveBeenCalled();
  });

  it("a guardian gets only their child's course, with the child's first name, the group's days and no counts", async () => {
    const result = await profile(callers.guardian);
    expect(result.courseRows).toEqual([
      { courseId: 'K1', subject: 'Matemáticas', groupId: 'G1', groupName: '5A', studentCount: null, days: ['MONDAY', 'WEDNESDAY'], childNames: ['Ana'] },
    ]);
    expect(result.classGroups).toEqual([{ id: 'G1', name: '5A', studentCount: null }]);
  });

  it('a student gets their own course as their first name; another course of the teacher stays hidden', async () => {
    const result = await profile(callers.student);
    expect(result.courseRows.map((r: { courseId: string; childNames: string[] }) => [r.courseId, r.childNames])).toEqual([['K1', ['Ana']]]);
  });

  it('the guardian of a child in a group with no slots gets the course with no days', async () => {
    const result = await profile({ ...callers.guardian, userId: 'u-parent2' });
    expect(result.courseRows).toEqual([
      { courseId: 'K2', subject: 'Geometría', groupId: 'G3', groupName: '5C', studentCount: null, days: [], childNames: ['Bob'] },
    ]);
  });

  it('never sends the roster of a course to a family member', async () => {
    const { service, prisma, user } = build(callers.guardian);
    await service.findProfile(user as never, 'T1');
    const select = prisma.teacher.findUnique.mock.calls[1][0].select as { courses: { select: Record<string, unknown> } };
    expect(select.courses.select).not.toHaveProperty('enrollments');
  });
});

describe('teacher profile — header actions per row (PPL-003-S02 FR .1)', () => {
  const act = async (caller: Caller) => ((await profile(caller)).actions as { id: string; label: string; link: string }[]).map((a) => [a.label, a.link]);

  it('gives the admin Editar perfil only: the schedule and course assignment have no target', async () => {
    expect(await act(callers.admin)).toEqual([['Editar perfil', '/teachers/T1/edit']]);
  });

  it('gives the teacher Editar mi perfil (their own form) and Ver como familia (S04)', async () => {
    expect(await act(callers.self)).toEqual([
      ['Editar mi perfil', '/profile/teacher'],
      ['Ver como familia', '/profile/teacher/preview'],
    ]);
  });

  it('gives a plain colleague no actions: direct messages are not between colleagues and schedules are own-only', async () => {
    expect(await act(callers.colleague)).toEqual([]);
  });

  it('gives a colleague who manages teachers Editar perfil', async () => {
    expect(await act({ ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] })).toEqual([['Editar perfil', '/teachers/T1/edit']]);
  });

  it('gives a guardian Enviar mensaje to direct messages', async () => {
    const guardian = { ...callers.guardian, permissions: [Perm.VIEW_TEACHERS, Perm.COMMUNICATION_DIRECT] };
    expect(await act(guardian)).toEqual([['Enviar mensaje', '/communication/direct']]);
  });

  it('omits Enviar mensaje for a guardian when the teacher turned parent messages off', async () => {
    const guardian = { ...callers.guardian, permissions: [Perm.VIEW_TEACHERS, Perm.COMMUNICATION_DIRECT] };
    T1.acceptsParentMessages = false;
    try {
      expect(await act(guardian)).toEqual([]);
      // The staff actions do not depend on it.
      expect(await act(callers.admin)).toEqual([['Editar perfil', '/teachers/T1/edit']]);
    } finally {
      T1.acceptsParentMessages = true;
    }
  });

  it('omits Enviar mensaje when the guardian cannot open direct messages, and for a student', async () => {
    expect(await act(callers.guardian)).toEqual([]);
    expect(await act(callers.student)).toEqual([]);
  });
});

describe('teacher profile — viewer', () => {
  it.each([
    ['admin', callers.admin],
    ['self', callers.self],
    ['colleague', callers.colleague],
    ['family', callers.guardian],
    ['family', callers.student],
  ])('tells the page the caller is %s', async (viewer, caller) => {
    expect((await profile(caller)).viewer).toBe(viewer);
  });
});

describe('teacher profile — role summary for admins only (PPL-003-S02 FR .7)', () => {
  const seededTeacher = T1.user.role;
  afterEach(() => {
    T1.user.role = seededTeacher;
  });

  it('gives the admin the seeded role with nothing extra', async () => {
    const result = await profile(callers.admin);
    expect(result.roleSummary).toEqual({ name: 'Docente', custom: false, extraPermissions: [] });
    // The role rides in `roleSummary`, not inside the account.
    expect(result.user).not.toHaveProperty('role');
  });

  it('lists what a custom role adds over TEACHER', async () => {
    T1.user.role = {
      name: 'Coordinadora',
      organizationId: 'org-1',
      permissions: [
        { descriptiveId: 'VIEW_TEACHERS', description: '' },
        { descriptiveId: 'MANAGE_GRADES', description: '' },
        { descriptiveId: 'MANAGE_TEACHERS', description: '' },
      ],
    };
    const result = await profile(callers.admin);
    const extra = (DEFAULT_ROLE_PERMISSIONS.TEACHER as string[]).includes('MANAGE_GRADES') ? ['MANAGE_TEACHERS'] : ['MANAGE_GRADES', 'MANAGE_TEACHERS'];
    expect(result.roleSummary).toEqual({ name: 'Coordinadora', custom: true, extraPermissions: extra });
  });

  it.each([
    ['the teacher', callers.self],
    ['a colleague', callers.colleague],
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('sends no role to %s, not even the query for it', async (_who, caller) => {
    const { service, prisma, user } = build(caller);
    const result = (await service.findProfile(user as never, 'T1')) as Record<string, any>;
    expect(result).not.toHaveProperty('roleSummary');
    expect(result.user).not.toHaveProperty('role');
    const select = prisma.teacher.findUnique.mock.calls[1][0].select as { user: { select: Record<string, unknown> } };
    expect(select.user.select).not.toHaveProperty('role');
  });
});

describe('teacher profile — another organization is refused (PPL-003-S02)', () => {
  it.each([
    ['admin', callers.admin],
    ['teacher', callers.self],
    ['colleague', callers.colleague],
    ['guardian', callers.guardian],
    ['student', callers.student],
  ])('refuses %s of org-2 with no actions, rows or role', async (_who, caller) => {
    const { service, user } = build({ ...caller, organizationId: 'org-2' });
    await expect(service.findProfile(user as never, 'T1')).rejects.toEqual(expect.objectContaining({ message: TEACHER_ORG_DENIED }));
  });
});
