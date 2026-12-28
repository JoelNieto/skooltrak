// Serve the auth guards/decorators from source and stub the heavy collaborators of the teachers module.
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
jest.mock('bcrypt', () => ({ hashSync: () => 'hash' }));

import { Perm, sendUserInvitation } from '@/auth';
import { Logger, ValidationPipe } from '@nestjs/common';
import { CreateTeacherInput } from './dto/create-teacher.input';
import { UpdateTeacherInput } from './dto/update-teacher.input';
import {
  BIO_LENGTH,
  EMPLOYEE_CODE_IN_USE,
  isEmployeeCodeConflict,
  isSelectableTeacherRole,
  normalizeBio,
  normalizeEmployeeCode,
  normalizeTitle,
  parseEducation,
  ROLE_CHANGE_DENIED,
  ROLE_ESCALATION,
  ROLE_SELF_CHANGE,
  ROLE_INVALID,
} from './teacher-form-rules';
import { teacherRoleOptions } from './teacher-profile-layout';
import { TEACHER_SELF_FIELDS } from './teacher-profile';
import { TEACHER_NO_ACCESS, TEACHER_ORG_DENIED, TeachersService } from './teachers.service';

/**
 * PPL-003-S03: the admin form's rules on the API — title, bio and office-hours limits (BR .1), the employee code
 * unique per organization (BR .3), the role check (BR .4), the education list and the self-edit whitelist (BR .2).
 */

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };

const callers = {
  // The seeded ORG_ADMIN role holds every permission (ALL_PERMISSIONS).
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: Object.values(Perm) as string[] },
  manager: { userId: 'u-hr', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] },
  self: { userId: 'u-teach', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  colleague: { userId: 'u-col', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2', permissions: Object.values(Perm) as string[] },
  // A teacher whose own account is T1's and who holds MANAGE_TEACHERS (and VIEW_STAFF_PRIVATE, MANAGE_ATTENDANCE, MANAGE_FINANCIALS: all of r-coord).
  selfManager: {
    userId: 'u-teach',
    role: 'Coordinación',
    organizationId: 'org-1',
    permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS, Perm.MANAGE_ATTENDANCE, Perm.VIEW_STAFF_PRIVATE, Perm.MANAGE_FINANCIALS],
  },
  // An admin who is the account of T2.
  selfAdmin: { userId: 'u-two', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: Object.values(Perm) as string[] },
} satisfies Record<string, Caller>;

// Roles: the seeded TEACHER, ORG_ADMIN and PARENT, org-1's custom "Coordinación", and org-2's custom "Tesorería".
const ROLES = [
  { id: 'r-teacher', name: 'TEACHER', description: 'Docente', organizationId: null, permissions: [{ descriptiveId: Perm.VIEW_TEACHERS }] },
  { id: 'r-admin', name: 'ORG_ADMIN', description: 'Admin', organizationId: null, permissions: [{ descriptiveId: Perm.MANAGE_TEACHERS }] },
  { id: 'r-parent', name: 'PARENT', description: 'Familia', organizationId: null, permissions: [] },
  {
    id: 'r-coord',
    name: 'Coordinación',
    description: 'Coordina el ciclo',
    organizationId: 'org-1',
    permissions: [{ descriptiveId: Perm.VIEW_TEACHERS }, { descriptiveId: Perm.MANAGE_ATTENDANCE }, { descriptiveId: Perm.VIEW_STAFF_PRIVATE }, { descriptiveId: Perm.MANAGE_FINANCIALS }],
  },
  { id: 'r-treasury', name: 'Tesorería', description: 'Cobros', organizationId: 'org-2', permissions: [{ descriptiveId: Perm.MANAGE_FINANCIALS }] },
];

/** Teachers: T1 (org-1, user u-teach, code EMP-0417), T2 (org-1, code EMP-0001), T3 (org-2, code EMP-0417). */
const TEACHERS = [
  { id: 'T1', organizationId: 'org-1', userId: 'u-teach', employeeCode: 'EMP-0417', user: { roleId: 'r-teacher' } },
  { id: 'T2', organizationId: 'org-1', userId: 'u-two', employeeCode: 'EMP-0001', user: { roleId: 'r-teacher' } },
  { id: 'T3', organizationId: 'org-2', userId: 'u-three', employeeCode: 'EMP-0417', user: { roleId: 'r-teacher' } },
];

