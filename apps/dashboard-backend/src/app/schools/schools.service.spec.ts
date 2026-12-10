import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { SchoolsService } from './schools.service';

describe('SchoolsService', () => {
  let service: SchoolsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      // The constructor reads the R2 settings from ConfigService.
      providers: [SchoolsService, { provide: ConfigService, useValue: { get: () => undefined } }],
    })
      .useMocker(() => ({}))
      .compile();

    service = await module.resolve(SchoolsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

describe('SchoolsService store link and status (STO-001-S01)', () => {
  function build(taken: string[] = []) {
    const prisma = {
      school: {
        findFirst: jest.fn(async ({ where }: { where: { slug: string } }) =>
          taken.includes(where.slug) ? { id: 'other' } : null,
        ),
        create: jest.fn(async ({ data }: { data: { slug: string } }) => data),
        findMany: jest.fn(async () => [
          { id: 'S1', storeSettings: { status: 'OPEN' } },
          { id: 'S2', storeSettings: null },
        ]),
      },
    };
    const service = new SchoolsService(
      prisma as never,
      { get: () => undefined } as never,
      { user: { organizationId: 'org-1' } } as never,
    );
    return { service, prisma };
  }

  it('never gives a school the link "manage", which is the Tiendas page', async () => {
    const { service, prisma } = build();
    await service.create({ name: 'Manage', shortName: 'Manage' } as never);
    expect(prisma.school.create.mock.calls[0][0].data.slug).toBe('manage-1');
  });

  it('replaces an explicit "manage" link too', async () => {
    const { service, prisma } = build();
    await service.create({ name: 'Colegio', shortName: 'Colegio', slug: ' Manage ' } as never);
    expect(prisma.school.create.mock.calls[0][0].data.slug).toBe('colegio');
  });

  it('puts the store status on each school of the list, OFF when there is no store', async () => {
    const { service } = build();
    const schools = await service.findAll();
    expect(schools.map((s) => [s.id, s.storeStatus])).toEqual([
      ['S1', 'OPEN'],
      ['S2', 'OFF'],
    ]);
  });
});
