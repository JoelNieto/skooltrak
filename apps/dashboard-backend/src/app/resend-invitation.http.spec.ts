import { ApiExceptionFilter, AuthModule } from '@/auth';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '../../../../libs/auth/src/lib/prisma.service';

jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));

/** Signed-in callers by id. */
const CALLERS: Record<string, { role: string; permissions?: string[]; organizationId?: string | null }> = {
  admin: { role: 'ORG_ADMIN' },
  students: { role: 'OFFICE', permissions: ['MANAGE_STUDENTS'] },
  teachers: { role: 'OFFICE', permissions: ['MANAGE_TEACHERS'] },
  member: { role: 'STUDENT' },
  unassigned: { role: 'ORG_ADMIN', organizationId: null },
};

/** Invited accounts by email. */
const INVITED: Record<string, { role: string; organizationId?: string | null; emailVerified?: boolean }> = {
  'student@x.test': { role: 'STUDENT' },
  'teacher@x.test': { role: 'TEACHER' },
  'staff@x.test': { role: 'STAFF' },
  'parent@x.test': { role: 'PARENT' },
  'completed@x.test': { role: 'STUDENT', emailVerified: true },
  'elsewhere@x.test': { role: 'STUDENT', organizationId: 'org-2' },
  'completed-elsewhere@x.test': { role: 'STUDENT', organizationId: 'org-2', emailVerified: true },
  'unassigned@x.test': { role: 'STUDENT', organizationId: null },
};

function find(where: { id?: string; email?: string }) {
  const found = where.id ? CALLERS[where.id] : INVITED[where.email as string];
  if (!found) return null;
  const {
    role,
    permissions = [],
    organizationId,
    emailVerified = false,
  } = found as (typeof CALLERS)[string] & {
    emailVerified?: boolean;
  };
  return {
    id: where.id ?? `id-${where.email}`,
    email: where.email ?? `${where.id}@x.test`,
    firstName: 'Ana',
    lastName: 'Ruiz',
    emailVerified,
    language: null,
    banned: false,
    banExpires: null,
    organizationId: organizationId === undefined ? 'org-1' : organizationId,
    organization: { name: 'Colegio', defaultLanguage: 'es' },
    role: { name: role, permissions: permissions.map((descriptiveId) => ({ descriptiveId })) },
    teacher: null,
    student: null,
  };
}

const writes: string[] = [];
const write = (name: string) => async () => {
  writes.push(name);
  return {};
};
const prisma = {
  user: { findUnique: async ({ where }: { where: { id?: string; email?: string } }) => find(where) },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
  verification: { create: write('verification.create'), deleteMany: write('verification.deleteMany') },
  invitationStatus: { upsert: write('invitationStatus.upsert') },
  onboardingAuditLog: { create: write('onboardingAuditLog.create') },
};

describe('POST /v1/auth/resend-invitation', () => {
  let app: INestApplication;
  let baseUrl: string;
  let directory: string;
  let mailFile: string;
  const env = { ...process.env };

  const sentTo = (): string[] =>
    existsSync(mailFile)
      ? readFileSync(mailFile, 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line).to)
      : [];

  async function resend(as: string | null, email: string, language: string) {
    const response = await fetch(`${baseUrl}/v1/auth/resend-invitation`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept-language': language,
        ...(as ? { authorization: `Bearer ${jwt.sign({ userId: as }, 'test-secret')}` } : {}),
      },
      body: JSON.stringify({ email }),
    });
    return { status: response.status, body: await response.json() };
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'mail-'));
    mailFile = join(directory, 'mail.jsonl');
    process.env['JWT_SECRET'] = 'test-secret';
    process.env['EMAIL_SENDER'] = 'file';
    process.env['EMAIL_FILE_PATH'] = mailFile;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
    rmSync(directory, { recursive: true, force: true });
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    writes.length = 0;
    rmSync(mailFile, { force: true });
  });

  it('answers 401 without a session', async () => {
    expect((await resend(null, 'student@x.test', 'es')).status).toBe(401);
    expect(writes).toEqual([]);
    expect(sentTo()).toEqual([]);
  });

  describe.each([
    ['es', 'Usuario no encontrado'],
    ['en', 'User not found'],
  ])('in %s', (language, message) => {
    const notFound = { status: 404, body: { message, error: 'Not Found', statusCode: 404 } };

    it.each([
      ['admin', 'nobody@x.test'],
      ['admin', 'elsewhere@x.test'],
      ['admin', 'completed-elsewhere@x.test'],
      ['admin', 'unassigned@x.test'],
      ['unassigned', 'unassigned@x.test'],
      ['students', 'teacher@x.test'],
      ['students', 'staff@x.test'],
      ['students', 'parent@x.test'],
      ['teachers', 'student@x.test'],
      ['teachers', 'staff@x.test'],
      ['teachers', 'completed@x.test'],
      ['member', 'student@x.test'],
    ])('does not find the user for %s asking for %s', async (as, email) => {
      expect(await resend(as, email, language)).toEqual(notFound);
      expect(writes).toEqual([]);
      expect(sentTo()).toEqual([]);
    });

    it.each([
      ['admin', 'student@x.test'],
      ['admin', 'teacher@x.test'],
      ['admin', 'staff@x.test'],
      ['students', 'student@x.test'],
      ['teachers', 'teacher@x.test'],
    ])('lets %s resend to %s', async (as, email) => {
      const response = await fetch(`${baseUrl}/v1/auth/resend-invitation`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'accept-language': language,
          authorization: `Bearer ${jwt.sign({ userId: as }, 'test-secret')}`,
        },
        body: JSON.stringify({ email }),
      });

      expect(response.status).toBe(201);
      expect(await response.text()).toBe('true');
      expect(sentTo()).toEqual([email]);
      expect(writes).toContain('onboardingAuditLog.create');
    });

    it.each([
      ['completed@x.test', 409],
      ['parent@x.test', 403],
    ])('says why %s cannot be resent to an administrator', async (email, status) => {
      expect((await resend('admin', email, language)).status).toBe(status);
      expect(writes).toEqual([]);
      expect(sentTo()).toEqual([]);
    });
  });
});
