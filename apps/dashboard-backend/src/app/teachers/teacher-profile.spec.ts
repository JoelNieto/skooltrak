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
  about: 'Matemáticas',
  teacherSince: 2010,
  memberSince: new Date('2015-01-01T12:00:00.000Z'),
  officeHours: 'Lunes 3pm',
  acceptsParentMessages: true,
  createdAt: 'then',
  updatedAt: 'then',
  documentId: '8-111-2222',
  birthDate: new Date('1980-05-20T12:00:00.000Z'),
  address: 'Av. 1',
  phoneNumber: '555-0001',
  personalEmail: 'tomas@personal.test',
  user: { id: 'u-teach', name: 'Tomás Rojas', image: null, color: 'blue', email: 'tomas@school.test', emailVerified: true, password: 'hash' },
  classGroups: [
    { id: 'G1', name: '5A' },
    { id: 'G2', name: '5B' },
  ],
  courses: [
    { id: 'K1', name: 'Matemáticas 5A' },
    { id: 'K2', name: 'Matemáticas 5B' },
  ],
  subjects: [
    { id: 'S1', name: 'Matemáticas' },
    { id: 'S2', name: 'Geometría' },
  ],
};

const STUDENTS = [
  { userId: 'u-ana', parentUserIds: ['u-parent'], classGroupId: 'G1', classGroup: { teacherId: 'T1' }, enrolled: [{ id: 'K1', subjectId: 'S1', teacherId: 'T1' }] },
  { userId: 'u-bob', parentUserIds: ['u-parent2'], classGroupId: 'G3', classGroup: { teacherId: 'T9' }, enrolled: [{ id: 'K2', subjectId: 'S2', teacherId: 'T1' }] },
  { userId: 'u-cris', parentUserIds: ['u-parent3'], classGroupId: 'G4', classGroup: { teacherId: 'T9' }, enrolled: [{ id: 'K7', subjectId: 'S7', teacherId: 'T9' }] },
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
      if (opts.select) out[key] = project(value, opts.select);
      else if (opts.where?.id?.in) out[key] = value.filter((v: { id: string }) => opts.where!.id!.in.includes(v.id));
      else out[key] = value;
    }
  }
  return out;
}