function fakePrisma() {
  const education: { teacherId: string; degree: string; institution: string; year: number | null; position: number }[] = [
    { teacherId: 'T1', degree: 'Vieja', institution: '', year: 2000, position: 0 },
  ];
  const tx = {
    teacherEducation: {
      deleteMany: jest.fn(async ({ where }: { where: { teacherId: string } }) => {
        for (let i = education.length - 1; i >= 0; i--) if (education[i].teacherId === where.teacherId) education.splice(i, 1);
      }),
      createMany: jest.fn(async ({ data }: { data: (typeof education)[number][] }) => {
        education.push(...data);
      }),
      findMany: jest.fn(async ({ where }: { where: { teacherId: string } }) =>
        education
          .filter((e) => e.teacherId === where.teacherId)
          .sort((a, b) => a.position - b.position)
          .map((e, i) => ({ id: `E${i}`, degree: e.degree, institution: e.institution, year: e.year })),
      ),
    },
  };
  return {
    education,
    tx,
    teacher: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => TEACHERS.find((t) => t.id === where.id) ?? null),
      findFirst: jest.fn(
        async ({ where }: { where: { organizationId: string; employeeCode: string; id?: { not: string } } }) =>
          TEACHERS.find(
            (t) => t.organizationId === where.organizationId && t.employeeCode === where.employeeCode && t.id !== where.id?.not,
          ) ?? null,
      ),
      update: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'T1', ...(data as object), user: { id: 'u-teach', email: 'a@b.test' } })),
      create: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'TN', ...(data as object) })),
    },
    role: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => ROLES.find((r) => r.id === where.id) ?? null),
      findFirstOrThrow: jest.fn(async (_args?: unknown) => ROLES[0]),
      findMany: jest.fn(async () => ROLES),
    },
    user: {
      update: jest.fn(),
      create: jest.fn(async () => ({ id: 'u-new' })),
      findUnique: jest.fn(async () => null),
    },
    account: { create: jest.fn(), findFirst: jest.fn() },
    organization: { findUnique: jest.fn(async () => ({ name: 'Colegio' })) },
    invitationStatus: { upsert: jest.fn() },
    onboardingAuditLog: { create: jest.fn() },
    $transaction: jest.fn(async (run: (t: typeof tx) => Promise<unknown>) => run(tx)),
  };
}

function build(caller: Caller) {
  const prisma = fakePrisma();
  const user = { permissions: [], ...caller };
  return { prisma, user, service: new TeachersService(prisma as never, { user } as never) };
}

