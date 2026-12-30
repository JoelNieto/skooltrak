import { UnauthorizedException } from '@nestjs/common';
import { MeService } from './me.service';

jest.mock('@/auth', () => ({}));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {} }));

const school = (id: string, name: string, logo = `logos/${id}.png`) => ({
  id,
  name,
  shortName: name.slice(0, 3),
  logo,
  primaryColor: '#123456',
  secondaryColor: null,
  tertiaryColor: null,
});

function setup(parents: unknown[]) {
  const findMany = jest.fn(async () => parents);
  const prisma = { parent: { findMany } };
  const schools = {
    getLogoUrl: jest.fn(async (key: string) => (key === 'broken' ? Promise.reject(new Error('r2')) : `https://cdn/${key}`)),
  };
  return { service: new MeService(prisma as never, schools as never), findMany };
}

describe('MeService.organizations (MOB-001-S02)', () => {
  const user = { userId: 'parent-1', organizationId: 'org-b', role: 'PARENT' };

  it('@FR-MOB-001.6 lists each organization with the schools its linked children attend', async () => {
    const { service, findMany } = setup([
      {
        organization: { id: 'org-b', name: 'Organización B' },
        students: [
          { id: 's2', firstName: 'Beto', fatherName: 'Pérez', classGroup: { name: '8°A' }, school: school('sch-2', 'Colegio Norte') },
          { id: 's1', firstName: 'Ana', fatherName: 'Pérez', classGroup: null, school: school('sch-2', 'Colegio Norte') },
        ],
      },
      {
        organization: { id: 'org-a', name: 'Organización A' },
        students: [{ id: 's3', firstName: 'Carla', fatherName: 'Pérez', classGroup: { name: '3°B' }, school: school('sch-1', 'Academia Sur') }],
      },
    ]);

    const result = await service.organizations(user as never, 'org-b');

    // BR-MOB-001.3 / FRD §5: only the caller's own Parent profiles with a linked child.
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'parent-1', students: { some: {} } } }));
    expect(result.map((o) => [o.name, o.active])).toEqual([
      ['Organización A', false],
      ['Organización B', true],
    ]);
    const [north] = result[1].schools;
    expect(north).toMatchObject({ id: 'sch-2', name: 'Colegio Norte', logoUrl: 'https://cdn/logos/sch-2.png', primaryColor: '#123456' });
    expect(north.children).toEqual([
      { id: 's1', name: 'Ana Pérez', classGroup: null },
      { id: 's2', name: 'Beto Pérez', classGroup: '8°A' },
    ]);
    expect(north).not.toHaveProperty('logo');
  });

  it('@FR-MOB-001.7 returns no logo URL when storage fails, instead of failing the list', async () => {
    const { service } = setup([
      {
        organization: { id: 'org-a', name: 'A' },
        students: [{ id: 's1', firstName: 'Ana', fatherName: 'P', classGroup: null, school: school('sch-1', 'Sur', 'broken') }],
      },
    ]);
    const [org] = await service.organizations(user as never, null);
    expect(org.schools[0].logoUrl).toBeNull();
  });

  it('is empty for a user without linked children', async () => {
    const { service } = setup([]);
    await expect(service.organizations(user as never, null)).resolves.toEqual([]);
  });

  it('refuses anonymous callers', async () => {
    const { service } = setup([]);
    await expect(service.organizations(undefined, null)).rejects.toThrow(UnauthorizedException);
  });
});

describe('MeService.mySchools (sidebar school list)', () => {
  const row = (id: string, status?: 'OPEN' | 'PAUSED', logo: string | null = `logos/${id}.png`) => ({
    id,
    name: `Colegio ${id}`,
    shortName: id,
    slug: `slug-${id}`,
    logo,
    organizationId: 'org-1',
    city: 'Panamá',
    currentYear: 2026,
    timezone: 'America/Panama',
    primaryColor: '#123456',
    secondaryColor: '#654321',
    tertiaryColor: null,
    storeSettings: status ? { status } : null,
  });

  function build(rows: unknown[]) {
    const findMany = jest.fn(async () => rows);
    const getLogoUrl = jest.fn(async (key: string) => `https://cdn/${key}`);
    const service = new MeService({ school: { findMany } } as never, { getLogoUrl } as never);
    return { service, findMany, getLogoUrl };
  }

  it('lists only the caller organization, oldest first, for a user without VIEW_SCHOOLS', async () => {
    const { service, findMany } = build([row('a', 'OPEN')]);
    const result = await service.mySchools({ userId: 'p1', organizationId: 'org-1', role: 'PARENT' } as never);
    expect(result).toHaveLength(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-1' }, orderBy: { createdAt: 'asc' } }),
    );
  });

  it('maps the store status, defaulting to OFF without settings', async () => {
    const { service } = build([row('a', 'OPEN'), row('b', 'PAUSED'), row('c')]);
    const result = await service.mySchools({ organizationId: 'org-1' } as never);
    expect(result.map((s) => s.storeStatus)).toEqual(['OPEN', 'PAUSED', 'OFF']);
  });

  it('returns only the fields the web app reads and a signed logo URL', async () => {
    const { service, findMany } = build([row('a', 'OPEN')]);
    const [school] = await service.mySchools({ organizationId: 'org-1' } as never);
    expect(Object.keys(school).sort()).toEqual(
      ['city', 'currentYear', 'id', 'logo', 'logoUrl', 'name', 'organizationId', 'primaryColor', 'secondaryColor', 'shortName', 'slug', 'storeStatus', 'tertiaryColor', 'timezone'].sort(),
    );
    expect(school.logoUrl).toBe('https://cdn/logos/a.png');
    const select = (findMany.mock.calls[0] as unknown as [{ select: Record<string, unknown> }])[0].select;
    expect(Object.keys(select).sort()).toEqual(
      ['city', 'currentYear', 'id', 'logo', 'name', 'organizationId', 'primaryColor', 'secondaryColor', 'shortName', 'slug', 'storeSettings', 'tertiaryColor', 'timezone'].sort(),
    );
  });

  it('a school without a logo, or whose signing fails, gets a null logoUrl', async () => {
    const { service, getLogoUrl } = build([row('a', 'OPEN', null), row('b', 'OPEN')]);
    getLogoUrl.mockRejectedValueOnce(new Error('r2'));
    const result = await service.mySchools({ organizationId: 'org-1' } as never);
    expect(result.map((s) => s.logoUrl)).toEqual([null, null]);
  });

  it('a user with no organization gets [] without querying', async () => {
    const { service, findMany } = build([row('a')]);
    expect(await service.mySchools({ userId: 'u', organizationId: null } as never)).toEqual([]);
    expect(await service.mySchools(undefined)).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
