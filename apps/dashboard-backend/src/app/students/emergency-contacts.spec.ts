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
  // grade-access.service reaches home-time's WeekDay through the period-state helper (ASM-002-S01).
  WeekDay: {},
}));
jest.mock('bcrypt', () => ({ hashSync: () => 'hash' }));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));
jest.mock('./student-summary.service', () => ({ StudentSummaryService: class {} }));
jest.mock('../courses/course-roster', () => ({
  ...jest.requireActual('../courses/course-roster'),
  syncStudentPlan: jest.fn(async () => undefined),
}));

import { BadRequestException, Logger } from '@nestjs/common';
import { Perm, PERMISSIONS_KEY } from '@/auth';
import { importedEmergencyContact, normalizeEmergencyContacts } from './emergency-contacts';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

/**
 * PPL-002-S03: the emergency contact list (FR .10, BR .5), who may replace it, and how it is created.
 */

beforeAll(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});

type Contact = { id?: string; studentId: string; name: string; relationship: string; phone: string; priority: number };

/** A tiny store with transactions: a failed callback restores the rows it started from. */
function fakePrisma(initial: Contact[] = [{ id: 'old1', studentId: 'ana', name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102', priority: 1 }]) {
  const store = { rows: [...initial] };
  const failNextCreate = { value: false };
  const contactDelegate = (state: { rows: Contact[] }) => ({
    deleteMany: jest.fn(async ({ where }: { where: { studentId: string } }) => {
      state.rows = state.rows.filter((r) => r.studentId !== where.studentId);
    }),
    createMany: jest.fn(async ({ data }: { data: Contact[] }) => {
      if (failNextCreate.value) throw new Error('db down');
      state.rows.push(...data);
    }),
    findMany: jest.fn(async ({ where }: { where: { studentId: string } }) =>
      state.rows.filter((r) => r.studentId === where.studentId).sort((a, b) => a.priority - b.priority),
    ),
  });
  const outside = contactDelegate(store);
  const prisma = {
    // `u-teacher` is the student's homeroom teacher, so they hold a real "teacher" row (refused by the row, not by lack of one).
    student: { findUnique: jest.fn(async () => ({ organizationId: 'org-1', userId: 'u-ana', parents: [], classGroup: { teacher: { userId: 'u-teacher' } } })) },
    courseEnrollment: { findMany: jest.fn(async () => []) },
    emergencyContact: outside,
    $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => {
      const draft = { rows: store.rows.map((r) => ({ ...r })) };
      const tx = { emergencyContact: contactDelegate(draft) };
      const result = await fn(tx);
      store.rows = draft.rows;
      return result;
    }),
  };
  return { prisma, store, failNextCreate, outside };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers: Record<string, Caller> = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  staff: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] },
  teacher: { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_STUDENTS] },
  student: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1' },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2' },
  otherOrgStaff: { userId: 'u-sec2', role: 'Secretaría', organizationId: 'org-2', permissions: [Perm.MANAGE_STUDENTS] },
};

function build(prisma: unknown, user: Caller) {
  return new StudentsService(prisma as never, {} as never, { user } as never);
}

const GOOD = [
  { name: ' Tía Rosa ', relationship: ' Tía ', phone: ' 6000-0102 ' },
  { name: 'Abuelo Luis', phone: '+507 6000 0104' },
];

describe('PUT /students/:id/emergency-contacts — who may replace the list', () => {
  it.each(['admin', 'staff'])('%s of the student organization may', async (who) => {
    const { prisma, store } = fakePrisma();
    const saved = await build(prisma, callers[who]).replaceEmergencyContacts('ana', GOOD);
    expect(saved.map((c) => c.name)).toEqual(['Tía Rosa', 'Abuelo Luis']);
    expect(store.rows).toHaveLength(2);
  });

  it.each([
    ['a teacher, even with MANAGE_STUDENTS', 'teacher'],
    ['the student', 'student'],
    ['an admin of another organization', 'otherOrgAdmin'],
    ['staff of another organization', 'otherOrgStaff'],
  ])('refuses %s and leaves the list as it was', async (_who, key) => {
    const { prisma, store } = fakePrisma();
    await expect(build(prisma, callers[key]).replaceEmergencyContacts('ana', GOOD)).rejects.toMatchObject({ status: 403 });
    expect(store.rows.map((r) => r.id)).toEqual(['old1']);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a linked guardian', async () => {
    const { prisma, store } = fakePrisma();
    prisma.student.findUnique.mockImplementation((async (args: { select: { parents?: unknown } }) =>
      args.select.parents
        ? { organizationId: 'org-1', userId: 'u-ana', parents: [{ id: 'p1' }], classGroup: null }
        : { organizationId: 'org-1' }) as never);
    const guardian = { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] };
    await expect(build(prisma, guardian).replaceEmergencyContacts('ana', GOOD)).rejects.toMatchObject({ status: 403 });
    expect(store.rows.map((r) => r.id)).toEqual(['old1']);
  });

  it('requires MANAGE_STUDENTS on the route', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, StudentsController.prototype.replaceEmergencyContacts)).toEqual([Perm.MANAGE_STUDENTS]);
  });
});

