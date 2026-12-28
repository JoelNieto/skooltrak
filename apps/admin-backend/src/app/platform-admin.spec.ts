// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../libs/auth/src/lib/prisma.service';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
import { AppModule } from './app.module';
import { PrismaService } from './prisma.service';

// The real clients load the generated Prisma client; both are replaced below.
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./prisma.service', () => ({ PrismaService: class {} }));

const MESSAGE = 'Solo para administradores de la plataforma';
const OTHER_ROLES = ['ORG_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT', 'PARENT'];

/** One account per role; its id is the role name. */
const findUser = async ({ where }: { where: { id: string } }) => ({
  id: where.id,
  organizationId: 'org-1',
  banned: false,
  banExpires: null,
  role: { name: where.id, permissions: [] },
});

/** Every model answers with an empty result, apart from the user lookup the guards make. */
const fakePrisma = new Proxy(
  {},
  {
    get: (_target, model) => {
      if (typeof model !== 'string' || model === 'then' || /^(on|before)[A-Z]/.test(model)) return undefined;
      return {
        findUnique: model === 'user' ? findUser : async () => null,
        findMany: async () => [],
        count: async () => 0,
      };
    },
  },
);

describe('admin API access: platform admins only', () => {
  let app: INestApplication;
  let baseUrl: string;

  const get = (path: string, role?: string) =>
    fetch(`${baseUrl}${path}`, {
      headers: role ? { authorization: `Bearer ${jwt.sign({ userId: role }, 'test-secret')}` } : {},
    });

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(fakePrisma)
      .overrideProvider(AuthPrismaService)
      .useValue(fakePrisma)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
  });

  afterAll(async () => {
    await app?.close();
  });

  // An admin-backend controller, two libs/auth controllers and the current-user route.
  describe.each(['/v1/periods', '/v1/roles', '/v1/permissions', '/v1/auth/me'])('GET %s', (path) => {
    it('answers 401 without a session', async () => {
      expect((await get(path)).status).toBe(401);
    });

    it.each(OTHER_ROLES)('refuses %s with 403', async (role) => {
      const response = await get(path, role);

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ message: MESSAGE });
    });

    it('lets a platform admin through', async () => {
      expect((await get(path, 'SYSADMIN')).status).toBe(200);
    });
  });

  it('serves an @AllowAnonymous() route without a user', async () => {
    expect((await get('')).status).toBe(200);
  });

  it.each([undefined, 'ORG_ADMIN'])('answers in Spanish even when English is asked for (%s)', async (role) => {
    const response = await fetch(`${baseUrl}/v1/periods`, {
      headers: { 'accept-language': 'en', ...(role ? { authorization: `Bearer ${jwt.sign({ userId: role }, 'test-secret')}` } : {}) },
    });

    expect(await response.json()).toMatchObject({ message: role ? MESSAGE : 'No autenticado' });
  });
});
