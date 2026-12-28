import { AllowAnonymous, ApiExceptionFilter, AuthModule, RequirePermissions } from '@/auth';
import { apiError, createValidationPipe } from '@/auth/errors';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  GoneException,
  HttpException,
  INestApplication,
  Logger,
  Param,
  Post,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IsNotEmpty } from 'class-validator';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '../../../../libs/auth/src/lib/prisma.service';

// The real client loads the generated Prisma client; it is replaced below.
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));

class Form {
  @IsNotEmpty()
  name!: string;
}

const THROWN: Record<string, () => Error> = {
  keyed: () => new ConflictException(apiError('auth.invalidRole')),
  extra: () => new ConflictException({ ...apiError('auth.invalidRole'), code: 'X' }),
  gone: () => new GoneException({ statusCode: 410, state: 'EXPIRED', ...apiError('onboarding.invitationExpired') }),
  limit: () => new HttpException(apiError('auth.tooManyAttempts'), 429),
  plain: () => new BadRequestException('Texto propio'),
  object: () => new ConflictException({ message: 'Con datos', cells: [1] }),
  list: () => new BadRequestException(['uno', 'dos']),
  unknown: () => new Error('detail that stays in the log'),
  middleware: () => Object.assign(new Error('request entity too large'), { statusCode: 413 }),
};

@Controller('probe')
class ProbeController {
  @Get('private')
  @RequirePermissions('MANAGE_SCHOOLS')
  private() {
    return true;
  }

  @Get(':name')
  @AllowAnonymous()
  fail(@Param('name') name: string) {
    throw THROWN[name]();
  }

  @Get('signed-in/:name')
  signedIn(@Param('name') name: string) {
    throw THROWN[name]();
  }

  @Post('form')
  @AllowAnonymous()
  form(@Body() body: Form) {
    return body;
  }
}

/** One account per case; its id says its language and its organization's default. */
const USERS: Record<string, { language: string | null; organizationId: string | null }> = {
  english: { language: 'en', organizationId: 'org-es' },
  spanish: { language: 'es', organizationId: 'org-en' },
  'no-choice': { language: null, organizationId: 'org-en' },
  'no-organization': { language: null, organizationId: null },
  'broken-lookup': { language: null, organizationId: 'org-broken' },
};

const lookups: string[] = [];
const prisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) =>
      USERS[where.id] && {
        id: where.id,
        ...USERS[where.id],
        banned: false,
        banExpires: null,
        role: { name: 'PARENT', permissions: [] },
      },
  },
  organization: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      lookups.push(where.id);
      if (where.id === 'org-broken') throw new Error('database unavailable');
      return { defaultLanguage: where.id === 'org-en' ? 'en' : 'es' };
    },
  },
  verification: { findFirst: async () => null },
};

