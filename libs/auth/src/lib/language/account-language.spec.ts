import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../better-auth', () => ({ auth: { api: { signInEmail: vi.fn(async () => new Response()) } } }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('bcrypt', () => ({ hash: vi.fn(async () => 'hashed') }));

import { AuthService } from '../auth.service';
import { AcceptOrgInvitationInput } from '../dto/accept-org-invitation.input';
import { ResetPasswordInput } from '../dto/auth-session.input';
import { SignUpInput } from '../dto/sign-up.input';
import { memberInvitationLink } from '../email/invitation-links';
import { createValidationPipe } from '../errors/validation';
import { OrgOnboardingService } from '../org-onboarding/org-onboarding.service';
import { sendUserInvitation } from '../resend.service';

const SIGN_UP = { token: 't', email: 'ana@example.com', firstName: 'Ana', lastName: 'Torres', password: 'password-1' };
const ACCEPT = { firstName: 'Ana', lastName: 'Torres', password: 'password-1', acceptTerms: true };
const RESET = { token: 't', newPassword: 'password-1' };
const FUTURE = new Date(Date.now() + 60_000);

describe('the `language` of the account bodies (BR-LOC-001.1)', () => {
  const pipe = createValidationPipe();
  const routes: [ArgumentMetadata['metatype'], object][] = [
    [SignUpInput, SIGN_UP],
    [AcceptOrgInvitationInput, ACCEPT],
    [ResetPasswordInput, RESET],
  ];

  it.each(routes)('%o takes es, en or nothing', async (metatype, body) => {
    for (const extra of [{}, { language: 'es' }, { language: 'en' }]) {
      await expect(pipe.transform({ ...body, ...extra }, { type: 'body', metatype })).resolves.toMatchObject(extra);
    }
  });

  it.each(routes)('%o refuses anything else with 400', async (metatype, body) => {
    for (const language of ['fr', '', null, ['en']]) {
      const refused = pipe.transform({ ...body, language }, { type: 'body', metatype });
      await expect(refused).rejects.toThrow(BadRequestException);
    }
  });
});

function authService(user: Record<string, unknown> | null) {
  const prisma: any = {
    verification: {
      findFirst: vi.fn(async () => ({ id: 'v-1', identifier: 'ana@example.com', value: 't', expiresAt: FUTURE })),
      delete: vi.fn(),
    },
    user: {
      findUnique: vi.fn(async () => user),
      create: vi.fn(async ({ data }) => ({ id: 'u-1', ...data, role: null })),
      update: vi.fn(),
    },
    account: { create: vi.fn(), updateMany: vi.fn() },
  };
  prisma.$transaction = vi.fn(async (run) => run(prisma));
  const service = new AuthService(prisma, {} as never);
  vi.spyOn(service, 'generateJwt').mockReturnValue('jwt');
  return { prisma, service };
}

