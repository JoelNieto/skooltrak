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
jest.mock('bcrypt', () => ({ hashSync: () => 'hash' }));

import { PERMISSIONS_KEY, Perm } from '@/auth';
import { Reflector } from '@nestjs/core';
import { TEACHER_LOCKED_FIELD, TEACHER_ONLY_FIELD_DENIED, TEACHER_SELF_FIELDS, TEACHER_SELF_PRIVATE_FIELDS } from './teacher-profile';
import { TeachersController } from './teachers.controller';
import { TEACHER_NO_ACCESS, TEACHER_ORG_DENIED, TEACHER_PRIVATE_MISSING, TeachersService } from './teachers.service';

/**
 * PPL-003-S01: `GET` / `PUT /teachers/:id/private`. Rows of the matrix × read and write, the BR .2 refusal,
 * other organizations, the sensitive-read log, and the private record made together with the teacher.
 */
const BIRTH = new Date('1980-05-20T12:00:00.000Z');
const initial = () => ({
  teacherId: 'T1',
  documentId: '8-111-2222',
  birthDate: BIRTH,
  address: 'Av. 1',
  phoneNumber: '555-0001',
  personalEmail: 'tomas@personal.test',
  shareBirthday: false,
});

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  self: { userId: 'u-teach', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  colleague: { userId: 'u-col', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  reader: { userId: 'u-col', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.VIEW_STAFF_PRIVATE] },
  manager: { userId: 'u-hr', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] },
  managerWithoutPrivate: { userId: 'u-hr2', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
  student: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] },
} satisfies Record<string, Caller>;

function build(user: Caller) {
  let record: Record<string, unknown> | null = initial();
  const select = (row: Record<string, unknown>, s: Record<string, unknown>) => Object.fromEntries(Object.keys(s).map((k) => [k, row[k]]));
  const prisma = {
    teacher: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id === 'T1' ? { organizationId: 'org-1', userId: 'u-teach' } : null,
      ),
    },
    teacherPrivate: {
      findUnique: jest.fn(async ({ select: s }: { select: Record<string, unknown> }) => (record ? select(record, s) : null)),
      update: jest.fn(async ({ data, select: s }: { data: Record<string, unknown>; select: Record<string, unknown> }) => {
        if (!record) throw Object.assign(new Error('missing'), { code: 'P2025' });
        record = { ...record, ...data };
        return select(record, s);
      }),
    },
    profileAccessLog: { createMany: jest.fn(async (_args: unknown) => ({ count: 0 })) },
  };
  return { service: new TeachersService(prisma as never, { user } as never), prisma, user: { permissions: [], ...user }, clear: () => (record = null) };
}

const read = (caller: Caller, id = 'T1') => {
  const { service, user, prisma } = build(caller);
  return { run: () => service.findPrivate(user as never, id), prisma };
};
const write = (caller: Caller, body: Record<string, unknown>, id = 'T1') => {
  const { service, user, prisma, clear } = build(caller);
  return { run: () => service.updatePrivate(user as never, id, body as never), prisma, clear };
};
const refused = (message: string) => expect.objectContaining({ message });