describe('PUT /students/:id/emergency-contacts — the list (BR .5)', () => {
  const put = (list: unknown) => {
    const { prisma, store } = fakePrisma();
    return { result: build(prisma, callers['admin']).replaceEmergencyContacts('ana', list), store };
  };

  it('stores trimmed values with priority 1..n in array order and an empty relationship by default', async () => {
    const { result, store } = put(GOOD);
    await result;
    expect(store.rows).toEqual([
      { studentId: 'ana', name: 'Tía Rosa', relationship: 'Tía', phone: '6000-0102', priority: 1 },
      { studentId: 'ana', name: 'Abuelo Luis', relationship: '', phone: '+507 6000 0104', priority: 2 },
    ]);
  });

  it('accepts exactly 5 contacts', async () => {
    const list = Array.from({ length: 5 }, (_, i) => ({ name: `C${i}`, phone: `600${i}` }));
    const { result, store } = put(list);
    await result;
    expect(store.rows.map((r) => r.priority)).toEqual([1, 2, 3, 4, 5]);
  });

  it.each([[[]], [undefined], [null], ['x']])('refuses %j with the "at least one" message', async (list) => {
    const { result, store } = put(list);
    await expect(result).rejects.toMatchObject({ status: 400, message: 'Agrega al menos un contacto de emergencia.' });
    expect(store.rows.map((r) => r.id)).toEqual(['old1']);
  });

  it('refuses more than 5', async () => {
    const list = Array.from({ length: 6 }, (_, i) => ({ name: `C${i}`, phone: `600${i}` }));
    const { result, store } = put(list);
    await expect(result).rejects.toMatchObject({ status: 400, message: 'Solo puedes registrar hasta 5 contactos de emergencia.' });
    expect(store.rows.map((r) => r.id)).toEqual(['old1']);
  });

  it.each([
    [{ name: '  ', phone: '6000' }, 'Contacto 1: escribe el nombre.'],
    [{ phone: '6000' }, 'Contacto 1: escribe el nombre.'],
    [{ name: 'Ana', phone: ' ' }, 'Contacto 1: escribe el teléfono.'],
    [{ name: 'Ana' }, 'Contacto 1: escribe el teléfono.'],
    [{ name: 'Ana', phone: 'llamar ya' }, 'Contacto 1: el teléfono solo puede tener números, espacios, + y -.'],
    [{ name: 'Ana', phone: '---' }, 'Contacto 1: el teléfono solo puede tener números, espacios, + y -.'],
    [{ name: 'Ana', phone: '6000#1' }, 'Contacto 1: el teléfono solo puede tener números, espacios, + y -.'],
  ])('refuses %j', async (contact, message) => {
    const { result, store } = put([contact]);
    await expect(result).rejects.toMatchObject({ status: 400, message });
    expect(store.rows.map((r) => r.id)).toEqual(['old1']);
  });

  it('names the position of the failing contact', () => {
    expect(() => normalizeEmergencyContacts([{ name: 'A', phone: '1' }, { name: 'B', phone: '' }])).toThrow('Contacto 2: escribe el teléfono.');
  });

  it('is atomic: a failure while inserting leaves the old list', async () => {
    const { prisma, store, failNextCreate, outside } = fakePrisma();
    failNextCreate.value = true;
    await expect(build(prisma, callers['admin']).replaceEmergencyContacts('ana', GOOD)).rejects.toThrow('db down');
    expect(store.rows.map((r) => r.id)).toEqual(['old1']);
    // Every write went through the transaction client.
    expect(outside.deleteMany).not.toHaveBeenCalled();
    expect(outside.createMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('replaces the whole list, not appends', async () => {
    const { prisma, store } = fakePrisma();
    await build(prisma, callers['admin']).replaceEmergencyContacts('ana', [{ name: 'Solo', phone: '1234' }]);
    expect(store.rows.map((r) => r.name)).toEqual(['Solo']);
  });
});

describe('create student — one emergency contact (BR .2)', () => {
  const COMPLETE = {
    schoolId: 'SC1',
    classGroupId: 'G1',
    firstName: 'Ana',
    fatherName: 'Pérez',
    documentId: '8-123-4567',
    birthDate: new Date('2015-05-01T12:00:00Z'),
    gender: 'FEMALE',
    householdId: 'H1',
  };

  function creatable() {
    const created: Record<string, any>[] = [];
    const tx = {
      $queryRaw: jest.fn(async () => [{ lastValue: 1 }]),
      household: { create: jest.fn(async () => ({ id: 'H-new' })) },
      student: {
        create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
          const row = { id: 's1', classGroup: null, user: null, parents: [], ...data };
          created.push(row);
          return row;
        }),
      },
    };
    const prisma = {
      ...tx,
      school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
      household: { findFirst: jest.fn(async () => ({ id: 'H1' })), create: tx.household.create },
      classGroup: { findFirst: jest.fn(async () => ({ id: 'G1' })), findUnique: jest.fn(async () => null) },
      role: { findFirstOrThrow: jest.fn(async () => ({ id: 'r' })) },
      organization: { findUnique: jest.fn(async () => ({ name: 'Colegio' })) },
      user: { findUnique: jest.fn(async () => null) },
      studentClassGroupHistory: { updateMany: jest.fn(), create: jest.fn() },
      $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    Object.assign(prisma.student, { findUnique: jest.fn(async () => null) });
    return { prisma, created };
  }

  it.each([[undefined], [[]]])('lists emergencyContacts in missingFields when the list is %j', async (list) => {
    const { prisma } = creatable();
    const error = await build(prisma, callers['admin'])
      .create({ ...COMPLETE, emergencyContacts: list } as never)
      .catch((e: BadRequestException) => e);
    expect((error as BadRequestException).getResponse()).toMatchObject({ statusCode: 400, missingFields: ['emergencyContacts'] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('lists it together with the other missing fields', async () => {
    const { prisma } = creatable();
    await expect(build(prisma, callers['admin']).create({ ...COMPLETE, documentId: '' } as never)).rejects.toMatchObject({
      response: expect.objectContaining({ missingFields: ['documentId', 'emergencyContacts'] }),
    });
  });

  it('creates the contacts with the student, trimmed and numbered', async () => {
    const { prisma, created } = creatable();
    await build(prisma, callers['admin']).create({ ...COMPLETE, emergencyContacts: GOOD } as never);
    expect(created[0]['emergencyContacts']).toEqual({
      create: [
        { name: 'Tía Rosa', relationship: 'Tía', phone: '6000-0102', priority: 1 },
        { name: 'Abuelo Luis', relationship: '', phone: '+507 6000 0104', priority: 2 },
      ],
    });
    expect(created[0]).not.toHaveProperty('emergencyContactName');
    expect(created[0]).not.toHaveProperty('emergencyContactPhone');
  });

  it('validates the contacts like the replace endpoint (6 refused, bad phone refused) and writes nothing', async () => {
    const { prisma } = creatable();
    const six = Array.from({ length: 6 }, (_, i) => ({ name: `C${i}`, phone: `600${i}` }));
    await expect(build(prisma, callers['admin']).create({ ...COMPLETE, emergencyContacts: six } as never)).rejects.toMatchObject({ status: 400 });
    await expect(
      build(prisma, callers['admin']).create({ ...COMPLETE, emergencyContacts: [{ name: 'A', phone: 'abc' }] } as never),
    ).rejects.toMatchObject({ status: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('update student — contacts are not part of the PATCH', () => {
  function updatable() {
    const row = { firstName: 'Ana', fatherName: 'Pérez', documentId: '8-1-1', birthDate: new Date(), gender: 'FEMALE', classGroupId: 'G1', enrollmentStatus: 'ACTIVE' };
    const update = jest.fn(async ({ data }: { data: unknown }) => ({ id: 'ana', ...(data as object) }));
    const prisma = {
      student: {
        findUnique: jest.fn(async () => ({ organizationId: 'org-1', userId: null, parents: [], classGroup: null })),
        findUniqueOrThrow: jest.fn(async () => row),
        update,
      },
      classGroup: { findUnique: jest.fn(async () => null) },
      studentClassGroupHistory: { updateMany: jest.fn(), create: jest.fn() },
      $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(prisma)),
    };
    return { prisma, update };
  }

  it('saves a record that has contacts, and never writes them', async () => {
    const { prisma, update } = updatable();
    await build(prisma, callers['admin']).update('ana', { id: 'ana', firstName: 'Ana M', emergencyContacts: GOOD } as never);
    const [{ data }] = update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).toEqual({ firstName: 'Ana M' });
  });

  it('still saves a record that has no contact yet (only changed fields are validated)', async () => {
    const { prisma, update } = updatable();
    await build(prisma, callers['admin']).update('ana', { id: 'ana', firstName: 'Ana M' } as never);
    expect(update).toHaveBeenCalled();
  });
});

describe('CSV import — the single contact columns become priority 1', () => {
  it('maps name and phone, with no relationship', () => {
    expect(importedEmergencyContact({ emergencyContactName: ' Tía Rosa ', emergencyContactPhone: '555-0102' })).toEqual({
      name: 'Tía Rosa',
      relationship: '',
      phone: '555-0102',
      priority: 1,
    });
  });

  it('keeps a lone name or phone, and maps nothing when both are blank', () => {
    expect(importedEmergencyContact({ emergencyContactName: 'Rosa' })).toMatchObject({ name: 'Rosa', phone: '', priority: 1 });
    expect(importedEmergencyContact({ emergencyContactPhone: '555' })).toMatchObject({ name: '', phone: '555', priority: 1 });
    expect(importedEmergencyContact({ emergencyContactName: ' ', emergencyContactPhone: 12 })).toBeNull();
    expect(importedEmergencyContact({})).toBeNull();
  });
});
