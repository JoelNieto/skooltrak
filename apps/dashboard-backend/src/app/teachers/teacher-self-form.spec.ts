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

import { Perm } from '@/auth';
import { TeachersController } from './teachers.controller';
import { NO_OWN_TEACHER, TeachersService } from './teachers.service';

/**
 * PPL-003-S04: the teacher's own profile (`GET /teachers/me`), the BR .2 whitelist of `PATCH /teachers/me`, and the
 * family preview (`GET /teachers/me?as=family`).
 */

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
  education: [{ id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015, position: 0 }],
  bio: 'Matemáticas',
  teacherSince: 2010,
  hiredAt: new Date('2015-01-01T12:00:00.000Z'),
  officeHours: 'Lunes 3pm',
  acceptsParentMessages: true,
  createdAt: 'then',
  updatedAt: 'then',
  private: {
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
    roleId: 'r-teacher',
    role: { name: 'TEACHER', organizationId: null, permissions: [{ descriptiveId: 'VIEW_TEACHERS' }] },
  },
  classGroups: [{ id: 'G1', name: '5A', _count: { students: 24 } }],
  courses: [
    {
      id: 'K1',
      name: 'Matemáticas 5',
      shortName: 'MAT5',
      subject: { name: 'Matemáticas' },
      weeklySchedules: [{ classGroupId: 'G1', weekday: 'MONDAY' }],
      enrollments: [{ student: { classGroupId: 'G1', classGroup: { name: '5A' } } }],
    },
  ],
  subjects: [{ id: 'S1', name: 'Matemáticas' }],
};

type Select = Record<string, unknown>;

/** Minimal stand-in for Prisma's `select`: only the selected columns, with `id in` filtered relations. */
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
    teacher: {
      findFirst: jest.fn(async ({ where }: { where: { userId: string; organizationId: string } }) =>
        where.userId === T1.userId && where.organizationId === T1.organizationId ? { id: T1.id, organizationId: T1.organizationId } : null,
      ),
      findUnique: jest.fn(async ({ where, select }: { where: { id: string }; select: Select }) => (where.id === 'T1' ? project(T1, select) : null)),
      update: jest.fn(async () => T1),
    },
    teacherPrivate: { findFirst: jest.fn(async () => null) },
    student: { findMany: jest.fn(async () => []) },
    profileAccessLog: { createMany: jest.fn(async (_args: unknown) => ({ count: 0 })) },
  };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const teacher: Caller = { userId: 'u-teach', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.COMMUNICATION_DIRECT] };
const adminTeacher: Caller = { userId: 'u-teach', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] };
const parent: Caller = { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] };

function build(user: Caller) {
  const prisma = fakePrisma();
  const service = new TeachersService(prisma as never, { user } as never);
  return { service, prisma, user: user as never };
}
const written = (prisma: ReturnType<typeof fakePrisma>) => (prisma.teacher.update.mock.calls as unknown as [{ data: Record<string, unknown> }][]).map(([a]) => a.data);

afterEach(() => {
  T1.acceptsParentMessages = true;
});

describe('GET /teachers/me (PPL-003-S04)', () => {
  it('returns the caller\'s own profile as the self row: private details and work email, sections.edit self, no log', async () => {
    const { service, prisma, user } = build(teacher);
    const me = (await service.findOwn(user)) as Record<string, any>;
    expect(me).toMatchObject({ id: 'T1', viewer: 'self', sections: { edit: 'self', private: 'full', workEmail: true } });
    expect(me.private.documentId).toBe('8-111-2222');
    expect(me.user.email).toBe('tomas@school.test');
    expect(prisma.profileAccessLog.createMany).not.toHaveBeenCalled();
  });

  it('is the self form for an admin or a MANAGE_TEACHERS holder who is the teacher: edit self, never full', async () => {
    const { service, user } = build(adminTeacher);
    const me = (await service.findOwn(user)) as Record<string, any>;
    expect(me.sections.edit).toBe('self');
    expect(me.private.shareBirthday).toBe(false);
    // No role to pick on one's own record.
    expect(me.user).not.toHaveProperty('roleId');
  });

  it.each([
    ['a parent', parent],
    ['a teacher of another organization', { ...teacher, organizationId: 'org-2' }],
  ])('is 404 for %s: no teacher record here', async (_who, caller) => {
    const { service, user } = build(caller);
    await expect(service.findOwn(user)).rejects.toThrow(NO_OWN_TEACHER);
    await expect(service.findOwn(user, 'family')).rejects.toThrow(NO_OWN_TEACHER);
  });
});

