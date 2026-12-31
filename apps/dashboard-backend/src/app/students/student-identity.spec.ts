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

import { errorText } from '@/auth/errors';
import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { formatStudentCode, nextStudentCode } from './student-code';
import { isPkPlan } from './student-level';
import { missingStudentFields } from './student-required';
import { PK_NO_ACCESS, StudentsService } from './students.service';
import { StudentsController } from './students.controller';

/**
 * PPL-002-S02: the student code (BR .1), the required fields (BR .2) and the PK rule (BR .3).
 */

beforeAll(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});

const COMPLETE = {
  organizationId: 'ignored',
  schoolId: 'SC1',
  classGroupId: 'G1',
  firstName: 'Ana',
  fatherName: 'Pérez',
  documentId: '8-123-4567',
  birthDate: new Date('2015-05-01T12:00:00Z'),
  gender: 'FEMALE',
  householdId: 'H1',
  emergencyContacts: [{ name: ' Tía Rosa ', relationship: 'Tía', phone: '6000-0102' }],
};

/** A database whose sequence increments atomically per organization, as the upsert does. */
function fakePrisma(options: { pk?: boolean; counters?: Record<string, number> } = {}) {
  const counters: Record<string, number> = options.counters ?? {};
  const created: Record<string, any>[] = [];
  const queryRaw = jest.fn(async (_strings: unknown, organizationId: string) => {
    // Never awaits between read and write: the atomic increment.
    counters[organizationId] = (counters[organizationId] ?? 0) + 1;
    return [{ lastValue: counters[organizationId] }];
  });
  const plan = options.pk ? { name: 'Pre-Kínder', shortName: 'PK', degree: { name: 'Preescolar', shortName: 'PRE' } } : { name: '3° Primaria', shortName: '3P', degree: { name: 'Primaria', shortName: 'PRI' } };
  const tx = {
    $queryRaw: queryRaw,
    household: { create: jest.fn(async () => ({ id: 'H-new' })) },
    student: {
      create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
        const row = { id: `s${created.length + 1}`, classGroup: null, user: null, parents: [], ...data };
        created.push(row);
        return row;
      }),
    },
  };
  const prisma = {
    ...tx,
    school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
    // The organization's households: `H1` is there, any other id is not.
    household: { findFirst: jest.fn(async ({ where }: { where: { id: string } }) => (where.id === 'H1' ? { id: 'H1' } : null)), create: tx.household.create },
    classGroup: {
      findFirst: jest.fn(async () => ({ id: 'G1' })),
      findUnique: jest.fn(async () => ({ schoolId: 'SC1', organizationId: 'org-1', studyPlan: plan })),
    },
    role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-student' })) },
    organization: { findUnique: jest.fn(async () => ({ name: 'Colegio' })) },
    user: { findUnique: jest.fn(async () => null), create: jest.fn(), update: jest.fn() },
    account: { create: jest.fn() },
    studentClassGroupHistory: { updateMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  // `student.findUnique` (enrollment-code uniqueness) and the rest of the student delegate.
  Object.assign(prisma.student, { findUnique: jest.fn(async () => null) });
  return { prisma, tx, created, counters };
}

function build(prisma: unknown, organizationId = 'org-1') {
  const user = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId, permissions: [] };
  return new StudentsService(prisma as never, { requestMagicLink: jest.fn() } as never, { user } as never);
}

describe('student code', () => {
  it('formats ALU-{year}-{sequence} with at least four digits', () => {
    expect(formatStudentCode(2026, 1)).toBe('ALU-2026-0001');
    expect(formatStudentCode(2026, 142)).toBe('ALU-2026-0142');
    expect(formatStudentCode(2027, 12345)).toBe('ALU-2027-12345');
  });

  it('takes the next number of the organization and the year of the call', async () => {
    const { tx } = fakePrisma({ counters: { 'org-1': 141 } });
    expect(await nextStudentCode(tx as never, 'org-1', 2026)).toBe('ALU-2026-0142');
    // A new year continues the same sequence.
    expect(await nextStudentCode(tx as never, 'org-1', 2027)).toBe('ALU-2027-0143');
  });

  it('keeps one sequence per organization', async () => {
    const { tx } = fakePrisma();
    expect(await nextStudentCode(tx as never, 'org-1', 2026)).toBe('ALU-2026-0001');
    expect(await nextStudentCode(tx as never, 'org-2', 2026)).toBe('ALU-2026-0001');
    expect(await nextStudentCode(tx as never, 'org-1', 2026)).toBe('ALU-2026-0002');
  });

  it('upserts the counter in one statement, starting after the existing students', async () => {
    const { tx } = fakePrisma();
    await nextStudentCode(tx as never, 'org-1');
    const [strings] = tx.$queryRaw.mock.calls[0] as unknown as [string[]];
    const sql = strings.join('?');
    expect(sql).toContain('ON CONFLICT ("organizationId")');
    expect(sql).toContain('"lastValue" + 1');
    expect(sql).toContain('RETURNING "lastValue"');
    expect(sql).toContain('COUNT(*)');
  });
});

