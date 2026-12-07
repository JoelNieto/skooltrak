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

import { Perm, PERMISSIONS_KEY } from '@/auth';
import { BadRequestException, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { OMITTED_BY_DEFAULT } from '../prisma.service';
import { StudentsService } from '../students/students.service';
import { HouseholdInput, UpdateHouseholdInput } from './dto/household.input';
import { HouseholdsController } from './households.controller';
import { householdAccess, HouseholdsService, SEARCH_LIMIT } from './households.service';
import { householdName } from './household-name';

/**
 * PPL-002-S06: households (FR .9, BR .4) by the rows of the PPL-001 matrix, "Family address and phones": admins edit,
 * staff with MANAGE_STUDENTS view, teachers, guardians and students reach the household only through a student's
 * profile. Everything is scoped to the caller's organization.
 */

interface HouseholdRow {
  id: string;
  organizationId: string;
  name: string;
  address: string;
  phone: string;
  addressNeedsReview: boolean;
}

/** Prisma's `select`: only the columns asked for (the relations the fake adds by hand are kept). */
function pick<T extends object>(row: T, select: Record<string, unknown>): Partial<T> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => key in select)) as Partial<T>;
}

function fakePrisma() {
  const households: HouseholdRow[] = [
    { id: 'H1', organizationId: 'org-1', name: 'Familia Castillo Pérez', address: 'Calle 2', phone: '6000-0000', addressNeedsReview: true },
    { id: 'H-other', organizationId: 'org-2', name: 'Familia Otra', address: 'Av. 9', phone: '', addressNeedsReview: false },
  ];
  const students = [
    { id: 'ana', firstName: 'Ana', fatherName: 'Castillo', householdId: 'H1', organizationId: 'org-1', userId: 'u-ana', school: { id: 'SA', name: 'Colegio A' }, classGroup: { id: 'GA', name: '5A', teacher: null }, parents: [] },
    { id: 'luis', firstName: 'Luis', fatherName: 'Castillo', householdId: 'H1', organizationId: 'org-1', userId: null, school: { id: 'SB', name: 'Colegio B' }, classGroup: null, parents: [] },
  ];
  const guardians = [{ id: 'p1', firstName: 'Paco', fatherName: 'Castillo', relationship: 'Padre', householdId: 'H1' }];
  const prisma = {
    household: {
      findFirst: jest.fn(async ({ where, select }: { where: { id: string; organizationId: string }; select: Record<string, unknown> }) => {
        const found = households.find((h) => h.id === where.id && h.organizationId === where.organizationId);
        return found && pick({ ...found, parents: guardians.filter((g) => g.householdId === found.id) }, select);
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<HouseholdRow> }) => {
        Object.assign(households.find((h) => h.id === where.id)!, data);
        return { id: where.id };
      }),
      create: jest.fn(async ({ data }: { data: Omit<HouseholdRow, 'id' | 'addressNeedsReview'> }) => {
        const row = { id: `H${households.length + 1}`, addressNeedsReview: false, ...data };
        households.push(row);
        return { id: row.id };
      }),
      findMany: jest.fn(async ({ select }: { select: Record<string, unknown> }) => [
        pick(
          {
            ...households[0],
            students: [{ id: 'ana', firstName: 'Ana', fatherName: 'Castillo' }, { id: 'luis', firstName: 'Luis', fatherName: 'Castillo' }],
            parents: guardians,
          },
          select,
        ),
      ]),
    },
    student: {
      findMany: jest.fn(async ({ where }: { where: { householdId: string; organizationId: string } }) =>
        students.filter((s) => s.householdId === where.householdId && s.organizationId === where.organizationId),
      ),
    },
    courseEnrollment: { findMany: jest.fn(async () => []) },
  };
  return { prisma, households };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  staff: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] },
  teacher: { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  // A teacher role holding MANAGE_STUDENTS is still the teacher row, not staff.
  'teacher with MANAGE_STUDENTS': { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_STUDENTS] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1' },
  student: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1' },
  'seeded STAFF without MANAGE_STUDENTS': { userId: 'u-staff', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  'a user without an organization': { userId: 'u-x', role: 'ORG_ADMIN', organizationId: null },
} satisfies Record<string, Caller>;

function build(user: Caller) {
  const { prisma, households } = fakePrisma();
  const request = { user: { permissions: [], ...user } } as never;
  const students = new StudentsService(prisma as never, {} as never, request);
  return { service: new HouseholdsService(prisma as never, students, request), prisma, households };
}

const readers = ['admin', 'staff'] as const;
const refused = ['teacher', 'teacher with MANAGE_STUDENTS', 'guardian', 'student', 'seeded STAFF without MANAGE_STUDENTS', 'a user without an organization'] as const;

describe('households — who may read and edit (PPL-001 matrix, "Family address and phones")', () => {
  it.each([
    ['admin', 'edit'],
    ['staff', 'view'],
    ...refused.map((row) => [row, null] as const),
  ])('gives %s: %s', (row, access) => {
    expect(householdAccess({ permissions: [], ...callers[row as keyof typeof callers] } as never)).toBe(access);
  });

  it.each(readers)('lets %s read a household with its students and guardians', async (row) => {
    const { service } = build(callers[row]);
    expect(await service.findOne('H1')).toEqual({
      id: 'H1',
      name: 'Familia Castillo Pérez',
      address: 'Calle 2',
      phone: '6000-0000',
      addressNeedsReview: true,
      access: row === 'admin' ? 'edit' : 'view',
      students: [
        { id: 'ana', name: 'Ana Castillo', school: { id: 'SA', name: 'Colegio A' }, group: { id: 'GA', name: '5A' } },
        { id: 'luis', name: 'Luis Castillo', school: { id: 'SB', name: 'Colegio B' }, group: null },
      ],
      guardians: [{ id: 'p1', name: 'Paco Castillo', relationship: 'Padre' }],
    });
  });

  it.each(refused)('refuses %s with 403 on every endpoint and touches nothing', async (row) => {
    const { service, prisma } = build(callers[row]);
    await expect(service.findOne('H1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update('H1', { address: 'Calle 9' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create({ name: 'Familia X', address: 'Calle 1' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.search('castillo')).rejects.toBeInstanceOf(ForbiddenException);
    for (const call of [prisma.household.findFirst, prisma.household.update, prisma.household.create, prisma.household.findMany]) {
      expect(call).not.toHaveBeenCalled();
    }
  });

  it('lets only admins edit: staff get 403 and nothing is written', async () => {
    const { service, prisma, households } = build(callers.staff);
    await expect(service.update('H1', { address: 'Calle 9' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.household.update).not.toHaveBeenCalled();
    expect(households[0].address).toBe('Calle 2');
  });

  it('guards every route with MANAGE_STUDENTS', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, HouseholdsController)).toEqual([Perm.MANAGE_STUDENTS]);
  });
});

describe('households — scoped to the caller organization', () => {
  it.each([
    ['admin', callers.admin],
    ['staff', callers.staff],
  ])("answers 404 to %s of another organization for a household they don't own", async (_row, user) => {
    const other = { ...user, organizationId: 'org-2' };
    const { service } = build(other);
    await expect(service.findOne('H1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 404, not 403, to an admin of another organization on PUT, and writes nothing', async () => {
    const { service, prisma, households } = build({ ...callers.admin, organizationId: 'org-2' });
    await expect(service.update('H1', { address: 'Calle 9', name: 'Hackeada' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.household.update).not.toHaveBeenCalled();
    expect(households[0]).toMatchObject({ address: 'Calle 2', name: 'Familia Castillo Pérez' });
  });

  it("looks households up by id and the caller's organization together", async () => {
    const { service, prisma } = build(callers.admin);
    await service.findOne('H1');
    expect(prisma.household.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'H1', organizationId: 'org-1' } }));
  });

  it("creates in the caller's organization, whatever the body says", async () => {
    const { service, prisma } = build(callers.admin);
    await service.create({ name: 'Familia Nueva', address: 'Calle 5', organizationId: 'org-evil' } as never);
    expect(prisma.household.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organizationId: 'org-1' }) }));
  });

  it("searches only the caller's organization", async () => {
    const { service, prisma } = build(callers.staff);
    await service.search('castillo');
    expect(prisma.household.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1' }), take: SEARCH_LIMIT }));
  });

  it('does not list the students of another organization in a household read', async () => {
    const { service, prisma } = build(callers.admin);
    await service.findOne('H1');
    expect(prisma.student.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ householdId: 'H1', organizationId: 'org-1' }) }));
  });
});

