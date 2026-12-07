import { BadRequestException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

// better-auth ships ESM that this Jest setup can't parse; the guards only re-export `Session`.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));

// Deep imports on purpose: the `@/auth` barrel pulls in better-auth's ESM build.
/* eslint-disable @nx/enforce-module-boundaries */
import { AuthenticatedRequest, AuthUserContext, RoleGuard } from '../../../../libs/auth/src/lib/auth.guard';
import { AvatarService } from '../../../../libs/auth/src/lib/users/avatar.service';
import { UsersController } from '../../../../libs/auth/src/lib/users/users.controller';
/* eslint-enable @nx/enforce-module-boundaries */

/**
 * User management is for SYSADMIN only. Any signed-in user may read avatars of their own
 * organization and change only their own photo and profile fields.
 */

const parent: AuthUserContext = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT' };
const teacher: AuthUserContext = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER' };
const sysadmin: AuthUserContext = { userId: 'u-sys', organizationId: null, role: 'SYSADMIN' };

const users = [
  { id: 'u-parent', organizationId: 'org-1', image: 'avatars/u-parent/1.png' },
  { id: 'u-teacher', organizationId: 'org-1', image: 'avatars/u-teacher/1.png' },
  { id: 'u-other', organizationId: 'org-2', image: 'avatars/u-other/1.png' },
];

function guardAllows(handlerName: keyof UsersController, user: AuthUserContext): boolean {
  const context = {
    getType: () => 'http',
    getHandler: () => UsersController.prototype[handlerName],
    getClass: () => UsersController,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
  try {
    return new RoleGuard(new Reflector()).canActivate(context);
  } catch (e) {
    if (e instanceof ForbiddenException) return false;
    throw e;
  }
}

describe('UsersController role requirements', () => {
  const managementRoutes: (keyof UsersController)[] = ['create', 'findAll', 'count', 'findOne', 'remove'];

  it.each(managementRoutes)('%s is denied to a PARENT', (route) => {
    expect(guardAllows(route, parent)).toBe(false);
  });

  it.each(managementRoutes)('%s is denied to a TEACHER', (route) => {
    expect(guardAllows(route, teacher)).toBe(false);
  });

  it.each(managementRoutes)('%s is allowed for SYSADMIN', (route) => {
    expect(guardAllows(route, sysadmin)).toBe(true);
  });

  it.each<keyof UsersController>(['update', 'createAvatarUploadUrl', 'getAvatarUrls', 'getAvatarUrl', 'updateAvatar'])(
    '%s is not limited to SYSADMIN (checked per user in the handler)',
    (route) => {
      expect(guardAllows(route, parent)).toBe(true);
    },
  );
});

describe('UsersController self-service rules', () => {
  const update = jest.fn(async (id: string, data: Record<string, unknown>) => ({
    id,
    firstName: 'A',
    lastName: 'B',
    password: 'hash',
    ...data,
  }));
  const usersService = { update, findOne: jest.fn() };
  const createAvatarUploadUrl = jest.fn(async () => ({ uploadUrl: 'u', storageKey: 'k' }));
  const findMany = jest.fn(async ({ where }: { where: { id: { in: string[] }; OR?: Record<string, string>[] } }) =>
    users.filter(
      (u) =>
        where.id.in.includes(u.id) &&
        (!where.OR || where.OR.some((c) => ('id' in c ? c['id'] === u.id : c['organizationId'] === u.organizationId))),
    ),
  );
  const findUnique = jest.fn(
    async ({ where }: { where: { id: string } }) => users.find((u) => u.id === where.id) ?? null,
  );
  const prisma = {
    user: { findMany, findUnique, update: jest.fn(async () => ({ id: 'x', image: 'y' })) },
    student: { findMany: jest.fn(async () => [] as unknown[]) },
    teacher: { findMany: jest.fn(async () => [] as unknown[]) },
  };

  const avatarService = new AvatarService(prisma as never, { get: () => undefined } as never);
  jest.spyOn(avatarService, 'createAvatarUploadUrl').mockImplementation(createAvatarUploadUrl);
  jest.spyOn(avatarService, 'getAvatarUrl').mockImplementation(async (key) => `signed:${key}`);
  const controller = new UsersController(usersService as never, avatarService);

  const req = (user: AuthUserContext) => ({ user }) as AuthenticatedRequest;

  beforeEach(() => update.mockClear());

  it('lets a user get an upload URL for themselves', () => {
    expect(() =>
      controller.createAvatarUploadUrl(req(parent), { userId: 'u-parent', mimeType: 'image/png' }),
    ).not.toThrow();
  });

  it('refuses an upload URL for another user', () => {
    expect(() => controller.createAvatarUploadUrl(req(parent), { userId: 'u-teacher', mimeType: 'image/png' })).toThrow(
      ForbiddenException,
    );
  });

  it('lets SYSADMIN get an upload URL for any user', () => {
    expect(() =>
      controller.createAvatarUploadUrl(req(sysadmin), { userId: 'u-other', mimeType: 'image/png' }),
    ).not.toThrow();
  });

  it('refuses setting another user photo', () => {
    expect(() => controller.updateAvatar(req(teacher), 'u-parent', { image: 'x' })).toThrow(ForbiddenException);
  });

  it('returns only avatars of the caller organization', async () => {
    const result = await controller.getAvatarUrls(req(parent), { userIds: ['u-parent', 'u-teacher', 'u-other'] });
    expect(Object.keys(result).sort()).toEqual(['u-parent', 'u-teacher']);
  });

  it('returns any avatar to SYSADMIN', async () => {
    const result = await controller.getAvatarUrls(req(sysadmin), { userIds: ['u-parent', 'u-other'] });
    expect(Object.keys(result).sort()).toEqual(['u-other', 'u-parent']);
  });

  it('reads an avatar of a user in the same organization', async () => {
    await expect(controller.getAvatarUrl(req(parent), 'u-teacher')).resolves.toBeDefined();
  });

  it('refuses reading an avatar from another organization', async () => {
    usersService.findOne.mockResolvedValue(users[2]);
    await expect(controller.getAvatarUrl(req(parent), 'u-other')).rejects.toThrow(ForbiddenException);
    await expect(controller.getAvatarDownloadUrl(req(parent), 'u-other')).rejects.toThrow(ForbiddenException);
  });

  it('lets a user update only their own profile fields', async () => {
    const result = await controller.update(req(parent), {
      id: 'u-parent',
      firstName: 'New',
      email: 'x@y.z',
      password: 'pw',
      roleId: 'r',
      organizationId: 'org-2',
    } as never);
    expect(update).toHaveBeenCalledWith('u-parent', { id: 'u-parent', firstName: 'New' });
    expect(result).not.toHaveProperty('password');
  });

  it('refuses updating another user', async () => {
    await expect(controller.update(req(parent), { id: 'u-teacher', firstName: 'X' } as never)).rejects.toThrow(
      ForbiddenException,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('lets SYSADMIN update any field and never returns the password hash', async () => {
    const result = await controller.update(req(sysadmin), { id: 'u-teacher', email: 'x@y.z' } as never);
    expect(update).toHaveBeenCalledWith('u-teacher', { id: 'u-teacher', email: 'x@y.z' });
    expect(result).not.toHaveProperty('password');
  });

  describe('stored image value', () => {
    it.each([null, '', 'https://example.com/me.png', 'avatars/u-parent/123.png', 'avatars/u-parent/1.png'])(
      'accepts %p on a self update',
      async (image) => {
        await expect(controller.update(req(parent), { id: 'u-parent', image } as never)).resolves.toBeDefined();
      },
    );

    it.each([
      'avatars/u-teacher/1.png',
      'documents/private/report.pdf',
      'avatars/u-parent/../u-other/1.png',
      'avatars/u-parent/a/b.png',
    ])('rejects %p on a self update', async (image) => {
      await expect(controller.update(req(parent), { id: 'u-parent', image } as never)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a key of another user on the avatar route', async () => {
      await expect(
        controller.updateAvatar(req(parent), 'u-parent', { image: 'avatars/u-other/1.png' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts a key under the target prefix for SYSADMIN, and rejects other prefixes', async () => {
      await expect(
        controller.updateAvatar(req(sysadmin), 'u-other', { image: 'avatars/u-other/9.png' }),
      ).resolves.toBeDefined();
      await expect(
        controller.updateAvatar(req(sysadmin), 'u-other', { image: 'avatars/u-parent/9.png' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not sign keys outside the avatar prefix', async () => {
      const real = new AvatarService(prisma as never, { get: () => undefined } as never);
      await expect(real.getAvatarUrl('documents/private/report.pdf')).resolves.toBeNull();
    });
  });
});
