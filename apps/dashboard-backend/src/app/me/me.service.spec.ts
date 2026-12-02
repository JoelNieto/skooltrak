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