describe('API errors in the caller’s language', () => {
  let app: INestApplication;
  let baseUrl: string;

  async function call(path: string, options: { as?: string; language?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (options.as) headers['authorization'] = `Bearer ${jwt.sign({ userId: options.as }, 'test-secret')}`;
    if (options.language) headers['accept-language'] = options.language;
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.body ? 'POST' : 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
      controllers: [ProbeController],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    // `fetch` adds `Accept-Language: *` on its own, which counts as missing.
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  const conflict = (message: string) => ({ message, error: 'Conflict', statusCode: 409 });

  describe('signed out', () => {
    it('answers in Spanish without a supported header', async () => {
      expect(await call('/probe/keyed')).toEqual({ status: 409, body: conflict('Rol no válido') });
      expect((await call('/probe/keyed', { language: 'en-US,en;q=0.9' })).body).toEqual(conflict('Rol no válido'));
    });

    it('answers in the language of the header', async () => {
      expect(await call('/probe/keyed', { language: 'en' })).toEqual({ status: 409, body: conflict('Invalid role') });
    });

    it('answers an account error with its status and text', async () => {
      const body = { token: 't', email: 'a@x.com' };

      expect(await call('/v1/auth/validate-email-token', { body })).toEqual({
        status: 400,
        body: { message: 'Enlace de verificación inválido', error: 'Bad Request', statusCode: 400 },
      });
      expect((await call('/v1/auth/validate-email-token', { body, language: 'en' })).body).toMatchObject({
        message: 'Invalid verification link',
      });
    });

    it('translates validation messages', async () => {
      expect(await call('/probe/form', { body: { name: '' } })).toEqual({
        status: 400,
        body: { message: ['name es obligatorio'], error: 'Bad Request', statusCode: 400 },
      });
      expect((await call('/probe/form', { body: { name: '' }, language: 'en' })).body.message).toEqual(['name should not be empty']);
    });
  });

  describe('body shapes', () => {
    it('keeps extra fields', async () => {
      expect((await call('/probe/extra', { language: 'en' })).body).toEqual({ ...conflict('Invalid role'), code: 'X' });
      expect((await call('/probe/gone', { language: 'en' })).body).toEqual({
        statusCode: 410,
        state: 'EXPIRED',
        message: 'This invitation has expired',
      });
    });

    it('adds no `error` to a bare HttpException', async () => {
      expect((await call('/probe/limit', { language: 'en' })).body).toEqual({
        statusCode: 429,
        message: 'Too many attempts. Try again later.',
      });
    });

    it.each([
      ['plain', { message: 'Texto propio', error: 'Bad Request', statusCode: 400 }],
      ['object', { message: 'Con datos', cells: [1] }],
      ['list', { message: ['uno', 'dos'], error: 'Bad Request', statusCode: 400 }],
    ])('passes an error without a key through (%s)', async (name, body) => {
      expect((await call(`/probe/${name}`, { language: 'en' })).body).toEqual(body);
    });

    it('keeps an unexpected error a logged 500 with a generic text', async () => {
      expect(await call('/probe/unknown')).toEqual({ status: 500, body: { statusCode: 500, message: 'Error interno del servidor' } });
      expect((await call('/probe/unknown', { language: 'en' })).body.message).toBe('Internal server error');
      expect(Logger.prototype.error).toHaveBeenCalledWith(expect.objectContaining({ message: 'detail that stays in the log' }));
    });

    it('keeps the status and text of an error from HTTP middleware', async () => {
      expect(await call('/probe/middleware')).toEqual({ status: 413, body: { statusCode: 413, message: 'request entity too large' } });
    });
  });

  describe('signed in', () => {
    const message = async (options: { as: string; language?: string }) =>
      (await call('/probe/signed-in/keyed', options)).body.message;

    it("follows the header over the user's own choice", async () => {
      expect(await message({ as: 'english', language: 'es' })).toBe('Rol no válido');
      expect(await message({ as: 'spanish', language: 'en' })).toBe('Invalid role');
    });

    it('follows the own choice, then the organization default, then Spanish', async () => {
      lookups.length = 0;
      expect(await message({ as: 'english' })).toBe('Invalid role');
      expect(await message({ as: 'spanish' })).toBe('Rol no válido');
      expect(lookups).toEqual([]);
      expect(await message({ as: 'no-choice' })).toBe('Invalid role');
      expect(await message({ as: 'no-organization' })).toBe('Rol no válido');
    });

    it('answers in Spanish, with the same status, when the organization cannot be read', async () => {
      expect(await call('/probe/signed-in/keyed', { as: 'broken-lookup' })).toEqual({ status: 409, body: conflict('Rol no válido') });
    });

    it('translates the guards’ 403', async () => {
      expect(await call('/probe/private', { as: 'english' })).toEqual({
        status: 403,
        body: { message: 'You do not have the required permissions to perform this action', error: 'Forbidden', statusCode: 403 },
      });
      expect((await call('/probe/private', { as: 'spanish' })).body.message).toBe(
        'No tienes los permisos necesarios para realizar esta acción',
      );
    });
  });

  it('translates the guard’s 401', async () => {
    expect(await call('/probe/private')).toEqual({
      status: 401,
      body: { message: 'No autenticado', error: 'Unauthorized', statusCode: 401 },
    });
    expect((await call('/probe/private', { language: 'en' })).body.message).toBe('Not authenticated');
  });
});