describe('saving the language of the switch (BR-LOC-001.2)', () => {
  it.each([
    [{ language: 'en' as const }, 'en'],
    [{}, undefined],
  ])('sign-up with %j', async (extra, saved) => {
    const { prisma, service } = authService(null);
    await service.signUp({ ...SIGN_UP, ...extra });
    expect(prisma.user.create.mock.calls[0][0].data.language).toBe(saved);
  });

  const account = { id: 'u-1', email: 'ana@example.com', role: null, emailVerified: false, language: null };

  async function reset(user: object, language?: 'es' | 'en') {
    const { prisma, service } = authService({ ...account, ...user });
    await service.resetPasswordWithToken('t', 'password-1', vi.fn(), language);
    return prisma.user.update.mock.calls[0][0].data;
  }

  it('saves it when the first password activates the account', async () => {
    expect(await reset({}, 'en')).toMatchObject({ language: 'en', emailVerified: true });
  });

  it.each([
    ['of an active account', { emailVerified: true }, 'en'],
    ['of an account that has a choice', { language: 'es' }, 'en'],
    ['without the switch', {}, undefined],
  ] as const)('leaves the language alone on a reset %s', async (_label, user, language) => {
    expect(await reset(user, language)).not.toHaveProperty('language');
  });

  it.each([
    [{ language: 'en' as const }, 'en'],
    [{}, undefined],
  ])('accepting an administrator invitation with %j', async (extra, saved) => {
    const invitation = {
      id: 'i-1',
      organizationId: 'org-1',
      email: 'ana@example.com',
      status: 'SENT',
      expiresAt: FUTURE,
    };
    const prisma: any = {
      organizationInvitation: {
        findUnique: vi.fn(async () => ({ ...invitation, organization: { name: 'Org', defaultLanguage: 'en' } })),
        updateMany: vi.fn(async () => ({ count: 1 })),
        update: vi.fn(),
      },
      user: { findUnique: vi.fn(async () => null), create: vi.fn(async ({ data }) => ({ id: 'u-1', ...data })) },
      role: { findFirst: vi.fn(async () => ({ id: 'r-1' })) },
      account: { create: vi.fn() },
      member: { create: vi.fn() },
      onboardingAuditLog: { create: vi.fn() },
    };
    prisma.$transaction = vi.fn(async (run) => run(prisma));
    const service = new OrgOnboardingService(prisma, { generateJwt: () => 'jwt' } as never);

    await service.accept('token', { ...ACCEPT, ...extra });

    expect(prisma.user.create.mock.calls[0][0].data.language).toBe(saved);
    expect(await service.preview('token')).toMatchObject({ state: 'VALID', organizationLanguage: 'en' });
  });

  it.each(['EXPIRED', 'ACCEPTED', 'REVOKED', 'SUPERSEDED'])(
    "gives the organization's language for a %s link too",
    async (state) => {
      const expired = state === 'EXPIRED';
      const prisma: any = {
        organizationInvitation: {
          findUnique: vi.fn(async () => ({
            status: expired ? 'SENT' : state,
            expiresAt: expired ? new Date(0) : FUTURE,
            organization: { name: 'Org', defaultLanguage: 'en' },
          })),
        },
      };
      const preview = await new OrgOnboardingService(prisma, {} as never).preview('token');
      expect(preview).toEqual({ state, organizationName: 'Org', organizationLanguage: 'en' });
    },
  );
});

describe("invitation links carry the email's language (LOC-001-S05, -S07)", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
  });

  async function invitationLink(organization: { defaultLanguage: string } | null, language: string | null = null) {
    process.env['DASHBOARD_URL'] = 'https://app.test';
    const directory = await mkdtemp(join(tmpdir(), 'mail-'));
    process.env['EMAIL_SENDER'] = 'file';
    process.env['EMAIL_FILE_PATH'] = join(directory, 'mail.jsonl');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const prisma = {
      verification: { create: vi.fn() },
      user: { findUnique: vi.fn(async () => ({ language, organization })) },
    };
    await sendUserInvitation({
      prisma: prisma as never,
      email: 'ana@example.com',
      name: 'Ana',
      role: 'teacher',
      organizationName: '',
    });
    const { text } = JSON.parse(await readFile(process.env['EMAIL_FILE_PATH'], 'utf8'));
    await rm(directory, { recursive: true });
    return new URL(text.match(/https:\/\/app\.test\/reset-password\S+/)[0]);
  }

  it.each(['es', 'en'])('adds lang=%s to the set-password link', async (language) => {
    const link = await invitationLink({ defaultLanguage: language });
    expect(link.searchParams.get('lang')).toBe(language);
    expect(link.searchParams.get('email')).toBe('ana@example.com');
  });

  it("adds the recipient's own choice over the organization default", async () => {
    expect((await invitationLink({ defaultLanguage: 'es' }, 'en')).searchParams.get('lang')).toBe('en');
  });

  it('adds lang=es, the language of the email, for an unknown organization', async () => {
    expect((await invitationLink(null)).searchParams.get('lang')).toBe('es');
  });

  it.each(['es', 'en'] as const)('links an organization member invitation (%s)', (language) => {
    process.env['DASHBOARD_URL'] = 'https://app.test';
    expect(memberInvitationLink('inv-1', language)).toBe(`https://app.test/accept-invitation/inv-1?lang=${language}`);
  });
});
