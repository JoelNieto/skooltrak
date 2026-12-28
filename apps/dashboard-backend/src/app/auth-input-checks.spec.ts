import { auth, AuthModule } from '@/auth';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '../../../../libs/auth/src/lib/prisma.service';

// The real client loads the generated Prisma client; it is replaced below.
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));

/** Accounts by id. The join request belongs to `org-1`. */
const ACCOUNTS: Record<string, { role: string; permissions?: string[]; organizationId?: string }> = {
  member: { role: 'MEMBER' },
  TEACHER: { role: 'TEACHER', permissions: ['VIEW_SCHOOLS'] },
  STAFF: { role: 'STAFF', permissions: ['VIEW_SCHOOLS'] },
  STUDENT: { role: 'STUDENT' },
  PARENT: { role: 'PARENT' },
  ORG_ADMIN: { role: 'ORG_ADMIN' },
  manager: { role: 'OFFICE', permissions: ['MANAGE_SCHOOLS'] },
  outsider: { role: 'ORG_ADMIN', organizationId: 'org-2' },
};

/** Database calls made while serving a request, as `model.method`. */
let calls: string[] = [];
let verifications: { id: string; identifier: string; value: string; expiresAt: Date }[] = [];

function account(id: string) {
  const found = ACCOUNTS[id];
  return (
    found && {
      id,
      email: `${id}@example.com`,
      organizationId: found.organizationId ?? 'org-1',
      onboardingStep: null,
      banned: false,
      banExpires: null,
      role: { name: found.role, permissions: (found.permissions ?? []).map((descriptiveId) => ({ descriptiveId })) },
    }
  );
}

function record<T>(name: string, result: (args: any) => T) {
  return async (args: any) => {
    calls.push(name);
    return result(args);
  };
}

const prisma: any = {
  verification: {
    findFirst: record('verification.findFirst', ({ where }) =>
      // Like Prisma, a condition that is absent does not narrow the search.
      verifications.find(
        (row) =>
          (where.value === undefined || typeof where.value !== 'string' || row.value === where.value) &&
          (where.identifier === undefined || row.identifier === where.identifier),
      ),
    ),
    delete: record('verification.delete', () => ({})),
  },
  user: {
    findUnique: record('user.findUnique', ({ where }) =>
      account(where.id ?? String(where.email).replace('@example.com', '')),
    ),
    update: record('user.update', () => ({})),
  },
  account: { updateMany: record('account.updateMany', () => ({})) },
  authToken: { updateMany: record('authToken.updateMany', () => ({ count: 0 })) },
  joinRequest: {
    findMany: record('joinRequest.findMany', () => []),
    findUnique: record('joinRequest.findUnique', () => ({
      id: 'jr-1',
      userId: 'member',
      status: 'PENDING',
      school: { name: 'School', organizationId: 'org-1' },
    })),
    update: record('joinRequest.update', () => ({})),
  },
  notification: { create: record('notification.create', () => ({})) },
  onboardingAuditLog: { create: record('onboardingAuditLog.create', () => ({})) },
  organizationInvitation: { findUnique: record('organizationInvitation.findUnique', () => null) },
  $transaction: async (run: (tx: unknown) => unknown) => run(prisma),
};

/** A value that is not a non-empty text. */
const NOT_TEXT: [string, unknown][] = [
  ['missing', undefined],
  ['null', null],
  ['empty', ''],
  ['an object', { startsWith: '' }],
  ['an array', ['set-password-token']],
  ['a number', 1],
  ['a boolean', true],
];

/** Route, a body it accepts, and whether it needs a session. */
const ROUTES: [string, string, Record<string, unknown>, boolean][] = [
  ['POST', '/v1/auth/login', { email: 'a@example.com', password: 'password-1' }, false],
  ['POST', '/v1/auth/reset-password', { token: 'set-password-token', newPassword: 'password-1' }, false],
  ['POST', '/v1/auth/send-verification-link', { email: 'a@example.com' }, false],
  ['POST', '/v1/auth/validate-email-token', { token: 'signup-token', email: 'a@example.com' }, false],
  ['POST', '/v1/auth/check-pending-invitation', { email: 'a@example.com' }, false],
  ['POST', '/v1/auth/create-invitation-access-link', { email: 'a@example.com' }, false],
  ['POST', '/v1/auth/lookup-account-for-password-reset', { email: 'a@example.com' }, false],
  [
    'POST',
    '/v1/auth/sign-up',
    { token: 'signup-token', email: 'a@example.com', firstName: 'A', lastName: 'B', password: 'password-1' },
    false,
  ],
  ['POST', '/v1/auth/magic-link/request', { email: 'a@example.com' }, false],
  ['POST', '/v1/auth/magic-link/verify', { token: 'magic-token' }, false],
  ['POST', '/v1/auth/child-connect/issue', { studentId: 'st-1' }, true],
  ['POST', '/v1/auth/child-connect/redeem', { token: 'connect-token' }, true],
  ['POST', '/v1/auth/approve-join-request', { requestId: 'jr-1', approve: false }, true],
  ['PATCH', '/v1/auth/me/theme', { themePreference: 'dark' }, true],
  ['POST', '/v1/auth/resend-invitation', { email: 'a@example.com' }, true],
];