describe('households — PUT', () => {
  it('changes the name, address and phone for every sibling, and clears Revisar dirección', async () => {
    const { service, households } = build(callers.admin);
    const result = await service.update('H1', { name: ' Familia Castillo ', address: ' Calle 7 ', phone: ' 6111-1111 ' });
    expect(households[0]).toMatchObject({ name: 'Familia Castillo', address: 'Calle 7', phone: '6111-1111', addressNeedsReview: false });
    expect(result).toMatchObject({ address: 'Calle 7', addressNeedsReview: false });
    // Both siblings are read from the same household, so both show the new address.
    expect(result.students.map((s) => s.id)).toEqual(['ana', 'luis']);
  });

  it('keeps the flag when the address is not part of the save', async () => {
    const { service, households } = build(callers.admin);
    await service.update('H1', { phone: '6222-2222' });
    expect(households[0]).toMatchObject({ phone: '6222-2222', address: 'Calle 2', addressNeedsReview: true });
  });

  it('clears the flag when the same address is saved again: it is the school confirming it', async () => {
    const { service, households } = build(callers.admin);
    await service.update('H1', { address: 'Calle 2' });
    expect(households[0].addressNeedsReview).toBe(false);
  });

  it('refuses a blank name', async () => {
    const { service, prisma } = build(callers.admin);
    await expect(service.update('H1', { name: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.household.update).not.toHaveBeenCalled();
  });

  it('writes only the fields sent', async () => {
    const { service, prisma } = build(callers.admin);
    await service.update('H1', { phone: '1' });
    expect(prisma.household.update).toHaveBeenCalledWith({ where: { id: 'H1' }, data: { phone: '1' }, select: { id: true } });
  });
});

describe('households — POST and search', () => {
  it.each(readers)('lets %s create a household (the picker creates one for a new family)', async (row) => {
    const { service, households } = build(callers[row]);
    const created = await service.create({ name: ' Familia Nueva ', address: ' Calle 5 ', phone: ' 6333-3333 ' });
    expect(households[households.length - 1]).toMatchObject({ organizationId: 'org-1', name: 'Familia Nueva', address: 'Calle 5', phone: '6333-3333' });
    expect(created).toMatchObject({ name: 'Familia Nueva', students: [], guardians: [], addressNeedsReview: false });
  });

  it.each([
    [{ name: '', address: 'Calle 5' }],
    [{ name: 'Familia', address: ' ' }],
    [{ address: 'Calle 5' }],
    [{ name: 'Familia' }],
  ])('refuses a household without a name and an address (%j)', async (body) => {
    const { service, prisma } = build(callers.admin);
    await expect(service.create(body as never)).rejects.toMatchObject({ status: 400, message: 'El hogar necesita un nombre y una dirección.' });
    expect(prisma.household.create).not.toHaveBeenCalled();
  });

  it('searches by household, guardian and student name, every word of the search having to match', async () => {
    const { service, prisma } = build(callers.staff);
    const result = await service.search('  Ana  castillo ');
    expect(result).toEqual([
      {
        id: 'H1',
        name: 'Familia Castillo Pérez',
        address: 'Calle 2',
        phone: '6000-0000',
        addressNeedsReview: true,
        students: [{ id: 'ana', name: 'Ana Castillo' }, { id: 'luis', name: 'Luis Castillo' }],
        guardians: [{ id: 'p1', name: 'Paco Castillo', relationship: 'Padre' }],
      },
    ]);
    const [{ where }] = prisma.household.findMany.mock.calls[0] as unknown as [{ where: { AND: { OR: Record<string, unknown>[] }[] } }];
    expect(where.AND).toHaveLength(2);
    const contains = (token: string) => ({ contains: token, mode: 'insensitive' });
    for (const [i, token] of ['Ana', 'castillo'].entries()) {
      const branches = where.AND[i].OR;
      expect(branches).toContainEqual({ name: contains(token) });
      expect(branches).toContainEqual({ parents: { some: { OR: [{ firstName: contains(token) }, { fatherName: contains(token) }, { motherName: contains(token) }] } } });
      expect(branches).toContainEqual(expect.objectContaining({ students: { some: expect.objectContaining({ OR: expect.arrayContaining([{ firstName: contains(token) }]) }) } }));
    }
  });

  it('lists the first households by name when nothing is searched', async () => {
    const { service, prisma } = build(callers.admin);
    await service.search(undefined);
    expect(prisma.household.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1' }, orderBy: { name: 'asc' } }));
  });

  it("returns a household's address and phone only through selects: the client omits them by default", () => {
    expect(OMITTED_BY_DEFAULT.household).toEqual({ address: true, phone: true });
  });
});

describe('households — input and naming', () => {
  const pipe = new ValidationPipe({ transform: true });

  it('trims the text and keeps the phone optional', async () => {
    const body = (await pipe.transform({ name: ' Familia X ', address: ' Calle 1 ' }, { type: 'body', metatype: HouseholdInput })) as HouseholdInput;
    expect(body).toMatchObject({ name: 'Familia X', address: 'Calle 1' });
  });

  it('limits the lengths', async () => {
    await expect(pipe.transform({ name: 'x'.repeat(121), address: 'a' }, { type: 'body', metatype: HouseholdInput })).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform({ address: 'x'.repeat(301) }, { type: 'body', metatype: UpdateHouseholdInput })).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform({ phone: 'x'.repeat(41) }, { type: 'body', metatype: UpdateHouseholdInput })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('names a household from the first student\'s surnames, as the migration does', () => {
    expect(householdName('Castillo', 'Pérez')).toBe('Familia Castillo Pérez');
    expect(householdName(' Castillo ', null)).toBe('Familia Castillo');
    expect(householdName('', '')).toBe('Familia');
  });
});