describe('create student', () => {
  it('assigns the next code of the caller organization in the create transaction', async () => {
    const { prisma, tx, created } = fakePrisma({ counters: { 'org-1': 141 } });
    await build(prisma).create(COMPLETE as never);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(created[0]['studentCode']).toBe(formatStudentCode(new Date().getFullYear(), 142));
    expect(created[0]['organizationId']).toBe('org-1');
  });

  it('logs only the student and organization ids, never the payload', async () => {
    const log = jest.spyOn(Logger.prototype, 'log');
    log.mockClear();
    const { prisma } = fakePrisma();
    await build(prisma).create({ ...COMPLETE, allergies: 'penicilina', emergencyContactPhone: '6999-9999' } as never);
    expect(log).toHaveBeenCalledWith('Student s1 created in organization org-1');
    const logged = log.mock.calls.map((call) => JSON.stringify(call)).join('\n');
    for (const secret of ['8-123-4567', 'Pérez', 'penicilina', '6999-9999', 'Ana']) expect(logged).not.toContain(secret);
  });

  it('ignores a code sent by the client', async () => {
    const { prisma, created } = fakePrisma();
    await build(prisma).create({ ...COMPLETE, studentCode: 'ALU-1999-9999' } as never);
    expect(created[0]['studentCode']).toBe(formatStudentCode(new Date().getFullYear(), 1));
  });

  it('gives two concurrent creates different codes', async () => {
    const { prisma, created } = fakePrisma();
    await Promise.all([build(prisma).create(COMPLETE as never), build(prisma).create({ ...COMPLETE, firstName: 'Luis' } as never)]);
    const codes = created.map((s) => s['studentCode']);
    expect(new Set(codes).size).toBe(2);
  });

  it('stores blank optional names and phone as null, and the preferred name and enrollment date', async () => {
    const { prisma, created } = fakePrisma();
    await build(prisma).create({
      ...COMPLETE,
      middleName: '  ',
      motherName: '',
      phone: '',
      preferredName: 'Anita',
      enrolledAt: '2026-03-02',
    } as never);
    expect(created[0]).toMatchObject({ middleName: null, motherName: null, phone: null, preferredName: 'Anita', householdId: 'H1' });
    // The address is the household's: the student's own column is never written (BR .4).
    expect(created[0]).not.toHaveProperty('address');
    expect(created[0]['enrolledAt']).toEqual(new Date('2026-03-02'));
  });

  it('answers 400 with the missing fields and writes nothing', async () => {
    const { prisma } = fakePrisma();
    const error = await build(prisma)
      .create({ ...COMPLETE, documentId: '', birthDate: null } as never)
      .catch((e: BadRequestException) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      statusCode: 400,
      missingFields: ['documentId', 'birthDate'],
    });
    expect((error as BadRequestException).message).toBe('Faltan campos obligatorios del estudiante');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires the group unless the student is a candidate', async () => {
    const { prisma, created } = fakePrisma();
    await expect(build(prisma).create({ ...COMPLETE, classGroupId: undefined } as never)).rejects.toMatchObject({
      response: expect.objectContaining({ missingFields: ['classGroupId'] }),
    });
    await build(prisma).create({ ...COMPLETE, classGroupId: undefined, enrollmentStatus: 'CANDIDATE' } as never);
    expect(created[0]).toMatchObject({ enrollmentStatus: 'CANDIDATE', classGroupId: null });
  });

  it('refuses a school outside the caller organization as before', async () => {
    const { prisma } = fakePrisma();
    prisma.school.findFirst.mockResolvedValueOnce(null as never);
    await expect(build(prisma).create(COMPLETE as never)).rejects.toMatchObject({ message: expect.stringContaining('organización') });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses login access for a PK group when an email is sent', async () => {
    const { prisma } = fakePrisma({ pk: true });
    await expect(build(prisma).create({ ...COMPLETE, email: 'a@x.com' } as never)).rejects.toThrow(PK_NO_ACCESS);
  });
});

