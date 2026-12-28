import { AuthModule } from '@/auth';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '../../../../libs/auth/src/lib/prisma.service';

// The real client loads the generated Prisma client; it is replaced below.
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));

const ROUTES: [string, string][] = [
  ['POST', '/v1/roles'],
  ['GET', '/v1/roles'],
  ['GET', '/v1/roles/r-1'],
  ['PATCH', '/v1/roles'],
  ['DELETE', '/v1/roles/r-1'],
  ['POST', '/v1/permissions'],
  ['GET', '/v1/permissions'],
  ['GET', '/v1/permissions/count'],
  ['GET', '/v1/permissions/p-1'],
  ['PATCH', '/v1/permissions'],
  ['DELETE', '/v1/permissions/p-1'],
];

/** One account per role; its id is the role name. It holds both management permissions. */
const prisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: 'org-1',
      banned: false,
      banExpires: null,
      role: {
        name: where.id,
        permissions: [{ descriptiveId: 'MANAGE_ROLES' }, { descriptiveId: 'MANAGE_PERMISSIONS' }],
      },
    }),
  },
  role: { findMany: async () => [] },
};

describe('roles and permissions routes: platform admins only', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = (method: string, path: string, role?: string) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: role ? { authorization: `Bearer ${jwt.sign({ userId: role }, 'test-secret')}` } : {},
    });

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  describe.each(ROUTES)('%s %s', (method, path) => {
    it('answers 401 without a session', async () => {
      expect((await call(method, path)).status).toBe(401);
    });

    it.each(['ORG_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT', 'PARENT'])('refuses %s with 403', async (role) => {
      expect((await call(method, path, role)).status).toBe(403);
    });
  });

  it('lets a platform admin through', async () => {
    expect((await call('GET', '/v1/roles', 'SYSADMIN')).status).toBe(200);
  });
});
