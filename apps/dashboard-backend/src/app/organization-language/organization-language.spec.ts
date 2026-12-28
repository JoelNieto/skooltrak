// Same `@/auth` shim as the other access specs: serve the guards, decorators and Perm from source.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/language/language'),
}));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { AuthUserContext, Perm, PERMISSIONS_KEY, PermissionsGuard } from '@/auth';
import {
  ArgumentMetadata,
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { UpdateOrganizationLanguageInput } from './dto/organization-language.dto';
import { OrganizationLanguageController } from './organization-language.controller';
import { OrganizationLanguageService } from './organization-language.service';

type Account = { organizationId: string | null; memberships?: Record<string, string> };

function setup(account: Account = { organizationId: 'org-1' }) {
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ select }) => ({
        organizationId: account.organizationId,
        members: select.members.where.role.in.includes(account.memberships?.[select.members.where.organizationId])
          ? [{ id: 'm-1' }]
          : [],
      })),
      count: jest.fn(async () => 7),
    },
    organization: {
      findUniqueOrThrow: jest.fn(async () => ({ defaultLanguage: 'es' })),
      update: jest.fn(async ({ data }) => ({ defaultLanguage: data.defaultLanguage })),
    },
  };
  const service = new OrganizationLanguageService(prisma as never);
  return { prisma, service, controller: new OrganizationLanguageController(service) };
}

const caller = (organizationId: string | null, role = 'ORG_ADMIN'): AuthUserContext => ({
  userId: 'u-1',
  organizationId,
  role,
  permissions: [],
});

describe('organization default language (LOC-001-S02)', () => {
  it('@FR-LOC-001.3 answers the default and how many follow it', async () => {
    const { controller } = setup();
    await expect(controller.find({ user: caller('org-1') } as never)).resolves.toEqual({
      defaultLanguage: 'es',
      followers: 7,
    });
  });

  it('@BR-LOC-001.6 changes only the active organization, and only its default language', async () => {
    const { controller, prisma } = setup();
    const body = { defaultLanguage: 'en', organizationId: 'org-2', name: 'x' };

    await expect(controller.update({ user: caller('org-1') } as never, body as never)).resolves.toEqual({
      defaultLanguage: 'en',
      followers: 7,
    });
    expect(prisma.organization.update).toHaveBeenCalledTimes(1);
    expect(prisma.organization.update).toHaveBeenCalledWith({
      where: { id: 'org-1' },
      data: { defaultLanguage: 'en' },
      select: { defaultLanguage: true },
    });
  });

  it('@FR-LOC-001.3 counts each person without a language once, whether home or member, leaving out banned ones', async () => {
    const { service, prisma } = setup();
    jest.useFakeTimers({ now: new Date('2026-12-28T00:00:00Z') });
    await service.find(caller('org-1'));
    jest.useRealTimers();

    expect(prisma.user.count).toHaveBeenCalledWith({
      where: {
        language: null,
        AND: [
          { OR: [{ organizationId: 'org-1' }, { members: { some: { organizationId: 'org-1' } } }] },
          { OR: [{ banned: false }, { banExpires: { lte: new Date('2026-12-28T00:00:00Z') } }] },
        ],
      },
    });
  });

  describe.each([
    ['GET', (service: OrganizationLanguageService, user?: AuthUserContext) => service.find(user)],
    ['PATCH', (service: OrganizationLanguageService, user?: AuthUserContext) => service.update(user, 'en')],
  ])('@BR-LOC-001.6 %s', (_method, call) => {
    it.each<[string, AuthUserContext | undefined, Account]>([
      ['no signed-in user', undefined, { organizationId: 'org-1' }],
      ['no active organization', caller(null), { organizationId: 'org-1' }],
      ['an admin of another organization with no membership', caller('org-2'), { organizationId: 'org-1' }],
      [
        'an admin of another organization who is a plain member of this one',
        caller('org-2'),
        { organizationId: 'org-1', memberships: { 'org-2': 'member' } },
      ],
      [
        'an owner of a third organization',
        caller('org-2'),
        { organizationId: 'org-1', memberships: { 'org-3': 'owner' } },
      ],
    ])('refuses %s with 403 and writes nothing', async (_case, user, account) => {
      const { service, prisma } = setup(account);
      await expect(call(service, user)).rejects.toThrow(ForbiddenException);
      expect(prisma.organization.update).not.toHaveBeenCalled();
      expect(prisma.organization.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(prisma.user.count).not.toHaveBeenCalled();
    });

    it.each<[string, AuthUserContext, Account]>([
      ['the owner', caller('org-2'), { organizationId: 'org-1', memberships: { 'org-2': 'owner' } }],
      ['an admin member', caller('org-2'), { organizationId: 'org-1', memberships: { 'org-2': 'admin' } }],
      ['a platform admin', caller('org-2', 'SYSADMIN'), { organizationId: null }],
    ])('allows %s of the active organization', async (_case, user, account) => {
      const { service } = setup(account);
      await expect(call(service, user)).resolves.toMatchObject({ followers: 7 });
    });
  });

  it('@BR-LOC-001.6 needs MANAGE_SCHOOLS, so a teacher is refused', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, OrganizationLanguageController)).toEqual([Perm.MANAGE_SCHOOLS]);
    expect(Reflect.getMetadata(GUARDS_METADATA, OrganizationLanguageController)).toContain(PermissionsGuard);

    for (const handler of [
      OrganizationLanguageController.prototype.find,
      OrganizationLanguageController.prototype.update,
    ]) {
      const context = {
        getType: () => 'http',
        getHandler: () => handler,
        getClass: () => OrganizationLanguageController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { ...caller('org-1', 'TEACHER'), permissions: [Perm.VIEW_SCHOOLS] } }),
        }),
      } as unknown as ExecutionContext;
      expect(() => new PermissionsGuard(new Reflector()).canActivate(context)).toThrow(ForbiddenException);
    }
  });

  describe('@BR-LOC-001.1 request body', () => {
    const pipe = new ValidationPipe({ transform: true });
    const metadata: ArgumentMetadata = { type: 'body', metatype: UpdateOrganizationLanguageInput };

    it.each(['es', 'en'])('accepts %s', async (defaultLanguage) => {
      await expect(pipe.transform({ defaultLanguage }, metadata)).resolves.toMatchObject({ defaultLanguage });
    });

    it.each([{ defaultLanguage: 'fr' }, { defaultLanguage: null }, { defaultLanguage: ['en'] }, {}, undefined])(
      'refuses %j with 400',
      async (body) => {
        await expect(pipe.transform(body, metadata)).rejects.toThrow(BadRequestException);
      },
    );
  });
});
