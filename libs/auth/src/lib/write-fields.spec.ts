import { BadRequestException } from '@nestjs/common';
import { OrganizationsController } from './organizations/organizations.controller';
import { OrganizationsService } from './organizations/organizations.service';
import { PermissionsService } from './permissions/permissions.service';
import { pickFields, requireIds, requireText } from './pick-fields';
import { RolesService } from './roles/roles.service';
import { UsersService } from './users/users.service';

// The real client loads the generated Prisma client; each test passes its own.
vi.mock('./prisma.service', () => ({ PrismaService: class {} }));

type Args = { data?: Record<string, unknown> };

/** A Prisma stand-in: records the arguments of every query as `model.method`. */
function fakePrisma(answers: Record<string, unknown> = {}) {
  const calls: [string, Args][] = [];
  const prisma = new Proxy(
    {},
    {
      get: (_t, model: string) =>
        new Proxy(
          {},
          {
            get: (_m, method: string) => async (args: Args) => {
              calls.push([`${model}.${method}`, args]);
              return answers[`${model}.${method}`] ?? {};
            },
          },
        ),
    },
  ) as never;
  const data = (name: string) => calls.find(([called]) => called === name)?.[1].data;
  return { prisma, data, calls };
}

/** Keys no request may write. */
const EXTRA = {
  id: 'other-id',
  createdAt: '2000-01-01T00:00:00.000Z',
  updatedAt: '2000-01-01T00:00:00.000Z',
  banned: true,
  notAColumn: { create: {} },
  organization: { connect: { id: 'org-2' } },
  users: { connect: [{ id: 'u-2' }] },
  role: { connect: { id: 'r-2' } },
};

describe('pickFields', () => {
  const fields = ['name', 'date', 'note'] as const;

  it('returns the listed fields that are sent, and no other key', () => {
    const date = new Date();

    expect(pickFields({ name: 'a', date, note: undefined, other: 1 } as never, fields, ['date'])).toEqual({
      name: 'a',
      date,
    });
    expect(pickFields({ note: null } as never, fields)).toEqual({ note: null });
  });

  it.each([
    ['an object', { set: 1 }],
    ['a list', [1]],
    ['a date where none belongs', new Date()],
  ])('answers 400 for %s', (_label, value) => {
    expect(() => pickFields({ name: value } as never, fields, ['date'])).toThrow(BadRequestException);
  });

  it.each([null, undefined, 'x', []])('answers 400 for the body %j', (body) => {
    expect(() => pickFields(body as never, fields)).toThrow(BadRequestException);
  });

  it('requires a non-empty text, or a list of them', () => {
    expect(requireText('a', 'id')).toBe('a');
    expect(requireIds(['a', 'b', 'a'], 'ids')).toEqual(['a', 'b']);
    for (const value of [undefined, null, '', 1, {}, ['a']])
      expect(() => requireText(value, 'id')).toThrow(BadRequestException);
    for (const value of [undefined, 'a', {}, ['a', '']])
      expect(() => requireIds(value, 'ids')).toThrow(BadRequestException);
  });
});

describe("writes take only the record's own fields", () => {
  const user = { email: 'a@b.c', firstName: 'A', lastName: 'B', roleId: 'r-1', organizationId: 'org-1' };

  it('users.create', async () => {
    const { prisma, data } = fakePrisma();

    await new UsersService(prisma).create({ ...EXTRA, ...user, password: 'secret-1' });

    const { password, color, ...written } = data('user.create') as Record<string, unknown>;
    expect(written).toEqual({ ...user, emailVerified: undefined, onboardingStep: undefined });
    expect([password, color]).not.toContain(undefined);
    expect(password).not.toBe('secret-1');
  });

  it('users.update', async () => {
    const { prisma, data } = fakePrisma();
    const profile = { ...user, themePreference: 'dark', image: null };

    await new UsersService(prisma).update('u-1', { ...EXTRA, ...profile, password: 'secret-1' });

    const { password, ...written } = data('user.update') as Record<string, unknown>;
    expect(written).toEqual(profile);
    expect(password).not.toBe('secret-1');
  });

  it('users.update leaves the password alone when it is empty', async () => {
    const { prisma, data } = fakePrisma();

    await new UsersService(prisma).update('u-1', { id: 'u-1', firstName: 'A', password: '' });

    expect(data('user.update')).toEqual({ firstName: 'A' });
  });

  it('roles.create and update', async () => {
    const { prisma, data } = fakePrisma({ 'role.findUnique': { organizationId: 'org-1' } });
    const role = { name: 'Office', description: 'd' };
    const input = { ...EXTRA, permissions: { set: [] }, ...role, organizationId: 'org-1', permissionIds: ['p-1'] };
    const organization = { connect: { id: 'org-1' } };

    await new RolesService(prisma).create(input);
    await new RolesService(prisma).update('r-1', input);

    expect(data('role.create')).toEqual({ ...role, organization, permissions: { connect: [{ id: 'p-1' }] } });
    expect(data('role.update')).toEqual({ ...role, organization, permissions: { set: [{ id: 'p-1' }] } });
  });

  it.each([[[{ not: '' }]], [[''] as unknown], ['p-1' as unknown]])(
    'roles: answers 400 for the permission ids %j',
    async (permissionIds) => {
      const { prisma, data } = fakePrisma({ 'role.findUnique': { organizationId: 'org-1' } });

      await expect(new RolesService(prisma).update('r-1', { id: 'r-1', permissionIds } as never)).rejects.toThrow(
        BadRequestException,
      );
      expect(data('role.update')).toBeUndefined();
    },
  );

  it('permissions.create and update', async () => {
    const { prisma, data } = fakePrisma();
    const permission = { descriptiveId: 'VIEW_X', description: 'd' };

    await new PermissionsService(prisma).create({ ...EXTRA, ...permission } as never);
    await new PermissionsService(prisma).update('p-1', { ...EXTRA, ...permission } as never);

    expect(data('permission.create')).toEqual(permission);
    expect(data('permission.update')).toEqual(permission);
  });

  it('organizations.create and update', async () => {
    const { prisma, data } = fakePrisma();
    const organization = { name: 'O', description: 'd', active: false };

    await new OrganizationsService(prisma).create({ ...EXTRA, ...organization } as never);
    await new OrganizationsService(prisma).update('o-1', { ...EXTRA, ...organization } as never);

    expect(data('organization.create')).toEqual(organization);
    expect(data('organization.update')).toEqual(organization);
  });

  it('setting the active organization answers 400 and looks nothing up unless it names one', async () => {
    const isMember = vi.fn();
    const controller = new OrganizationsController({ isMember } as never);

    await expect(
      controller.setActiveOrganization({ user: { userId: 'u-1' }, headers: {} } as never, {
        organizationId: { not: '' } as never,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(isMember).not.toHaveBeenCalled();
  });
});