describe('GET /teachers/:id/private — who reads', () => {
  it.each([
    ['an admin', callers.admin],
    ['the teacher', callers.self],
    ['a colleague with VIEW_STAFF_PRIVATE', callers.reader],
    ['a manager with VIEW_STAFF_PRIVATE', callers.manager],
  ])('returns the whole record to %s', async (_who, caller) => {
    await expect(read(caller).run()).resolves.toEqual(initial());
  });

  it.each([
    ['a colleague without VIEW_STAFF_PRIVATE', callers.colleague],
    ['a manager without VIEW_STAFF_PRIVATE', callers.managerWithoutPrivate],
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('refuses %s with "No tienes acceso a este docente." and reads nothing', async (_who, caller) => {
    const { run, prisma } = read(caller);
    await expect(run()).rejects.toEqual(refused(TEACHER_NO_ACCESS));
    expect(prisma.teacherPrivate.findUnique).not.toHaveBeenCalled();
  });

  it.each(Object.entries({ admin: callers.admin, self: callers.self, reader: callers.reader, guardian: callers.guardian }))(
    'refuses %s of another organization, and reads nothing',
    async (_who, caller) => {
      const { run, prisma } = read({ ...caller, organizationId: 'org-2' });
      await expect(run()).rejects.toEqual(refused(TEACHER_ORG_DENIED));
      expect(prisma.teacherPrivate.findUnique).not.toHaveBeenCalled();
    },
  );

  it('refuses a caller with no organization, a missing teacher is 404 and a teacher without a record is 404', async () => {
    await expect(read({ ...callers.admin, organizationId: null }).run()).rejects.toEqual(refused(TEACHER_ORG_DENIED));
    await expect(read(callers.admin, 'T404').run()).rejects.toEqual(refused('Docente no encontrado'));
    const { service, user, clear } = build(callers.admin);
    clear();
    await expect(service.findPrivate(user as never, 'T1')).rejects.toEqual(refused(TEACHER_PRIVATE_MISSING));
  });

  it('asks for the record of the teacher in the URL only', async () => {
    const { run, prisma } = read(callers.admin);
    await run();
    expect(prisma.teacherPrivate.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { teacherId: 'T1' } }));
  });
});

describe('GET /teachers/:id/private — the sensitive-read log (FR .6)', () => {
  const logged = async (caller: Caller) => {
    const { run, prisma } = read(caller);
    await run().catch(() => undefined);
    return prisma.profileAccessLog.createMany.mock.calls.map(([args]) => (args as { data: unknown[] }).data);
  };

  it.each([
    ['an admin', callers.admin, 'u-admin'],
    ['a colleague with VIEW_STAFF_PRIVATE', callers.reader, 'u-col'],
    ['a manager', callers.manager, 'u-hr'],
  ])('records the read by %s', async (_who, caller, actorId) => {
    expect(await logged(caller)).toEqual([[{ organizationId: 'org-1', subjectType: 'TEACHER', subjectId: 'T1', section: 'private', actorId }]]);
  });

  it.each([
    ['the teacher themself', callers.self],
    ['a refused colleague', callers.colleague],
    ['a refused guardian', callers.guardian],
    ['an admin of another organization', { ...callers.admin, organizationId: 'org-2' }],
  ])('does not record a read by %s', async (_who, caller) => {
    expect(await logged(caller)).toEqual([]);
  });
});