const update = (caller: Caller, body: Record<string, unknown>, id = 'T1') => {
  const { service, prisma, user } = build(caller);
  return { run: () => service.update(id, { id, ...body } as never, user as never), prisma };
};
const written = (prisma: ReturnType<typeof fakePrisma>) =>
  (prisma.teacher.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;

describe('limits (BR .1)', () => {
  it('accepts a bio of 280 characters and refuses 281 with 400', () => {
    expect(normalizeBio('x'.repeat(280))).toHaveLength(280);
    expect(() => normalizeBio('x'.repeat(281))).toThrow(expect.objectContaining({ status: 400, message: BIO_LENGTH }));
    expect(normalizeBio('  hola  ')).toBe('hola');
    expect(normalizeBio(null)).toBe('');
  });

  it('refuses a bio of 281 and office hours of 121 on update, writing nothing', async () => {
    for (const body of [{ bio: 'x'.repeat(281) }, { officeHours: 'y'.repeat(121) }]) {
      const { run, prisma } = update(callers.admin, body);
      await expect(run()).rejects.toMatchObject({ status: 400 });
      expect(prisma.teacher.update).not.toHaveBeenCalled();
    }
  });

  it('writes the limits exactly: 280 and 120 are fine', async () => {
    const { run, prisma } = update(callers.admin, { bio: 'x'.repeat(280), officeHours: 'y'.repeat(120) });
    await run();
    expect(written(prisma)).toMatchObject({ bio: 'x'.repeat(280), officeHours: 'y'.repeat(120) });
  });

  describe('the DTOs answer 400 before the service (global ValidationPipe)', () => {
    const pipe = new ValidationPipe({ transform: true });
    const validate = (type: unknown, value: unknown) => pipe.transform(value, { type: 'body', metatype: type as never });
    const create = { firstName: 'A', fatherName: 'B', documentId: '1', birthDate: '1980-01-01', gender: 'MALE', email: 'a@b.test', organizationId: 'org-1' };

    it('bio', async () => {
      await expect(validate(UpdateTeacherInput, { id: 'T1', bio: 'x'.repeat(281) })).rejects.toMatchObject({ status: 400 });
      await expect(validate(CreateTeacherInput, { ...create, bio: 'x'.repeat(281) })).rejects.toMatchObject({ status: 400 });
      await expect(validate(UpdateTeacherInput, { id: 'T1', bio: 'x'.repeat(280) })).resolves.toBeDefined();
    });

    it('office hours', async () => {
      await expect(validate(UpdateTeacherInput, { id: 'T1', officeHours: 'y'.repeat(121) })).rejects.toMatchObject({ status: 400 });
      await expect(validate(UpdateTeacherInput, { id: 'T1', officeHours: 'y'.repeat(120) })).resolves.toBeDefined();
      await expect(validate(UpdateTeacherInput, { id: 'T1', officeHours: null })).resolves.toBeDefined();
    });

    it('the title enum, with none (null) allowed', async () => {
      for (const title of ['Prof.', 'Lic.', 'Mgtr.', 'Dr.', 'Dra.', null]) {
        await expect(validate(UpdateTeacherInput, { id: 'T1', title })).resolves.toBeDefined();
      }
      await expect(validate(UpdateTeacherInput, { id: 'T1', title: 'Sr.' })).rejects.toMatchObject({ status: 400 });
      await expect(validate(CreateTeacherInput, { ...create, title: 'Ing.' })).rejects.toMatchObject({ status: 400 });
    });

    it('the middle and mother names are optional on create', async () => {
      await expect(validate(CreateTeacherInput, create)).resolves.toBeDefined();
    });
  });

  it('the service checks the title too', () => {
    expect(normalizeTitle('Dra.')).toBe('Dra.');
    expect(normalizeTitle('')).toBeNull();
    expect(() => normalizeTitle('Sr.')).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('employee code unique per organization (BR .3)', () => {
  it('trims the code and treats an empty one as none', () => {
    expect(normalizeEmployeeCode('  EMP-1 ')).toBe('EMP-1');
    expect(normalizeEmployeeCode('   ')).toBeNull();
    expect(() => normalizeEmployeeCode('x'.repeat(41))).toThrow(expect.objectContaining({ status: 400 }));
  });

  it('refuses a code another teacher of the organization has: 409 "Ese código ya está en uso."', async () => {
    const { run, prisma } = update(callers.admin, { employeeCode: 'EMP-0001' });
    await expect(run()).rejects.toMatchObject({ status: 409, message: EMPLOYEE_CODE_IN_USE, response: { code: 'EMPLOYEE_CODE_IN_USE' } });
    expect(EMPLOYEE_CODE_IN_USE).toBe('Ese código ya está en uso.');
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('lets a teacher keep their own code, and take the code of a teacher in another organization', async () => {
    // T1 saves EMP-0417 (its own); T3 of org-2 also has EMP-0417, which is no conflict.
    const same = update(callers.admin, { employeeCode: 'EMP-0417' });
    await same.run();
    expect(written(same.prisma)).toMatchObject({ employeeCode: 'EMP-0417' });
    const other = update(callers.admin, { employeeCode: 'EMP-0001' }, 'T3');
    // T3 is in org-2: the org-1 admin is refused outright, but the lookup is scoped to org-2, where EMP-0001 is free.
    await expect(other.run()).rejects.toMatchObject({ message: TEACHER_ORG_DENIED });
    const mine = update(callers.otherOrgAdmin, { employeeCode: 'EMP-0001' }, 'T3');
    await mine.run();
    expect(written(mine.prisma)).toMatchObject({ employeeCode: 'EMP-0001' });
    expect(mine.prisma.teacher.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-2' }) }));
  });

  it('answers 409 when the unique index fires in a race (P2002 on update)', async () => {
    const { run, prisma } = update(callers.admin, { employeeCode: 'EMP-NEW' });
    prisma.teacher.update.mockRejectedValueOnce({ code: 'P2002', meta: { target: ['organizationId', 'employeeCode'] } });
    await expect(run()).rejects.toMatchObject({ status: 409, message: EMPLOYEE_CODE_IN_USE });
  });

  it('clears the code with an empty value', async () => {
    const { run, prisma } = update(callers.admin, { employeeCode: '' });
    await run();
    expect(written(prisma)).toMatchObject({ employeeCode: null });
  });

  it.each([
    ['target as a list', { code: 'P2002', meta: { target: ['organizationId', 'employeeCode'] } }, true, true],
    ['the adapter fields', { code: 'P2002', meta: { driverAdapterError: { cause: { constraint: { fields: ['"employeeCode"'] } } } } }, true, true],
    ['no detail, a code was sent', { code: 'P2002' }, true, true],
    ['no detail, no code sent', { code: 'P2002' }, false, false],
    ['the account link', { code: 'P2002', meta: { target: ['userId'] } }, true, false],
    ['another error', { code: 'P2025' }, true, false],
  ])('recognises the violation: %s', (_n, error, sent, expected) => {
    expect(isEmployeeCodeConflict(error, sent)).toBe(expected);
  });

  describe('on create', () => {
    const input = (over: Record<string, unknown> = {}) => ({
      firstName: 'Ana',
      fatherName: 'Pérez',
      documentId: '8-1-1',
      birthDate: new Date('1990-01-01T12:00:00Z'),
      gender: 'FEMALE',
      email: 'ana@school.test',
      organizationId: 'org-1',
      ...over,
    });

    it('answers 409 before creating the account when the code is taken in the organization', async () => {
      const { service, prisma } = build(callers.admin);
      await expect(service.create(input({ employeeCode: 'EMP-0417' }) as never)).rejects.toMatchObject({ status: 409, message: EMPLOYEE_CODE_IN_USE });
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.teacher.create).not.toHaveBeenCalled();
    });

    it('accepts the same code in another organization', async () => {
      const { service, prisma } = build(callers.otherOrgAdmin);
      await service.create(input({ organizationId: 'org-2', employeeCode: 'EMP-9999' }) as never);
      expect(prisma.teacher.create).toHaveBeenCalled();
      const created = await build(callers.admin);
      await created.service.create(input({ employeeCode: 'EMP-FREE' }) as never);
      expect(created.prisma.teacher.create).toHaveBeenCalled();
    });

    it('answers 409 when the unique index fires in a race', async () => {
      const { service, prisma } = build(callers.admin);
      prisma.teacher.create.mockRejectedValueOnce({ code: 'P2002', meta: { target: ['organizationId', 'employeeCode'] } });
      await expect(service.create(input({ employeeCode: 'EMP-RACE' }) as never)).rejects.toMatchObject({ status: 409 });
    });

    it('logs the teacher id, never the email, when the welcome invitation is sent or fails', async () => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        jest.mocked(sendUserInvitation).mockResolvedValueOnce(undefined as never);
        await build(callers.admin).service.create(input() as never);
        expect(log).toHaveBeenCalledWith('Welcome invitation sent to teacher TN');

        jest.mocked(sendUserInvitation).mockRejectedValueOnce(Object.assign(new Error('SMTP timeout'), { code: 'ETIMEDOUT' }));
        await build(callers.admin).service.create(input() as never);
        expect(error).toHaveBeenCalledWith('Failed to send welcome invitation to teacher TN: ETIMEDOUT');
        expect(error.mock.calls[0]).toHaveLength(1);

        const logged = [...log.mock.calls, ...error.mock.calls].map((call) => JSON.stringify(call)).join('\n');
        expect(logged).not.toContain('ana@school.test');
      } finally {
        log.mockRestore();
        error.mockRestore();
      }
    });

    it('stores the new fields, with no middle or mother name', async () => {
      const { service, prisma } = build(callers.admin);
      await service.create(input({ title: 'Prof.', bio: 'Hola', employeeCode: ' EMP-7 ', middleName: '', motherName: undefined }) as never);
      const data = (prisma.teacher.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
      expect(data).toMatchObject({ title: 'Prof.', bio: 'Hola', employeeCode: 'EMP-7', middleName: null });
      expect(data).not.toHaveProperty('roleId');
    });
  });
});

describe('role (BR .4)', () => {
  it('offers the seeded TEACHER role and the organization custom roles with their extras over TEACHER', () => {
    const options = teacherRoleOptions(ROLES, 'org-1', callers.admin);
    expect(options.map((o) => o.id)).toEqual(['r-teacher', 'r-coord']);
    expect(options[0]).toEqual({ id: 'r-teacher', name: 'Docente', description: 'Docente', custom: false, extraPermissions: [], assignable: true });
    // VIEW_TEACHERS and MANAGE_ATTENDANCE are in TEACHER's own set; the other two are the extras.
    expect(options[1]).toMatchObject({ name: 'Coordinación', custom: true, extraPermissions: [Perm.MANAGE_FINANCIALS, Perm.VIEW_STAFF_PRIVATE].sort(), assignable: true });
    expect(teacherRoleOptions(ROLES, 'org-2', callers.otherOrgAdmin).map((o) => o.id)).toEqual(['r-teacher', 'r-treasury']);
  });

  it('lists the options through the service for the caller organization', async () => {
    const { service, prisma } = build(callers.admin);
    expect((await service.findRoleOptions('org-1')).map((o) => o.id)).toEqual(['r-teacher', 'r-coord']);
    expect(prisma.role.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { OR: [{ organizationId: null, name: 'TEACHER' }, { organizationId: 'org-1' }] } }),
    );
  });

  it('marks the options the caller cannot assign, with a reason, and keeps them listed', async () => {
    // r-coord holds permissions the plain manager lacks; the admin holds them all.
    const asManager = (await build(callers.manager).service.findRoleOptions('org-1')) as { id: string; assignable: boolean; reason?: string }[];
    expect(asManager.map((o) => [o.id, o.assignable])).toEqual([['r-teacher', true], ['r-coord', false]]);
    expect(asManager[0].reason).toBeUndefined();
    expect(asManager[1].reason).toEqual(expect.any(String));
    const asAdmin = await build(callers.admin).service.findRoleOptions('org-1');
    expect(asAdmin.every((o) => o.assignable && o.reason === undefined)).toBe(true);
    const noPermissions = await build({ ...callers.guardian, permissions: [] }).service.findRoleOptions('org-1');
    expect(noPermissions.map((o) => o.assignable)).toEqual([false, false]);
  });

  it.each([
    ['the seeded TEACHER role', 'r-teacher', true],
    ["the organization's custom role", 'r-coord', true],
    ["another organization's custom role", 'r-treasury', false],
    ['the seeded ORG_ADMIN role', 'r-admin', false],
    ['the seeded PARENT role', 'r-parent', false],
    ['a role that does not exist', 'r-none', false],
  ])('%s', (_n, roleId, ok) => {
    expect(isSelectableTeacherRole(ROLES.find((r) => r.id === roleId), 'org-1')).toBe(ok);
  });

  it("an admin sending another organization's role gets 400 and nothing is written", async () => {
    for (const roleId of ['r-treasury', 'r-admin', 'r-none']) {
      const { run, prisma } = update(callers.admin, { roleId, bio: 'x' });
      await expect(run()).rejects.toMatchObject({ status: 400, message: ROLE_INVALID });
      expect(prisma.teacher.update).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['an admin', callers.admin],
    ['a MANAGE_TEACHERS holder who holds the role permissions', { ...callers.manager, permissions: callers.selfManager.permissions }],
  ])("%s gives the teacher's account a custom role of the organization", async (_who, caller) => {
    const { run, prisma } = update(caller, { roleId: 'r-coord' });
    await run();
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u-teach' }, data: { roleId: 'r-coord' } });
    // The role belongs to the account: it never goes in the teacher's row.
    expect(written(prisma)).not.toHaveProperty('roleId');
  });

  it.each([
    ['the teacher', callers.self],
    ['a colleague', callers.colleague],
    ['a guardian', callers.guardian],
  ])('refuses %s changing the role: 403, nothing written', async (_who, caller) => {
    const { run, prisma } = update(caller, { roleId: 'r-coord', bio: 'x' });
    await expect(run()).rejects.toMatchObject({ status: 403 });
    expect(prisma.teacher.update).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('says why when the teacher themself sends it', async () => {
    const { run } = update(callers.self, { roleId: 'r-coord' });
    await expect(run()).rejects.toMatchObject({ message: ROLE_CHANGE_DENIED });
  });

  it('refuses a role of a teacher without an account with 400', async () => {
    const { run, prisma } = update(callers.admin, { roleId: 'r-coord' });
    prisma.teacher.findUnique.mockResolvedValueOnce({ id: 'T1', organizationId: 'org-1', userId: null, employeeCode: null, user: null } as never);
    await expect(run()).rejects.toMatchObject({ status: 400 });
  });

  it('a new teacher gets the seeded TEACHER role by default, or the chosen valid one; an invalid one is 400 before any account', async () => {
    const base = { firstName: 'A', fatherName: 'B', documentId: '1', birthDate: new Date(), gender: 'MALE', email: 'x@y.test', organizationId: 'org-1' };
    const def = build(callers.admin);
    await def.service.create(base as never);
    expect(def.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ roleId: 'r-teacher' }) }));
    const custom = build(callers.admin);
    await custom.service.create({ ...base, roleId: 'r-coord' } as never);
    expect(custom.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ roleId: 'r-coord' }) }));
    const bad = build(callers.admin);
    await expect(bad.service.create({ ...base, roleId: 'r-treasury' } as never)).rejects.toMatchObject({ status: 400, message: ROLE_INVALID });
    expect(bad.prisma.user.create).not.toHaveBeenCalled();
  });
});

