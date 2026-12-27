import { ArgumentMetadata, BadRequestException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../better-auth', () => ({ auth: { api: {} }, verifyMagicLinkInternally: vi.fn() }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('../resend.service', () => ({ INVITED_ROLE_NAMES: [], sendEmail: vi.fn(), sendMagicLinkEmail: vi.fn() }));

import { AuthSessionController } from '../auth-session.controller';
import { BetterAuthGuard, IS_PUBLIC_KEY } from '../auth.guard';
import { AuthService } from '../auth.service';
import { UpdateLanguageInput } from './language.dto';

/** Home organization of the caller; `org-active` is the one they are working in. */
const ORGANIZATIONS: Record<string, { defaultLanguage: string }> = {
  'org-home': { defaultLanguage: 'es' },
  'org-active': { defaultLanguage: 'en' },
  'org-odd': { defaultLanguage: 'fr' },
};

function setup(stored: string | null = null) {
  const prisma = {
    user: {
      findUnique: vi.fn(async () => ({ id: 'u-1', language: stored, organizationId: 'org-home' })),
      update: vi.fn(async () => ({ id: 'u-1' })),
    },
    organization: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ORGANIZATIONS[where.id] ?? null),
    },
  };
  const service = new AuthService(prisma as never, {} as never);
  return { prisma, service, controller: new AuthSessionController(service) };
}

const request = (organizationId: string | null) => ({ user: { userId: 'u-1', organizationId } }) as never;

describe('GET v1/auth/me language fields (LOC-001-S01)', () => {
  it('uses the default of the active organization, not the home one', async () => {
    const { controller } = setup();
    expect(await controller.me(request('org-active'))).toMatchObject({
      language: null,
      organizationLanguage: 'en',
      effectiveLanguage: 'en',
    });
  });

  it("puts the user's choice first", async () => {
    const { controller } = setup('es');
    expect(await controller.me(request('org-active'))).toMatchObject({
      language: 'es',
      organizationLanguage: 'en',
      effectiveLanguage: 'es',
    });
  });

  it('answers Spanish and no organization language without an organization', async () => {
    const { controller, prisma } = setup();
    expect(await controller.me(request(null))).toMatchObject({
      language: null,
      organizationLanguage: null,
      effectiveLanguage: 'es',
    });
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });

  it('ignores unknown stored values', async () => {
    const { controller } = setup('de');
    expect(await controller.me(request('org-odd'))).toMatchObject({
      language: null,
      organizationLanguage: 'es',
      effectiveLanguage: 'es',
    });
  });
});

describe('PATCH v1/auth/me/language (LOC-001-S01)', () => {
  const pipe = new ValidationPipe({ transform: true });
  const metadata: ArgumentMetadata = { type: 'body', metatype: UpdateLanguageInput };

  it.each(['es', 'en', null])('@FR-LOC-001.1 accepts %s', async (language) => {
    await expect(pipe.transform({ language }, metadata)).resolves.toMatchObject({ language });
  });

  it.each([{ language: 'fr' }, { language: '' }, { language: ['en'] }, {}, undefined])(
    '@BR-LOC-001.1 refuses %j with 400',
    async (body) => {
      await expect(pipe.transform(body, metadata)).rejects.toThrow(BadRequestException);
    },
  );

  it('@BR-LOC-001.6 only writes the row of the caller, whatever the body says', async () => {
    const { controller, prisma } = setup();
    const input = await pipe.transform({ language: 'en', userId: 'u-other', id: 'u-other' }, metadata);

    expect(await controller.updateLanguage(request('org-home'), input)).toEqual({
      language: 'en',
      organizationLanguage: 'es',
      effectiveLanguage: 'en',
    });
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      data: { language: 'en' },
      select: { id: true },
    });
  });

  it('goes back to the organization default with null', async () => {
    const { controller, prisma } = setup('en');
    expect(await controller.updateLanguage(request('org-home'), { language: null })).toEqual({
      language: null,
      organizationLanguage: 'es',
      effectiveLanguage: 'es',
    });
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { language: null } }));
  });

  it('refuses a signed-out caller', async () => {
    const reflector = new Reflector();
    expect(Reflect.getMetadata(GUARDS_METADATA, AuthSessionController)).toContain(BetterAuthGuard);
    expect(reflector.get(IS_PUBLIC_KEY, AuthSessionController.prototype.updateLanguage)).toBeUndefined();

    const context = {
      getType: () => 'http',
      getHandler: () => AuthSessionController.prototype.updateLanguage,
      getClass: () => AuthSessionController,
      switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
    };
    await expect(new BetterAuthGuard(reflector, {} as never).canActivate(context as never)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