describe('PATCH /teachers/me — the BR .2 whitelist', () => {
  const patch = async (body: Record<string, unknown>, caller: Caller = teacher) => {
    const { service, prisma, user } = build(caller);
    return { prisma, run: () => service.updateOwn(user, body) };
  };

  it('writes the five public fields and returns the own profile', async () => {
    const { prisma, run } = await patch({ title: 'Lic.', bio: '  Hola ', teacherSince: 2012, officeHours: ' Martes 2pm ', acceptsParentMessages: false });
    await expect(run()).resolves.toMatchObject({ id: 'T1', viewer: 'self' });
    expect(written(prisma)).toEqual([{ title: 'Lic.', bio: 'Hola', teacherSince: 2012, officeHours: 'Martes 2pm', acceptsParentMessages: false }]);
  });

  it('writes only what is sent', async () => {
    const { prisma, run } = await patch({ bio: 'Nueva' });
    await run();
    expect(written(prisma)).toEqual([{ bio: 'Nueva' }]);
  });

  it('clears the title, the office hours and the year with empty values', async () => {
    const { prisma, run } = await patch({ title: '', officeHours: '', teacherSince: null });
    await run();
    expect(written(prisma)).toEqual([{ title: null, officeHours: null, teacherSince: null }]);
  });

  it.each([
    ['a name', { fatherName: 'Hack' }],
    ['fatherName with the value it already has', { fatherName: 'Rojas' }],
    ['the employee code', { employeeCode: 'EMP-1' }],
    ['the hire date', { hiredAt: '2020-01-01' }],
    ['the role', { roleId: 'r-admin' }],
    ['the work email', { email: 'x@school.test' }],
    ['the organization', { organizationId: 'org-9' }],
    ['the id', { id: 'T9' }],
    ['education (its own endpoint)', { education: [] }],
    ['a private field (its own endpoint)', { phoneNumber: '555' }],
    ['the birthday switch (its own endpoint)', { shareBirthday: true }],
    ['a locked field next to allowed ones', { bio: 'Hola', gender: 'FEMALE' }],
  ])('refuses %s with 403 and writes nothing', async (_what, body) => {
    const { prisma, run } = await patch(body);
    await expect(run()).rejects.toMatchObject({ status: 403, message: 'Este dato lo cambia Administración.' });
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('applies the whitelist to an admin who is the teacher, too', async () => {
    const { prisma, run } = await patch({ firstName: 'Hack' }, adminTeacher);
    await expect(run()).rejects.toMatchObject({ status: 403 });
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it.each([
    ['a bio over 280', { bio: 'x'.repeat(281) }],
    ['office hours over 120', { officeHours: 'x'.repeat(121) }],
    ['a title outside the list', { title: 'Rey' }],
    ['a future year', { teacherSince: new Date().getUTCFullYear() + 1 }],
    ['a year that is not four digits', { teacherSince: 99 }],
    ['a switch that is not true or false', { acceptsParentMessages: 'yes' }],
  ])('refuses %s with 400 and writes nothing', async (_what, body) => {
    const { prisma, run } = await patch(body);
    await expect(run()).rejects.toMatchObject({ status: 400 });
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('accepts a bio of exactly 280 and office hours of exactly 120', async () => {
    const { prisma, run } = await patch({ bio: 'x'.repeat(280), officeHours: 'y'.repeat(120) });
    await run();
    expect(written(prisma)).toHaveLength(1);
  });

  it('is 404 for a caller with no teacher record, and writes nothing', async () => {
    const { prisma, run } = await patch({ bio: 'Hola' }, parent);
    await expect(run()).rejects.toThrow(NO_OWN_TEACHER);
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('looks the teacher up by the caller\'s own user and organization, never by an id from the body', async () => {
    const { prisma, run } = await patch({ bio: 'Hola' });
    await run();
    expect(prisma.teacher.findFirst).toHaveBeenCalledWith({ where: { userId: 'u-teach', organizationId: 'org-1' }, select: { id: true } });
    expect(prisma.teacher.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'T1' } }));
  });

  it('goes through the controller to the service with the caller', async () => {
    const service = { updateOwn: jest.fn(async () => ({ id: 'T1', firstName: 'A', middleName: null, fatherName: 'B', motherName: null })) };
    const c = new TeachersController(service as never, {} as never, {} as never);
    await c.updateMine({ user: teacher } as never, { bio: 'Hola' });
    expect(service.updateOwn).toHaveBeenCalledWith(teacher, { bio: 'Hola' });
  });
});

describe('GET /teachers/me?as=family — Ver como familia (PPL-003-S04 FR .8)', () => {
  const preview = async (caller: Caller = teacher) => {
    const { service, prisma, user } = build(caller);
    return { prisma, me: (await service.findOwn(user, 'family')) as Record<string, any> };
  };

  it('is the family row of the profile: viewer family, sections of family, no edit', async () => {
    const { me } = await preview();
    expect(me.viewer).toBe('family');
    expect(me.sections).toEqual({ photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none', stats: false });
  });

  it('is the same sections even for a MANAGE_TEACHERS holder who is the teacher', async () => {
    const { me } = await preview(adminTeacher);
    expect(me.sections.edit).toBe('none');
    expect(me.viewer).toBe('family');
  });

  it('carries no private data, no work email, no employee code and no role', async () => {
    const { me } = await preview();
    expect(me).not.toHaveProperty('private');
    expect(me).not.toHaveProperty('employeeCode');
    expect(me).not.toHaveProperty('roleSummary');
    expect(me).not.toHaveProperty('birthday');
    expect(me.user).not.toHaveProperty('email');
    expect(me.user).not.toHaveProperty('emailVerified');
    expect(me.user).not.toHaveProperty('roleId');
    expect(JSON.stringify(me)).not.toMatch(/8-111-2222|555-0001|tomas@personal|tomas@school|EMP-0417|Av\. 1/);
  });

  it('keeps the public profile: title, bio, education, office hours', async () => {
    const { me } = await preview();
    expect(me).toMatchObject({ title: 'Dra.', bio: 'Matemáticas', officeHours: 'Lunes 3pm', teacherSince: 2010 });
    expect(me.education).toEqual([{ id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015 }]);
  });

  it('has no roster and no courses, and says it is a sample', async () => {
    const { me, prisma } = await preview();
    expect(me.coursesSample).toBe(true);
    expect(me.courses).toEqual([]);
    expect(me.courseRows).toEqual([]);
    expect(me.classGroups).toEqual([]);
    // The preview has no guardian to link subjects to: all of the teacher's subjects stand in (PPL-003-S05).
    expect(me.subjects).toEqual([{ id: 'S1', name: 'Matemáticas' }]);
    expect(JSON.stringify(me)).not.toContain('enrollments');
    // The teacher's courses are not even asked for as staff: the select is the family one, and no guardian is looked up.
    const select = prisma.teacher.findUnique.mock.calls[prisma.teacher.findUnique.mock.calls.length - 1][0].select as { courses: { select: Record<string, unknown> } };
    expect(select.courses.select).not.toHaveProperty('enrollments');
    expect(prisma.student.findMany).not.toHaveBeenCalled();
  });

  it('shows all of the teacher\'s subjects, not an empty family link', async () => {
    const { me, prisma } = await preview();
    expect(me.subjects).toEqual(T1.subjects);
    const select = prisma.teacher.findUnique.mock.calls[prisma.teacher.findUnique.mock.calls.length - 1][0].select as { subjects: unknown };
    expect(select.subjects).toBe(true);
  });

  it('is never logged as a sensitive read', async () => {
    const { prisma } = await preview();
    expect(prisma.profileAccessLog.createMany).not.toHaveBeenCalled();
    const admin = await preview(adminTeacher);
    expect(admin.prisma.profileAccessLog.createMany).not.toHaveBeenCalled();
  });

  it.each([
    [true, [['Enviar mensaje', '/communication/direct']]],
    [false, []],
  ])('gives Enviar mensaje only when parent messages are on (on: %s)', async (on, actions) => {
    T1.acceptsParentMessages = on;
    const { me } = await preview();
    expect((me.actions as { label: string; link: string }[]).map((a) => [a.label, a.link])).toEqual(actions);
    expect(me.acceptsParentMessages).toBe(on);
  });

  it('gives Enviar mensaje even to a teacher who has no direct-messages permission themself: it is the guardian\'s action', async () => {
    const { me } = await preview({ ...teacher, permissions: [Perm.VIEW_TEACHERS] });
    expect((me.actions as { id: string }[]).map((a) => a.id)).toEqual(['message']);
  });

  it('has neither Ver como familia nor an edit action', async () => {
    const { me } = await preview();
    expect((me.actions as { id: string }[]).map((a) => a.id)).not.toEqual(expect.arrayContaining(['edit', 'edit-own', 'preview-family']));
  });

  it('is 404 for a caller with no teacher record', async () => {
    const { service, user } = build(parent);
    await expect(service.findOwn(user, 'family')).rejects.toThrow(NO_OWN_TEACHER);
  });
});

describe('own profile actions (PPL-003-S04)', () => {
  it('gives the teacher Editar mi perfil to /profile/teacher and Ver como familia', async () => {
    const { service, user } = build(teacher);
    const me = (await service.findOwn(user)) as { actions: { label: string; link: string }[] };
    expect(me.actions.map((a) => [a.label, a.link])).toEqual([
      ['Editar mi perfil', '/profile/teacher'],
      ['Ver como familia', '/profile/teacher/preview'],
    ]);
  });

  it('gives an admin who is the teacher Ver como familia on the profile page, and Editar perfil to the edit route (which redirects)', async () => {
    const { service, user } = build(adminTeacher);
    const profile = (await service.findProfile(user, 'T1')) as { actions: { label: string; link: string }[] };
    expect(profile.actions.map((a) => [a.label, a.link])).toEqual([
      ['Editar perfil', '/teachers/T1/edit'],
      ['Ver como familia', '/profile/teacher/preview'],
    ]);
  });
});