function fakePrisma() {
  return {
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

describe('teacher profile — sections map (FR .5)', () => {
  it.each([
    ['admin', callers.admin, { photo: 'edit', private: 'full', workEmail: true, courses: 'all', edit: 'full' }],
    ['self', callers.self, { photo: 'edit', private: 'full', workEmail: true, courses: 'all', edit: 'self' }],
    ['colleague', callers.colleague, { photo: 'view', private: 'none', workEmail: true, courses: 'all', edit: 'none' }],
    ['colleague with VIEW_STAFF_PRIVATE', callers.colleagueWithPrivate, { photo: 'view', private: 'full', workEmail: true, courses: 'all', edit: 'none' }],
    ['guardian', callers.guardian, { photo: 'view', private: 'none', workEmail: false, courses: 'family', edit: 'none' }],
    ['student', callers.student, { photo: 'view', private: 'none', workEmail: false, courses: 'family', edit: 'none' }],
  ])('%s', async (_row, caller, sections) => {
    expect((await profile(caller)).sections).toEqual(sections);
  });

  it('does not let VIEW_STAFF_PRIVATE open private details to family or change admin and self', () => {
    expect(teacherSectionsFor('family', [Perm.VIEW_STAFF_PRIVATE]).private).toBe('none');
    expect(teacherSectionsFor('self', []).private).toBe('full');
    expect(teacherSectionsFor('admin', []).private).toBe('full');
  });
});

describe('teacher profile — hidden sections are absent, not empty (BR .1)', () => {
  describe.each([
    ['documentId', ['admin', 'self', 'colleagueWithPrivate'], ['colleague', 'guardian', 'student']],
    ['birthDate', ['admin', 'self', 'colleagueWithPrivate'], ['colleague', 'guardian', 'student']],
    ['address', ['admin', 'self', 'colleagueWithPrivate'], ['colleague', 'guardian', 'student']],
    ['phoneNumber', ['admin', 'self', 'colleagueWithPrivate'], ['colleague', 'guardian', 'student']],
    ['personalEmail', ['admin', 'self', 'colleagueWithPrivate'], ['colleague', 'guardian', 'student']],
    ['about', ['admin', 'self', 'colleague', 'colleagueWithPrivate', 'guardian', 'student'], []],
    ['teacherSince', ['admin', 'self', 'colleague', 'guardian', 'student'], []],
    ['memberSince', ['admin', 'self', 'colleague', 'guardian', 'student'], []],
    ['officeHours', ['admin', 'self', 'colleague', 'guardian', 'student'], []],
    ['acceptsParentMessages', ['admin', 'self', 'colleague', 'guardian', 'student'], []],
  ])('%s', (field, present, absent) => {
    it.each(present)('is returned to %s', async (name) => {
      expect(await profile(callers[name as keyof typeof callers])).toHaveProperty(field);
    });
    if (absent.length) {
      it.each(absent)('is absent for %s', async (name) => {
        expect(Object.keys(await profile(callers[name as keyof typeof callers]))).not.toContain(field);
      });
    }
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

  it('gives colleagues no birth date: the opt-in field arrives with PPL-003', async () => {
    for (const caller of [callers.colleague, callers.guardian, callers.student]) {
      const result = await profile(caller);
      expect(JSON.stringify(result)).not.toContain('1980');
      expect(Object.keys(result)).not.toContain('birthDayMonth');
    }
  });

  it('selects only allowed columns from the database, not just filters afterwards', async () => {
    for (const caller of [callers.colleague, callers.guardian]) {
      const { service, prisma, user } = build(caller);
      await service.findProfile(user as never, 'T1');
      const [{ select }] = prisma.teacher.findUnique.mock.calls[1] as unknown as [{ select: Select }];
      for (const column of PRIVATE) expect(select).not.toHaveProperty(column);
      expect(select).not.toHaveProperty('assignments');
    }
    const { service, prisma, user } = build(callers.admin);
    await service.findProfile(user as never, 'T1');
    const [{ select }] = prisma.teacher.findUnique.mock.calls[1] as unknown as [{ select: Select }];
    for (const column of PRIVATE) expect(select).toHaveProperty(column, true);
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
    about: 'Nuevo',
    documentId: '',
    birthDate: null,
    address: 'x',
    phoneNumber: 'y',
    personalEmail: 'z',
    email: 'tomas@school.test',
  };
  const written = async (caller: Caller) => {
    const { service, prisma, user } = build(caller);
    await service.update('T1', body as never, user as never);
    return (prisma.teacher.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
  };

  it.each([
    ['a colleague without VIEW_STAFF_PRIVATE', { ...callers.colleague, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] }],
    ['a parent holding MANAGE_TEACHERS', { ...callers.guardian, permissions: [Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
  ])('drops private fields for %s, keeps the rest', async (_n, caller) => {
    const data = await written(caller);
    expect(data).toEqual({ id: 'T1', firstName: 'Tomás', about: 'Nuevo' });
  });

  it.each([
    ['an admin', callers.admin],
    ['the teacher', { ...callers.self, permissions: [Perm.MANAGE_TEACHERS] }],
    ['a colleague with VIEW_STAFF_PRIVATE', { ...callers.colleagueWithPrivate, permissions: [Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
  ])('writes everything for %s', async (_n, caller) => {
    expect(await written(caller)).toMatchObject({ documentId: '', birthDate: null, address: 'x', phoneNumber: 'y', personalEmail: 'z' });
  });

  it('refuses a teacher of another organization without writing', async () => {
    const { service, prisma, user } = build({ ...callers.admin, organizationId: 'org-2' });
    await expect(service.update('T1', body as never, user as never)).rejects.toEqual(expect.objectContaining({ message: TEACHER_ORG_DENIED }));
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('lists the private columns a caller cannot read', () => {
    expect(unreadableTeacherFields(teacherSectionsFor('admin'))).toEqual([]);
    expect(unreadableTeacherFields(teacherSectionsFor('colleague'))).toEqual(PRIVATE);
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
    expect(await service.findProfile(user as never, 'T1')).toMatchObject({ id: 'T1', documentId: '8-111-2222' });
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
    memberSince: '2020-01-01',
    organizationId: 'org-9',
    email: 'other@school.test',
    about: 'Hola',
    teacherSince: 2012,
    officeHours: '  Martes 2pm ',
    acceptsParentMessages: false,
    address: 'Calle 2',
    phoneNumber: '555-0002',
    personalEmail: 'new@personal.test',
  };
  const selfEdit = async (input: Record<string, unknown> = body, caller: Caller = callers.self) => {
    const { service, prisma, user } = build(caller);
    const result = await service.update('T1', input as never, user as never);
    return { result, prisma, written: (prisma.teacher.update.mock.calls[0]?.[0] as { data: Record<string, unknown> } | undefined)?.data };
  };

  it('writes only the whitelisted fields; names, document, birth date, member since and email are dropped', async () => {
    const { written, prisma } = await selfEdit();
    expect(written).toEqual({
      about: 'Hola',
      teacherSince: 2012,
      officeHours: 'Martes 2pm',
      acceptsParentMessages: false,
      address: 'Calle 2',
      phoneNumber: '555-0002',
      personalEmail: 'new@personal.test',
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('does not touch fields that are not in the body (no data loss)', async () => {
    const { written } = await selfEdit({ id: 'T1', about: 'Solo esto' });
    expect(written).toEqual({ about: 'Solo esto' });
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
    await expect(service.update('T1', { id: 'T1', about: 'x' } as never, user as never)).rejects.toEqual(
      expect.objectContaining({ message: TEACHER_NO_ACCESS }),
    );
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('refuses a teacher of another organization editing, without writing', async () => {
    const { service, prisma, user } = build({ ...callers.self, organizationId: 'org-2' });
    await expect(service.update('T1', { id: 'T1', about: 'x' } as never, user as never)).rejects.toEqual(
      expect.objectContaining({ message: TEACHER_ORG_DENIED }),
    );
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('the sections of a self caller with MANAGE_TEACHERS say full', () => {
    expect(teacherSectionsFor('self', [Perm.MANAGE_TEACHERS]).edit).toBe('full');
    expect(writableTeacherData({ firstName: 'A', about: 'b' }, teacherSectionsFor('self'))).toEqual({ about: 'b' });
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
    expect(p.sections).toEqual({ photo: 'view', private: 'none', workEmail: false, courses: 'family', edit: 'none' });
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
      for (const field of [...PRIVATE, 'memberSince']) expect(args.select).not.toHaveProperty(field);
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
