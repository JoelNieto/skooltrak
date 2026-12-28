import { AuthModule } from '@/auth';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '../../../../libs/auth/src/lib/prisma.service';

// The real client loads the generated Prisma client; it is replaced below.
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../../../libs/auth/src/lib/resend.service', () => ({
  INVITED_ROLE_NAMES: { STUDENT: 'student', TEACHER: 'teacher', STAFF: 'staff' },
  sendEmail: jest.fn(),
  sendMagicLinkEmail: jest.fn(),
  sendUserInvitation: jest.fn(),
}));

const prisma = {
  user: {
    findUnique: async ({ where }: { where: { email: string } }) =>
      ['pending', 'active'].includes(where.email.split('@')[0])
        ? {
            id: 'u-1',
            email: where.email,
            emailVerified: where.email.startsWith('active'),
            role: { name: 'STUDENT' },
            organization: { name: 'School' },
          }
        : null,
  },
  invitationStatus: { upsert: async () => ({}) },
  verification: { deleteMany: async () => ({}) },
};

const EMAILS = ['pending@example.com', 'active@example.com', 'nobody@example.com'];

describe('signed-out invitation routes: answers', () => {
  let app: INestApplication;
  let baseUrl: string;

  const post = async (route: string, email: string, ip = '1.1.1.1') => {
    const response = await fetch(`${baseUrl}/v1/auth/${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ email }),
    });
    return { status: response.status, body: await response.text() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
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

  it('answers only whether an invitation is pending', async () => {
    const answers = await Promise.all(EMAILS.map((email) => post('check-pending-invitation', email)));

    expect(answers.map((a) => a.body)).toEqual([
      '{"hasPendingInvitation":true}',
      '{"hasPendingInvitation":false}',
      '{"hasPendingInvitation":false}',
    ]);
  });

  it('gives the same answer, with no link, to every email', async () => {
    for (const email of EMAILS) {
      expect(await post('create-invitation-access-link', email)).toEqual({ status: 201, body: '{"sent":true}' });
    }
  });

  it('limits the requests of an email from an IP', async () => {
    for (let i = 0; i < 10; i++) await post('create-invitation-access-link', 'pending@example.com', '3.3.3.3');

    expect(await post('create-invitation-access-link', 'pending@example.com', '3.3.3.3')).toEqual({
      status: 201,
      body: '{"sent":false}',
    });
  });

  it('has no account lookup route', async () => {
    expect((await post('lookup-account-for-password-reset', 'active@example.com')).status).toBe(404);
  });
});
