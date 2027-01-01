import { BadRequestException } from '@nestjs/common';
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

describe('SchoolsService: the logo key', () => {
  const ISSUED = 'schools/S1/logo-1700000000000.png';
  const STORED = 'logos/s1.png';

  function build() {
    const prisma = {
      school: {
        findUnique: jest.fn(async () => ({ logo: STORED })),
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: { data: unknown }) => data),
        update: jest.fn(async ({ data }: { data: unknown }) => data),
      },
    };
    const service = new SchoolsService(
      prisma as never,
      { get: () => undefined } as never,
      { user: { organizationId: 'org-1' } } as never,
    );
    return { service, prisma };
  }

  const REFUSED: [string, unknown][] = [
    ["another school's key", 'schools/S2/logo-1700000000000.png'],
    ['a key of another area of storage', 'courses/c-1/u-1/logo-1700000000000.png'],
    ['an extra segment', 'schools/S1/more/logo-1700000000000.png'],
    ['a parent segment', 'schools/S1/../S2/logo-1700000000000.png'],
    ['another file name', 'schools/S1/cover.png'],
    ['a web address', 'https://example.com/logo.png'],
  ];

  it.each([
    ['the key issued for the upload', ISSUED],
    ['the logo the school already has', STORED],
  ])('saves %s', async (_label, logo) => {
    const { service, prisma } = build();

    await service.updateLogo('S1', logo);
    await service.update('S1', { id: 'S1', logo });

    expect(prisma.school.update).toHaveBeenCalledTimes(2);
    expect(prisma.school.update).toHaveBeenLastCalledWith({ where: { id: 'S1' }, data: { logo } });
  });

  it('clears the logo with an empty value on update', async () => {
    const { service, prisma } = build();

    await service.update('S1', { id: 'S1', logo: '' });

    expect(prisma.school.update).toHaveBeenCalledWith({ where: { id: 'S1' }, data: { logo: '' } });
  });

  it.each([...REFUSED, ['an empty value', ''], ['a value that is not text', 7]])(
    'refuses %s on the logo update and writes nothing',
    async (_label, logo) => {
      const { service, prisma } = build();

      await expect(service.updateLogo('S1', logo as string)).rejects.toThrow(BadRequestException);

      expect(prisma.school.update).not.toHaveBeenCalled();
    },
  );

  it.each([...REFUSED, ['a value that is not text', 7], ['null', null]])(
    'refuses %s on the school update and writes nothing',
    async (_label, logo) => {
      const { service, prisma } = build();

      await expect(service.update('S1', { id: 'S1', logo: logo as string })).rejects.toThrow(BadRequestException);

      expect(prisma.school.update).not.toHaveBeenCalled();
    },
  );

  it('creates a school with an empty logo', async () => {
    const { service, prisma } = build();

    await service.create({ name: 'Colegio', shortName: 'Colegio', logo: '' } as never);

    expect(prisma.school.create).toHaveBeenCalled();
  });

  it.each([...REFUSED, ['the shape of an issued key', ISSUED], ['null', null]])(
    'refuses %s on a new school and writes nothing',
    async (_label, logo) => {
      const { service, prisma } = build();

      await expect(service.create({ name: 'Colegio', shortName: 'Colegio', logo } as never)).rejects.toThrow(
        BadRequestException,
      );

      expect(prisma.school.create).not.toHaveBeenCalled();
    },
  );
});