describe('update student', () => {
  function updatable(stored: Record<string, unknown> = {}) {
    const row = { firstName: 'Ana', fatherName: 'Pérez', documentId: '8-1-1', birthDate: new Date(), gender: 'FEMALE', classGroupId: 'G1', enrollmentStatus: 'ACTIVE', ...stored };
    const update = jest.fn(async ({ data }: { data: unknown }) => ({ id: 'ana', ...(data as object) }));
    const prisma = {
      student: {
        findUnique: jest.fn(async () => ({ organizationId: 'org-1', userId: null, parents: [], classGroup: null })),
        findUniqueOrThrow: jest.fn(async () => ({ schoolId: 'SC1', ...row })),
        update,
      },
      school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
      classGroup: { findUnique: jest.fn(async () => null), findFirst: jest.fn(async () => ({ id: 'G1' })) },
      studentClassGroupHistory: { updateMany: jest.fn(), create: jest.fn() },
      $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(prisma)),
    };
    return { prisma, update };
  }

  it('never changes the student code', async () => {
    const { prisma, update } = updatable();
    await build(prisma).update('ana', { id: 'ana', studentCode: 'ALU-1999-0001', preferredName: 'Anita' } as never);
    const [{ data }] = update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).not.toHaveProperty('studentCode');
    expect(data).toMatchObject({ preferredName: 'Anita' });
  });

  it('saves the preferred name and enrollment date, and clears an optional name', async () => {
    const { prisma, update } = updatable();
    await build(prisma).update('ana', { id: 'ana', middleName: '', enrolledAt: '2026-03-02' } as never);
    const [{ data }] = update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).toMatchObject({ middleName: null, enrolledAt: new Date('2026-03-02') });
  });

  it('answers 400 when the saved record would miss a required field', async () => {
    const { prisma, update } = updatable();
    await expect(build(prisma).update('ana', { id: 'ana', documentId: '' } as never)).rejects.toMatchObject({
      response: expect.objectContaining({ missingFields: ['documentId'] }),
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('saves an incomplete legacy record when other fields change', async () => {
    const { prisma, update } = updatable({ documentId: '', birthDate: null, gender: null, classGroupId: null, enrollmentStatus: 'ACTIVE' });
    await build(prisma).update('ana', { id: 'ana', firstName: 'Ana M', phone: '6000-0000' } as never);
    expect(update).toHaveBeenCalledTimes(1);
    // Nothing about the group or status in the request: the pair is not looked up either.
    expect(prisma.student.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('answers 400 when the request clears a required field, even if it was already empty', async () => {
    const { prisma, update } = updatable({ documentId: '' });
    await expect(build(prisma).update('ana', { id: 'ana', documentId: '  ' } as never)).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({ missingFields: ['documentId'] }),
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('answers 400 when the status changes to active and the group is empty', async () => {
    const { prisma, update } = updatable({ classGroupId: null, enrollmentStatus: 'CANDIDATE' });
    await expect(build(prisma).update('ana', { id: 'ana', enrollmentStatus: 'ACTIVE' } as never)).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({ missingFields: ['classGroupId'] }),
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('accepts the status change to active when the request also sets a group, or the stored one exists', async () => {
    const withGroup = updatable({ classGroupId: null, enrollmentStatus: 'CANDIDATE' });
    await build(withGroup.prisma).update('ana', { id: 'ana', enrollmentStatus: 'ACTIVE', classGroupId: 'G1' } as never);
    expect(withGroup.update).toHaveBeenCalled();

    const stored = updatable({ classGroupId: 'G1', enrollmentStatus: 'RETIRED' });
    await build(stored.prisma).update('ana', { id: 'ana', enrollmentStatus: 'ACTIVE' } as never);
    expect(stored.update).toHaveBeenCalled();
  });

  it('lets a candidate keep no group, and rejects removing the group of an active student', async () => {
    const candidate = updatable({ classGroupId: null, enrollmentStatus: 'CANDIDATE' });
    await build(candidate.prisma).update('ana', { id: 'ana', firstName: 'Ana M' } as never);
    expect(candidate.update).toHaveBeenCalled();

    const active = updatable();
    await expect(build(active.prisma).update('ana', { id: 'ana', classGroupId: '' } as never)).rejects.toMatchObject({
      response: expect.objectContaining({ missingFields: ['classGroupId'] }),
    });
  });

  it('refuses another organization as before', async () => {
    const { prisma } = updatable();
    await expect(build(prisma, 'org-2').update('ana', { id: 'ana', firstName: 'X' } as never)).rejects.toMatchObject({ status: 403 });
  });
});

describe('attach user', () => {
  function attachable(pk: boolean) {
    const prisma = {
      student: {
        findUnique: jest.fn(async () => ({ organizationId: 'org-1' })),
        findUniqueOrThrow: jest.fn(async () => ({ id: 'ana', userId: null, firstName: 'Ana', fatherName: 'Pérez', organizationId: 'org-1', classGroupId: 'G1' })),
      },
      classGroup: {
        findUnique: jest.fn(async () => ({
          studyPlan: pk ? { name: 'Pre-Kínder', shortName: 'PK', degree: { name: 'Preescolar', shortName: 'PRE' } } : { name: '3° Primaria', shortName: '3P', degree: { name: 'Primaria', shortName: 'PRI' } },
        })),
      },
      user: { findUnique: jest.fn(async () => ({ id: 'taken' })) },
    };
    return prisma;
  }

  it('refuses a student of a PK level', async () => {
    const prisma = attachable(true);
    await expect(build(prisma).attachUser('ana', { email: 'ana@x.com' })).rejects.toMatchObject({ message: PK_NO_ACCESS, status: 400, response: { code: 'PK_NO_ACCESS' } });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('goes on for other levels', async () => {
    const prisma = attachable(false);
    // The fake email is taken, which is the next check after the PK rule.
    await expect(build(prisma).attachUser('ana', { email: 'ana@x.com' })).rejects.toMatchObject({ status: 409, message: errorText('communication.emailUnavailable') });
  });
});

describe('PK detection', () => {
  it.each([
    [{ name: 'Pre-Kínder' }],
    [{ name: 'Prekinder' }],
    [{ name: 'PK' }],
    [{ name: 'PK-4' }],
    [{ name: 'Nivel 1', shortName: 'Pre-K' }],
    [{ name: '1° Preescolar', degree: { name: 'Pre Kínder' } }],
    [{ name: 'x', degree: { name: 'x', shortName: 'PK' } }],
    [{ name: 'Kínder' }],
    [{ name: 'KINDER' }],
    [{ name: 'Kinder' }],
    [{ name: 'Kinder 2' }],
    [{ name: 'Nivel 1', degree: { name: 'Kínder' } }],
    // K + i + a combining accent + nder (decomposed form).
    [{ name: 'K\u0069\u0301nder' }],
  ])('treats %j as PK', (plan) => expect(isPkPlan(plan)).toBe(true));

  it.each([
    // A longer word that only starts with it is not the level.
    [{ name: 'Kinderland Academy' }],
    [{ name: 'Kindergarten' }],
    [{ name: '3° Primaria', shortName: '3P', degree: { name: 'Primaria', shortName: 'PRI' } }],
    [{ name: 'Park' }],
    [null],
  ])('does not treat %j as PK', (plan) => expect(isPkPlan(plan)).toBe(false));
});

describe('create student — household (PPL-002 BR .4)', () => {
  const { householdId: _chosen, ...WITHOUT_HOUSEHOLD } = COMPLETE;
  const HOUSEHOLD_MISSING = 'Asigna un hogar al estudiante.';

  it('answers 400 "Asigna un hogar al estudiante." without a household, and writes nothing', async () => {
    const { prisma } = fakePrisma();
    const error = await build(prisma).create(WITHOUT_HOUSEHOLD as never).catch((e: BadRequestException) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).message).toBe(HOUSEHOLD_MISSING);
    expect((error as BadRequestException).getResponse()).toMatchObject({ statusCode: 400, missingFields: ['householdId'] });
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([[''], ['  ']])('treats a blank householdId (%j) as missing', async (blank) => {
    const { prisma } = fakePrisma();
    await expect(build(prisma).create({ ...COMPLETE, householdId: blank } as never)).rejects.toMatchObject({ message: HOUSEHOLD_MISSING });
  });

  it('still lists the other missing fields next to the household', async () => {
    const { prisma } = fakePrisma();
    await expect(build(prisma).create({ ...WITHOUT_HOUSEHOLD, documentId: '' } as never)).rejects.toMatchObject({
      message: HOUSEHOLD_MISSING,
      response: expect.objectContaining({ missingFields: ['documentId', 'householdId'] }),
    });
  });

  it("assigns an existing household of the caller's organization", async () => {
    const { prisma, tx, created } = fakePrisma();
    await build(prisma).create(COMPLETE as never);
    expect(prisma.household.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'H1', organizationId: 'org-1' } }));
    expect(created[0]).toMatchObject({ householdId: 'H1' });
    expect(tx.household.create).not.toHaveBeenCalled();
  });

  it("answers 404 for a household of another organization, before anything is written", async () => {
    const { prisma } = fakePrisma();
    await expect(build(prisma).create({ ...COMPLETE, householdId: 'H-other-org', email: 'a@x.com' } as never)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates a new household with the student in the same transaction, in the caller organization', async () => {
    const { prisma, tx, created } = fakePrisma();
    await build(prisma).create({
      ...WITHOUT_HOUSEHOLD,
      organizationId: 'org-evil',
      household: { name: ' Familia Castillo Pérez ', address: ' Calle 1 ', phone: ' 6000-0000 ' },
    } as never);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.household.create).toHaveBeenCalledWith({
      data: { organizationId: 'org-1', name: 'Familia Castillo Pérez', address: 'Calle 1', phone: '6000-0000' },
      select: { id: true },
    });
    expect(created[0]).toMatchObject({ householdId: 'H-new', organizationId: 'org-1' });
    expect(created[0]).not.toHaveProperty('address');
  });

  it.each([
    [{ name: '', address: 'Calle 1' }],
    [{ name: 'Familia Castillo', address: '  ' }],
    [{ address: 'Calle 1' }],
  ])('refuses a new household without a name and an address (%j)', async (household) => {
    const { prisma } = fakePrisma();
    await expect(build(prisma).create({ ...WITHOUT_HOUSEHOLD, household } as never)).rejects.toMatchObject({
      status: 400,
      message: 'El hogar necesita un nombre y una dirección.',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('prefers the chosen household over an inline one', async () => {
    const { prisma, tx, created } = fakePrisma();
    await build(prisma).create({ ...COMPLETE, household: { name: 'Otra', address: 'Calle 2' } } as never);
    expect(created[0]).toMatchObject({ householdId: 'H1' });
    expect(tx.household.create).not.toHaveBeenCalled();
  });

  it('lets office staff with MANAGE_STUDENTS create a student with a new household', async () => {
    const { prisma, created } = fakePrisma();
    const staff = { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: ['MANAGE_STUDENTS'] };
    const service = new StudentsService(prisma as never, { requestMagicLink: jest.fn() } as never, { user: staff } as never);
    await service.create({ ...WITHOUT_HOUSEHOLD, household: { name: 'Familia X', address: 'Calle 3' } } as never);
    expect(created[0]).toMatchObject({ householdId: 'H-new' });
  });
});

describe('required fields', () => {
  it('lists the empty ones in form order', () => {
    expect(missingStudentFields({ firstName: ' ', gender: 'MALE' })).toEqual(['firstName', 'fatherName', 'documentId', 'birthDate', 'classGroupId', 'householdId']);
  });

  it('skips the group for a candidate only', () => {
    expect(missingStudentFields({ ...COMPLETE, classGroupId: null, enrollmentStatus: 'CANDIDATE' })).toEqual([]);
    expect(missingStudentFields({ ...COMPLETE, classGroupId: null, enrollmentStatus: 'RETIRED' })).toEqual(['classGroupId']);
  });
});

describe('students without a middle or maternal name', () => {
  it('builds the full name from the names that exist', async () => {
    const studentsService = {
      findManyByClassGroupId: async () => [{ id: 's1', firstName: 'Ana', middleName: null, fatherName: 'Pérez', motherName: null, user: null }],
    };
    const controller = new StudentsController(studentsService as never, {} as never, {} as never, {} as never);
    const [row] = await controller.findManyByClassGroupId({ user: { role: 'ORG_ADMIN' } } as never, 'G1');
    expect(row.fullName).toBe('Ana Pérez');
  });
});