describe('teacher self-edit whitelist (BR .2)', () => {
  it('lists title, bio, education, teaching since, office hours and parent messages, plus the private four', () => {
    expect([...TEACHER_SELF_FIELDS].sort()).toEqual(
      ['title', 'bio', 'education', 'teacherSince', 'officeHours', 'acceptsParentMessages', 'address', 'phoneNumber', 'personalEmail', 'shareBirthday'].sort(),
    );
  });

  it('lets the teacher change the title and bio, and drops the admin-only fields', async () => {
    const { run, prisma } = update(callers.self, {
      title: 'Mgtr.',
      bio: 'Nueva',
      teacherSince: 2011,
      employeeCode: 'EMP-X',
      hiredAt: '2020-01-01',
      firstName: 'Otro',
      education: [{ degree: 'x' }],
    });
    await run();
    expect(written(prisma)).toEqual({ title: 'Mgtr.', bio: 'Nueva', teacherSince: 2011 });
  });

  it('an admin changes everything but the education, which has its own endpoint', async () => {
    const { run, prisma } = update(callers.admin, { title: null, employeeCode: 'EMP-NEW', hiredAt: '2020-01-01', education: [{ degree: 'x' }] });
    await run();
    expect(written(prisma)).toMatchObject({ title: null, employeeCode: 'EMP-NEW', hiredAt: '2020-01-01' });
    expect(written(prisma)).not.toHaveProperty('education');
  });
});