describe('auth routes: input checks', () => {
  let app: INestApplication;
  let baseUrl: string;
  const signInEmail = jest.fn(async () => new Response('{}'));

  const call = (method: string, path: string, body?: unknown, as?: string) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(as ? { authorization: `Bearer ${jwt.sign({ userId: as }, 'test-secret')}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** The calls other than the guard's own lookup of the signed-in account. */
  const queries = (signedIn: boolean) => calls.slice(signedIn ? 1 : 0);

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    (auth as any).api.signInEmail = signInEmail;
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    // As in `main.ts`.
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    calls = [];
    signInEmail.mockClear();
    const expiresAt = new Date(Date.now() + 60_000);
    verifications = [
      { id: 'v-signup', identifier: 'signup:a@example.com', value: 'signup-token', expiresAt },
      { id: 'v-reset', identifier: 'reset-password:reset-token', value: 'member', expiresAt },
      { id: 'v-set', identifier: 'member@example.com', value: 'set-password-token', expiresAt },
    ];
  });

  describe.each(ROUTES)('%s %s', (method, path, valid, signedIn) => {
    const as = signedIn ? 'ORG_ADMIN' : undefined;

    describe.each(Object.keys(valid))('field %s', (field) => {
      // `approve` is a boolean, so `true` is a valid value for it and text is not.
      const values: [string, unknown][] =
        field === 'approve' ? [['missing', undefined], ['a text', 'false'], ['a number', 0]] : NOT_TEXT;

      it.each(values)('answers 400 and runs no query when it is %s', async (_label, value) => {
        const response = await call(method, path, { ...valid, [field]: value }, as);

        expect(response.status).toBe(400);
        expect(queries(signedIn)).toEqual([]);
        expect(signInEmail).not.toHaveBeenCalled();
      });
    });

    it('runs no write and no token search for a body that is a list', async () => {
      const response = await call(method, path, [valid], as);

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(queries(signedIn)).not.toContain('verification.findFirst');
      expect(queries(signedIn)).not.toContain('user.update');
    });
  });

  describe('setting a password', () => {
    const reset = (token: string) => call('POST', '/v1/auth/reset-password', { token, newPassword: 'password-1' });

    it.each(['set-password-token', 'reset-token'])('works with %s', async (token) => {
      const response = await reset(token);

      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ accessToken: expect.any(String) });
      expect(calls).toContain('user.update');
    });

    it.each([
      ['an unknown token', 'unknown'],
      ['a sign-up token', 'signup-token'],
      ['the value of a reset-password row', 'member'],
    ])('answers 401 and changes nothing for %s', async (_label, token) => {
      const response = await reset(token);

      expect(response.status).toBe(401);
      expect((await response.json()).message).toBe('Token inválido o expirado');
      expect(calls).not.toContain('user.update');
      expect(calls).not.toContain('account.updateMany');
      expect(calls).not.toContain('verification.delete');
    });
  });

  it('confirms a valid sign-up token', async () => {
    const response = await call('POST', '/v1/auth/validate-email-token', {
      token: 'signup-token',
      email: 'a@example.com',
    });

    expect(response.status).toBe(201);
    expect(await response.text()).toBe('true');
  });

  describe.each([
    ['GET', '/v1/auth/pending-join-requests', undefined, 200],
    ['POST', '/v1/auth/approve-join-request', { requestId: 'jr-1', approve: false }, 201],
  ] as const)('%s %s', (method, path, body, success) => {
    it('answers 401 without a session', async () => {
      expect((await call(method, path, body)).status).toBe(401);
    });

    it.each(['member', 'TEACHER', 'STAFF', 'STUDENT', 'PARENT'])('answers 403 to %s', async (as) => {
      expect((await call(method, path, body, as)).status).toBe(403);
      expect(queries(true)).toEqual([]);
    });

    it.each(['ORG_ADMIN', 'manager'])('lets %s through', async (as) => {
      expect((await call(method, path, body, as)).status).toBe(success);
    });
  });

  it('refuses to answer a join request of another organization', async () => {
    const response = await call('POST', '/v1/auth/approve-join-request', { requestId: 'jr-1', approve: true }, 'outsider');

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(calls).not.toContain('joinRequest.update');
  });
});
