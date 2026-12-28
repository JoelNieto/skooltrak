jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ParentsService } from './parents.service';

/** What the directory hands to `prisma.parent.findMany`. */
type FindManyArgs = {
  where: { organizationId?: string; OR?: unknown[]; students?: unknown };
  select?: Record<string, unknown>;
  orderBy?: unknown;
  skip?: number;
  take?: number;
};

/**
 * The parent directory (admins, teachers and office staff) only ever reaches the caller's
 * organization, and shows contact details rather than the parent's personal profile.
 */
function setup(user: { organizationId?: string } | undefined = { organizationId: 'org-1' }) {
  const prisma = {
    student: {
      findFirst: jest.fn(async () => ({ householdId: 'H1' })),
      // Every student asked about is in the organization.
      count: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.length),
    },
    parent: {
      create: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'p-new', ...(data as object) })),
      update: jest.fn(async ({ data }: { data: unknown }) => ({ id: 'p1', ...(data as object) })),
      findMany: jest.fn<Promise<{ id: string }[]>, [FindManyArgs]>(async () => [{ id: 'p1' }]),
      count: jest.fn(async () => 1),
      findFirstOrThrow: jest.fn(async () => ({ id: 'p1' })),
      findFirst: jest.fn(async () => ({ id: 'p1' })),
    },
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const service = new ParentsService(prisma as never, { user } as never);
  /** The arguments of the first `findMany` call. */
  const firstFindMany = (): FindManyArgs => prisma.parent.findMany.mock.calls[0][0];
  return { service, prisma, firstFindMany };
}

const page = { skip: 0, pageSize: 10, page: 1 };

describe('ParentsService directory', () => {
  it('lists one page of the caller organization, with the total', async () => {
    const { service, prisma, firstFindMany } = setup();

    const result = await service.findAll({ ...page } as never);

    const args = firstFindMany();
    expect(args.where).toEqual({ organizationId: 'org-1' });
    expect(args).toMatchObject({ skip: 0, take: 10 });
    expect(prisma.parent.count).toHaveBeenCalledWith({ where: { organizationId: 'org-1' } });
    expect(result.data).toEqual([{ id: 'p1' }]);
    expect(result.meta.total).toBe(1);
  });

  it('selects contact details, not the personal profile', async () => {
    const { service, firstFindMany } = setup();

    await service.findAll({ ...page } as never);

    const { select } = firstFindMany();
    expect(select).toMatchObject({ phone: true, email: true, relationship: true });
    for (const field of ['documentId', 'occupation', 'workPhone', 'address']) {
      expect(select).not.toHaveProperty(field);
    }
  });

  it('keeps a search inside the organization', async () => {
    const { service, firstFindMany } = setup();

    await service.findAll({ ...page, search: 'ana' } as never);

    const { where } = firstFindMany();
    expect(where.organizationId).toBe('org-1');
    expect(where.OR).toEqual(expect.arrayContaining([{ firstName: { contains: 'ana', mode: 'insensitive' } }]));
  });

  it('falls back to name order for an unknown sort column', async () => {
    const { service, firstFindMany } = setup();

    await service.findAll({ ...page, orderBy: 'password', orderDirection: 'desc' } as never);

    expect(firstFindMany().orderBy).toEqual([
      { firstName: 'asc' },
      { fatherName: 'asc' },
      { id: 'asc' },
    ]);
  });

  it('matches nothing for a session without an organization', async () => {
    const { service, firstFindMany } = setup({});

    await service.findAll({ ...page } as never);

    expect(firstFindMany().where).toEqual({ organizationId: '' });
  });

  it('looks up one parent, and a student’s parents, only in the caller organization', async () => {
    const { service, prisma } = setup();

    await service.findOne('p1');
    await service.findByStudentId('st1');

    expect(prisma.parent.findFirstOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'p1', organizationId: 'org-1' } }),
    );
    expect(prisma.parent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-1', students: { some: { id: 'st1' } } } }),
    );
  });
});

describe('ParentsService households (PPL-002-S06)', () => {
  it("puts a new guardian in the household of the first student they are linked to, in the caller's organization", async () => {
    const { service, prisma } = setup();
    await service.create({ firstName: 'Paco', organizationId: 'org-1', studentIds: ['s1', 's2'] } as never);
    expect(prisma.student.findFirst).toHaveBeenCalledWith({ where: { id: 's1', organizationId: 'org-1' }, select: { householdId: true } });
    expect(prisma.parent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ householdId: 'H1', students: { connect: [{ id: 's1' }, { id: 's2' }] } }) }));
  });

  it('never takes the household from a body', async () => {
    const { service, prisma } = setup();
    await service.create({ firstName: 'Paco', organizationId: 'org-1', householdId: 'H-other-org' } as never);
    expect(prisma.parent.create.mock.calls[0][0].data).not.toHaveProperty('householdId', 'H-other-org');
    await service.update('p1', { id: 'p1', firstName: 'Paco', householdId: 'H-other-org' } as never);
    expect(prisma.parent.update.mock.calls[0][0].data).not.toHaveProperty('householdId');
  });
});