describe('PUT /teachers/:id/education', () => {
  const rows = [
    { degree: ' Licenciatura en Matemáticas ', institution: 'Universidad de Panamá', year: 2015 },
    { degree: 'Maestría en Educación' },
    { degree: 'Curso', institution: '', year: '2019' },
  ];
  const put = (caller: Caller, education: unknown, id = 'T1') => {
    const { service, prisma, user } = build(caller);
    return { prisma, run: () => service.updateEducation(user as never, id, { education } as never) };
  };

  it.each([
    ['an admin', callers.admin],
    ['a MANAGE_TEACHERS holder', callers.manager],
    ['the teacher', callers.self],
  ])('lets %s replace the list', async (_who, caller) => {
    const { run } = put(caller, rows);
    expect(await run()).toEqual([
      { id: 'E0', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015 },
      { id: 'E1', degree: 'Maestría en Educación', institution: '', year: null },
      { id: 'E2', degree: 'Curso', institution: '', year: 2019 },
    ]);
  });

  it.each([
    ['a colleague', callers.colleague],
    ['a guardian', callers.guardian],
  ])('refuses %s with 403 and touches nothing', async (_who, caller) => {
    const { run, prisma } = put(caller, rows);
    await expect(run()).rejects.toMatchObject({ status: 403, message: TEACHER_NO_ACCESS });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['an admin of another organization', callers.otherOrgAdmin],
    ["a teacher of another organization's account", { ...callers.self, organizationId: 'org-2' }],
  ])('refuses %s with 403 (cross-organization)', async (_who, caller) => {
    const { run, prisma } = put(caller, rows);
    await expect(run()).rejects.toMatchObject({ status: 403, message: TEACHER_ORG_DENIED });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.education).toHaveLength(1);
  });

  it('a teacher cannot replace another teacher list', async () => {
    const { run } = put(callers.self, rows, 'T2');
    await expect(run()).rejects.toMatchObject({ status: 403 });
  });

  it('answers 404 for a missing teacher', async () => {
    await expect(put(callers.admin, rows, 'T404').run()).rejects.toMatchObject({ status: 404 });
  });

  describe('validation (400, the stored list stays)', () => {
    const year = new Date().getUTCFullYear();
    it.each([
      ['a row without degree', [{ degree: '', year: 2015 }]],
      ['a blank degree', [{ degree: '   ' }]],
      ['a row that is not an object with a degree', [{ institution: 'X' }]],
      ['a three-digit year', [{ degree: 'x', year: 999 }]],
      ['a five-digit year', [{ degree: 'x', year: 20150 }]],
      ['a non-numeric year', [{ degree: 'x', year: '20a5' }]],
      ['a decimal year', [{ degree: 'x', year: 2015.5 }]],
      ['a year in the future', [{ degree: 'x', year: year + 1 }]],
      ['a list that is not a list', { degree: 'x' }],
      ['more than 20 rows', Array.from({ length: 21 }, () => ({ degree: 'x' }))],
      ['a degree over 120 characters', [{ degree: 'x'.repeat(121) }]],
    ])('refuses %s', async (_n, education) => {
      const { run, prisma } = put(callers.admin, education);
      await expect(run()).rejects.toMatchObject({ status: 400 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.education).toEqual([expect.objectContaining({ degree: 'Vieja' })]);
    });

    it('names the row that is wrong', () => {
      expect(() => parseEducation([{ degree: 'ok' }, { degree: '' }])).toThrow('Título 2: el título es obligatorio');
    });

    it('accepts this year and an empty list', async () => {
      expect(parseEducation([{ degree: 'x', year }])[0].year).toBe(year);
      expect(parseEducation([])).toEqual([]);
    });
  });

  it('replaces in one transaction, in order, and only the teacher own rows', async () => {
    const { run, prisma } = put(callers.admin, rows);
    prisma.education.push({ teacherId: 'T2', degree: 'De otra docente', institution: '', year: null, position: 0 });
    await run();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const { deleteMany, createMany } = prisma.tx.teacherEducation;
    expect(deleteMany.mock.invocationCallOrder[0]).toBeLessThan(createMany.mock.invocationCallOrder[0]);
    expect(deleteMany).toHaveBeenCalledWith({ where: { teacherId: 'T1' } });
    expect(createMany.mock.calls[0][0].data.map((r: { position: number; teacherId: string }) => [r.teacherId, r.position])).toEqual([
      ['T1', 0],
      ['T1', 1],
      ['T1', 2],
    ]);
    expect(prisma.education.filter((e) => e.teacherId === 'T1').map((e) => e.degree)).toEqual([
      'Licenciatura en Matemáticas',
      'Maestría en Educación',
      'Curso',
    ]);
    expect(prisma.education.filter((e) => e.teacherId === 'T2')).toHaveLength(1);
  });

  it('an empty list clears it', async () => {
    const { run, prisma } = put(callers.self, []);
    expect(await run()).toEqual([]);
    expect(prisma.education.filter((e) => e.teacherId === 'T1')).toHaveLength(0);
  });

  it('is atomic: when the insert fails the transaction fails as a whole', async () => {
    const { run, prisma } = put(callers.admin, rows);
    prisma.tx.teacherEducation.createMany.mockRejectedValueOnce(new Error('db down'));
    await expect(run()).rejects.toThrow('db down');
    // The delete and the insert ran in the same $transaction callback, so the database rolls both back.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('role guards: no escalation, no self change', () => {
  const base = { firstName: 'A', fatherName: 'B', documentId: '1', birthDate: new Date(), gender: 'MALE', email: 'x@y.test', organizationId: 'org-1' };
  // r-coord needs VIEW_TEACHERS, MANAGE_ATTENDANCE, VIEW_STAFF_PRIVATE, MANAGE_FINANCIALS; this manager lacks the last three.
  const subsetManager = { ...callers.manager, permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS, Perm.MANAGE_ATTENDANCE, Perm.VIEW_STAFF_PRIVATE, Perm.MANAGE_FINANCIALS] };

  it('refuses a MANAGE_TEACHERS holder assigning a role with a permission they lack: 403, nothing written', async () => {
    const { run, prisma } = update(callers.manager, { roleId: 'r-coord', bio: 'x' });
    await expect(run()).rejects.toMatchObject({ status: 403, message: ROLE_ESCALATION });
    expect(ROLE_ESCALATION).toBe('No puedes asignar un rol con más permisos que los tuyos.');
    expect(prisma.teacher.update).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses when a single permission is missing', async () => {
    const caller = { ...subsetManager, permissions: subsetManager.permissions.filter((p) => p !== Perm.MANAGE_FINANCIALS) };
    const { run, prisma } = update(caller, { roleId: 'r-coord' });
    await expect(run()).rejects.toMatchObject({ status: 403, message: ROLE_ESCALATION });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('allows a role whose permissions are a subset of the caller (a role with fewer is fine)', async () => {
    const { run, prisma } = update(subsetManager, { roleId: 'r-coord' });
    await run();
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u-teach' }, data: { roleId: 'r-coord' } });
    const fewer = update(callers.manager, { roleId: 'r-teacher' }, 'T2');
    fewer.prisma.user.update.mockClear();
    await fewer.run();
  });

  it("an admin (the guard's bypass roles) holds every permission, even when their stored rows lag", async () => {
    // The caller's rows lack VIEW_TEACHERS and MANAGE_FINANCIALS, which r-coord needs.
    const lagging = { ...callers.admin, permissions: [Perm.MANAGE_TEACHERS] };
    const { run, prisma } = update(lagging, { roleId: 'r-coord' });
    await run();
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u-teach' }, data: { roleId: 'r-coord' } });
    for (const role of ['ADMIN', 'SYSADMIN']) {
      const other = update({ ...lagging, role }, { roleId: 'r-coord' });
      await other.run();
      expect(other.prisma.user.update).toHaveBeenCalled();
    }
  });

  it('an admin whose permission list lacks VIEW_STORE can create a teacher with the default TEACHER role', async () => {
    const withStore = { ...ROLES[0], permissions: [{ descriptiveId: Perm.VIEW_TEACHERS }, { descriptiveId: Perm.VIEW_STORE }] };
    const admin = build({ ...callers.admin, permissions: [Perm.MANAGE_TEACHERS, Perm.MANAGE_STORE] });
    admin.prisma.role.findFirstOrThrow.mockResolvedValue(withStore);
    await admin.service.create(base as never);
    expect(admin.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ roleId: 'r-teacher' }) }));
    // A non-admin caller lacking a TEACHER permission still gets 403, and nothing is created.
    const manager = build({ ...callers.manager, permissions: [Perm.MANAGE_TEACHERS, Perm.VIEW_TEACHERS] });
    manager.prisma.role.findFirstOrThrow.mockResolvedValue(withStore);
    await expect(manager.service.create(base as never)).rejects.toMatchObject({ status: 403, message: ROLE_ESCALATION });
    expect(manager.prisma.user.create).not.toHaveBeenCalled();
  });

  it('decides on permissions for any other role name: a custom-named caller without them is refused', async () => {
    const { run } = update({ ...callers.manager, role: 'Coordinación', permissions: [Perm.MANAGE_TEACHERS] }, { roleId: 'r-coord' });
    await expect(run()).rejects.toMatchObject({ status: 403, message: ROLE_ESCALATION });
  });

  it('refuses an escalation on create before any account is created', async () => {
    const { service, prisma } = build(callers.manager);
    await expect(service.create({ ...base, roleId: 'r-coord' } as never)).rejects.toMatchObject({ status: 403, message: ROLE_ESCALATION });
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.account.create).not.toHaveBeenCalled();
    expect(prisma.teacher.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });

  it('create with a subset role is fine', async () => {
    const { service, prisma } = build(subsetManager);
    await service.create({ ...base, roleId: 'r-coord' } as never);
    expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ roleId: 'r-coord' }) }));
  });

  it('create without a roleId assigns TEACHER, so it needs its permissions too', async () => {
    const { service, prisma } = build({ ...callers.manager, permissions: [Perm.MANAGE_TEACHERS] });
    await expect(service.create(base as never)).rejects.toMatchObject({ status: 403, message: ROLE_ESCALATION });
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([
    ['an admin', callers.selfAdmin],
    ['a MANAGE_TEACHERS holder', callers.selfManager],
  ])('refuses %s changing their own role: 403, nothing written', async (_who, caller) => {
    const { run, prisma } = update(caller, { roleId: 'r-coord', bio: 'x' }, caller.userId === 'u-two' ? 'T2' : 'T1');
    await expect(run()).rejects.toMatchObject({ status: 403, message: ROLE_SELF_CHANGE });
    expect(ROLE_SELF_CHANGE).toBe('No puedes cambiar tu propio rol.');
    expect(prisma.teacher.update).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ['an admin', callers.selfAdmin, 'T2'],
    ['a MANAGE_TEACHERS holder', callers.selfManager, 'T1'],
  ])('lets %s send their current roleId unchanged, and writes no role', async (_who, caller, id) => {
    const { run, prisma } = update(caller, { roleId: 'r-teacher', bio: 'x' }, id);
    await run();
    expect(prisma.teacher.update).toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('an admin changing someone else is not a self change', async () => {
    const { run, prisma } = update(callers.selfAdmin, { roleId: 'r-coord' }, 'T1');
    await run();
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u-teach' }, data: { roleId: 'r-coord' } });
  });
});