describe('PUT /teachers/:id/private — who writes what', () => {
  const everything = {
    documentId: ' 9-999-9999 ',
    birthDate: '1981-02-03',
    address: ' Calle 2 ',
    phoneNumber: '555-0002',
    personalEmail: 'nuevo@personal.test',
  };
  const stored = {
    documentId: '9-999-9999',
    birthDate: new Date('1981-02-03T12:00:00.000Z'),
    address: 'Calle 2',
    phoneNumber: '555-0002',
    personalEmail: 'nuevo@personal.test',
  };

  it.each([
    ['an admin', callers.admin],
    ['a manager (MANAGE_TEACHERS and VIEW_STAFF_PRIVATE)', callers.manager],
  ])('lets %s change every field, trimmed, with the birth date at noon UTC', async (_who, caller) => {
    const { run, prisma } = write(caller, everything);
    await expect(run()).resolves.toEqual({ teacherId: 'T1', ...stored, shareBirthday: false });
    expect(prisma.teacherPrivate.update).toHaveBeenCalledWith(expect.objectContaining({ where: { teacherId: 'T1' }, data: stored }));
  });

  it('changes only what is sent', async () => {
    const { run, prisma } = write(callers.admin, { phoneNumber: '1' });
    await expect(run()).resolves.toEqual({ ...initial(), phoneNumber: '1' });
    expect(prisma.teacherPrivate.update).toHaveBeenCalledWith(expect.objectContaining({ data: { phoneNumber: '1' } }));
  });

  it('lets a Date through (what the DTO transform produces) and ignores unknown keys for HR', async () => {
    const { run, prisma } = write(callers.admin, { birthDate: new Date('1990-07-08T03:00:00.000Z'), teacherId: 'T9', nonsense: 1, address: undefined });
    await run();
    expect(prisma.teacherPrivate.update).toHaveBeenCalledWith(expect.objectContaining({ where: { teacherId: 'T1' }, data: { birthDate: new Date('1990-07-08T12:00:00.000Z') } }));
  });

  describe('the birthday switch is the teacher\'s alone (BR .6)', () => {
    it.each([
      ['an admin', callers.admin],
      ['a manager (MANAGE_TEACHERS and VIEW_STAFF_PRIVATE)', callers.manager],
      ['a manager without VIEW_STAFF_PRIVATE', callers.managerWithoutPrivate],
      ['a VIEW_STAFF_PRIVATE holder', callers.reader],
      ['a colleague', callers.colleague],
    ])('refuses %s with 403 "Solo la docente puede cambiar esta opción.", and nothing is written', async (_who, caller) => {
      for (const body of [{ shareBirthday: true }, { shareBirthday: false }, { phoneNumber: '1', shareBirthday: true }]) {
        const { run, prisma } = write(caller, body);
        await expect(run()).rejects.toMatchObject({ status: 403, message: TEACHER_ONLY_FIELD_DENIED });
        expect(prisma.teacherPrivate.update).not.toHaveBeenCalled();
      }
      expect(TEACHER_ONLY_FIELD_DENIED).toBe('Solo la docente puede cambiar esta opción.');
    });

    it('lets them change the other fields, and ignores the switch sent as undefined', async () => {
      const { run } = write(callers.admin, { phoneNumber: '1', shareBirthday: undefined });
      await expect(run()).resolves.toMatchObject({ phoneNumber: '1', shareBirthday: false });
    });

    it('lets the teacher change it', async () => {
      const { run, prisma } = write(callers.self, { shareBirthday: true });
      await expect(run()).resolves.toMatchObject({ shareBirthday: true });
      expect(prisma.teacherPrivate.update).toHaveBeenCalledWith(expect.objectContaining({ data: { shareBirthday: true } }));
    });

    it.each([
      ['an ORG_ADMIN', { userId: 'u-teach', role: 'ORG_ADMIN', organizationId: 'org-1' }],
      ['a MANAGE_TEACHERS holder', { userId: 'u-teach', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_TEACHERS, Perm.VIEW_STAFF_PRIVATE] }],
    ])('lets %s who is the teacher change it on their own record', async (_who, caller) => {
      const { run, prisma } = write(caller, { shareBirthday: true, phoneNumber: '9' });
      await expect(run()).resolves.toMatchObject({ shareBirthday: true, phoneNumber: '9' });
      expect(prisma.teacherPrivate.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('the teacher themself (BR .2)', () => {
    it('changes phone, personal email, address and the birthday switch', async () => {
      const { run, prisma } = write(callers.self, { address: 'Calle 3', phoneNumber: '5', personalEmail: 'x@y.co', shareBirthday: true });
      await expect(run()).resolves.toMatchObject({ address: 'Calle 3', phoneNumber: '5', personalEmail: 'x@y.co', shareBirthday: true, documentId: '8-111-2222' });
      expect(prisma.teacherPrivate.update).toHaveBeenCalledTimes(1);
    });

    it('can clear a value and turn the switch off', async () => {
      const { run } = write(callers.self, { phoneNumber: '', shareBirthday: false });
      await expect(run()).resolves.toMatchObject({ phoneNumber: '', shareBirthday: false });
    });

    it.each(['documentId', 'birthDate'])('gets 403 "Este dato lo cambia Administración." for %s, and nothing is written', async (field) => {
      const { run, prisma } = write(callers.self, { phoneNumber: '5', [field]: field === 'birthDate' ? '2000-01-01' : '0-000-0000' });
      await expect(run()).rejects.toEqual(refused('Este dato lo cambia Administración.'));
      expect(TEACHER_LOCKED_FIELD).toBe('Este dato lo cambia Administración.');
      expect(prisma.teacherPrivate.update).not.toHaveBeenCalled();
    });

    it('gets the same 403 for a field that is not theirs even when the value is unchanged, or unknown', async () => {
      for (const body of [{ documentId: '8-111-2222' }, { teacherId: 'T9' }, { createdAt: 'x' }]) {
        const { run, prisma } = write(callers.self, body);
        await expect(run()).rejects.toEqual(refused(TEACHER_LOCKED_FIELD));
        expect(prisma.teacherPrivate.update).not.toHaveBeenCalled();
      }
    });

    it('is not refused for a field sent as undefined', async () => {
      await expect(write(callers.self, { phoneNumber: '7', documentId: undefined }).run()).resolves.toMatchObject({ phoneNumber: '7' });
    });

    it('holds what the self-update list of BR .2 says: the four private fields, inside TEACHER_SELF_FIELDS', () => {
      expect([...TEACHER_SELF_PRIVATE_FIELDS].sort()).toEqual(['address', 'personalEmail', 'phoneNumber', 'shareBirthday']);
      for (const field of TEACHER_SELF_PRIVATE_FIELDS) expect(TEACHER_SELF_FIELDS).toContain(field);
      for (const locked of ['documentId', 'birthDate']) expect(TEACHER_SELF_FIELDS).not.toContain(locked);
    });
  });

  it.each([
    ['a colleague with VIEW_STAFF_PRIVATE only (can read, cannot write)', callers.reader],
    ['a manager who cannot read the record (VIEW_STAFF_PRIVATE missing)', callers.managerWithoutPrivate],
    ['a colleague', callers.colleague],
    ['a guardian', callers.guardian],
    ['a student', callers.student],
  ])('refuses %s with "No tienes acceso a este docente."', async (_who, caller) => {
    const { run, prisma } = write(caller, { phoneNumber: '1' });
    await expect(run()).rejects.toEqual(refused(TEACHER_NO_ACCESS));
    expect(prisma.teacherPrivate.update).not.toHaveBeenCalled();
  });

  it.each(Object.entries({ admin: callers.admin, self: callers.self, manager: callers.manager }))(
    'refuses %s of another organization, without writing',
    async (_who, caller) => {
      const { run, prisma } = write({ ...caller, organizationId: 'org-2' }, { phoneNumber: '1' });
      await expect(run()).rejects.toEqual(refused(TEACHER_ORG_DENIED));
      expect(prisma.teacherPrivate.update).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an invalid personal email', { personalEmail: 'no-es-correo' }],
    ['an invalid birth date', { birthDate: 'ayer' }],
    ['a text that is not text', { phoneNumber: 5 }],
    ['an empty document', { documentId: '  ' }],
    ['a document that is too long', { documentId: 'x'.repeat(41) }],
    ['an address that is too long', { address: 'x'.repeat(301) }],
  ])('answers 400 for %s, without writing', async (_what, body) => {
    const { run, prisma } = write(callers.admin, body);
    await expect(run()).rejects.toMatchObject({ status: 400 });
    expect(prisma.teacherPrivate.update).not.toHaveBeenCalled();
  });

  it('answers 400 to the teacher for an invalid value of their own field', async () => {
    await expect(write(callers.self, { shareBirthday: 1 }).run()).rejects.toMatchObject({ status: 400 });
  });

  it('answers 404 when the teacher has no private record', async () => {
    const { run, clear } = write(callers.admin, { phoneNumber: '1' });
    clear();
    await expect(run()).rejects.toEqual(refused(TEACHER_PRIVATE_MISSING));
  });
});

describe('the private routes', () => {
  const reflector = new Reflector();
  const perms = (fn: object) => reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [fn as never, TeachersController]);

  it('sit behind VIEW_TEACHERS; the service decides the row', () => {
    expect(perms(TeachersController.prototype.findPrivate)).toEqual([Perm.VIEW_TEACHERS]);
    expect(perms(TeachersController.prototype.updatePrivate)).toEqual([Perm.VIEW_TEACHERS]);
  });

  it('pass the caller and the id of the URL to the service', async () => {
    const service = { findPrivate: jest.fn(async () => ({})), updatePrivate: jest.fn(async () => ({})) };
    const c = new TeachersController(service as never, {} as never, {} as never);
    const req = { user: { userId: 'u', role: 'TEACHER', organizationId: 'org-1' } } as never;
    await c.findPrivate(req, 'T1');
    await c.updatePrivate(req, 'T1', { phoneNumber: '1' });
    expect(service.findPrivate).toHaveBeenCalledWith((req as { user: unknown }).user, 'T1');
    expect(service.updatePrivate).toHaveBeenCalledWith((req as { user: unknown }).user, 'T1', { phoneNumber: '1' });
  });
});

describe('creating a teacher makes the private record in the same write', () => {
  function creator() {
    const db = {
      role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-teacher', permissions: [] })) },
      organization: { findUnique: jest.fn(async () => ({ name: 'Org 1' })) },
      user: { findUnique: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'u-new' })) },
      account: { create: jest.fn() },
      teacher: { create: jest.fn(async ({ data }: { data: object }) => ({ id: 'T-new', ...data })) },
      invitationStatus: { upsert: jest.fn() },
      onboardingAuditLog: { create: jest.fn() },
    };
    return { db, service: new TeachersService(db as never, {} as never) };
  }
  const input = {
    email: 'nuevo@school.test',
    organizationId: 'org-1',
    firstName: 'Nora',
    middleName: '',
    fatherName: 'Vega',
    motherName: '',
    gender: 'FEMALE',
    documentId: '8-222-3333',
    birthDate: BIRTH,
    address: 'Calle 5',
    phoneNumber: '555-0003',
    personalEmail: 'nora@personal.test',
    teacherSince: 2015,
  };

  it('nests the five personal fields in `private.create` and leaves them off the teacher row', async () => {
    const { db, service } = creator();
    await service.create(input as never);
    expect(db.teacher.create).toHaveBeenCalledTimes(1);
    const [{ data }] = db.teacher.create.mock.calls[0] as unknown as [{ data: Record<string, any> }];
    expect(data).toMatchObject({ firstName: 'Nora', organizationId: 'org-1', teacherSince: 2015, userId: 'u-new' });
    for (const field of ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail', 'email']) expect(data).not.toHaveProperty(field);
    expect(data['private']).toEqual({
      create: { documentId: '8-222-3333', birthDate: BIRTH, address: 'Calle 5', phoneNumber: '555-0003', personalEmail: 'nora@personal.test' },
    });
  });

  it('rejects a create input that sends shareBirthday (400), before writing anything', async () => {
    for (const shareBirthday of [true, false]) {
      const { db, service } = creator();
      await expect(service.create({ ...input, shareBirthday } as never)).rejects.toMatchObject({ status: 400 });
      expect(db.user.create).not.toHaveBeenCalled();
      expect(db.teacher.create).not.toHaveBeenCalled();
    }
  });

  it('rejects shareBirthday in the DTO validation of the create input, and leaves the rest valid', async () => {
    const { plainToInstance } = await import('class-transformer');
    const { validate } = await import('class-validator');
    const { CreateTeacherInput } = await import('./dto/create-teacher.input');
    const bad = await validate(plainToInstance(CreateTeacherInput, { ...input, shareBirthday: true }));
    expect(bad.map((e) => e.property)).toEqual(['shareBirthday']);
    expect(await validate(plainToInstance(CreateTeacherInput, input))).toEqual([]);
  });

  it('does not turn the birthday sharing on', async () => {
    const { db, service } = creator();
    await service.create(input as never);
    const [{ data }] = db.teacher.create.mock.calls[0] as unknown as [{ data: Record<string, any> }];
    expect(data['private'].create).not.toHaveProperty('shareBirthday');
  });
});
