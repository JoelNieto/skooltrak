import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared', () => ({
  appBaseUrl: () => 'https://app.test',
  buildAppLink: (path: string, opts?: { query?: Record<string, string> }) =>
    `https://app.test${path}${opts?.query ? `?${new URLSearchParams(opts.query)}` : ''}`,
}));
vi.mock('../better-auth', () => ({ auth: { api: {} } }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { AuthSessionController } from '../auth-session.controller';
import { AuthService } from '../auth.service';
import { AuthTokenService } from '../auth-token.service';
import { OrgOnboardingService } from '../org-onboarding/org-onboarding.service';
import { sendGradePublishedEmail, sendUserInvitation } from '../resend.service';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/** Every email goes to a file, so these read what would really be sent. */
let directory: string;
const env = { ...process.env };
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'mail-'));
  process.env['EMAIL_SENDER'] = 'file';
  process.env['EMAIL_FILE_PATH'] = join(directory, 'mail.jsonl');
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  process.env = { ...env };
  rmSync(directory, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const sent = (): { to: string; subject: string; html: string; text: string }[] => {
  try {
    return readFileSync(join(directory, 'mail.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
};

const user = (extra: object = {}) => ({
  id: 'u-1',
  email: 'ana@example.com',
  firstName: 'Ana',
  lastName: 'Torres',
  banned: false,
  emailVerified: false,
  language: null,
  organizationId: 'org-1',
  role: { name: 'TEACHER' },
  organization: { name: 'Colegio', defaultLanguage: 'es' },
  teacher: null,
  student: null,
  ...extra,
});

function setup(account: ReturnType<typeof user> | null, organizationDefault = 'es') {
  const prisma: any = {
    user: { findUnique: vi.fn(async () => account) },
    organization: { findUnique: vi.fn(async () => ({ defaultLanguage: organizationDefault })) },
    verification: { create: vi.fn(), deleteMany: vi.fn() },
    invitationStatus: { upsert: vi.fn() },
    onboardingAuditLog: { create: vi.fn() },
    authToken: { create: vi.fn(async () => ({ id: 't-1' })), updateMany: vi.fn(async () => ({ count: 0 })) },
  };
  const tokens = new AuthTokenService(prisma);
  vi.spyOn(tokens, 'issue').mockResolvedValue({ raw: 'raw-token' } as never);
  const service = new AuthService(prisma, tokens);
  return { prisma, service, controller: new AuthSessionController(service) };
}

const request = (acceptLanguage?: string) =>
  ({ headers: acceptLanguage ? { 'accept-language': acceptLanguage } : {}, ip: '1.1.1.1' }) as never;

const SIGN_UP_SUBJECT = { es: 'Confirma tu correo para crear tu cuenta', en: 'Confirm your email to create your account' };

describe('@BR-LOC-001.4 grade published: the language the caller found for the recipient', () => {
  it.each([
    ['es', 'Nueva calificación de Ana en Historia'],
    ['en', 'New grade for Ana in Historia'],
  ] as const)('sends it in %s', async (language, subject) => {
    await sendGradePublishedEmail({ to: 'x@example.com', studentName: 'Ana Ruiz', gradeTitle: 'Quiz', courseName: 'Historia', language });
    expect(sent()).toMatchObject([{ to: 'x@example.com', subject }]);
    expect(sent()[0].html).toContain(`<html lang="${language}"`);
  });
});

describe('@BR-LOC-001.4 sign-up confirmation: the page is all there is', () => {
  it.each([
    ['en', 'en'],
    ['es', 'es'],
    [undefined, 'es'],
    ['en-US,en;q=0.9', 'es'],
  ] as const)('with the header %s', async (header, language) => {
    const { controller, prisma } = setup(null);
    await expect(controller.sendVerificationLink({ email: 'new@example.com' }, request(header))).resolves.toBe(true);
    expect(sent()[0].subject).toBe(SIGN_UP_SUBJECT[language]);
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });
});

describe('@BR-LOC-001.4 sign-in link', () => {
  const EN = 'Your link to sign in to Skooltrak';
  const ES = 'Tu enlace para entrar a Skooltrak';

  it.each([
    ['their choice over the organization and the page', { language: 'en' }, 'es', 'es', EN],
    ['the organization default over the page', {}, 'en', 'es', EN],
    ['the page without an organization', { organizationId: null }, 'es', 'en', EN],
    ['Spanish without a header', { organizationId: null }, 'es', undefined, ES],
  ] as const)('uses %s', async (_label, extra, organizationDefault, header, subject) => {
    const { controller } = setup(user(extra), organizationDefault);
    await expect(controller.requestMagicLink({ email: 'ana@example.com' }, request(header))).resolves.toEqual({ sent: true });
    expect(sent()[0].subject).toBe(subject);
  });

  it('takes no page language from a signed-in caller, such as attaching a student', async () => {
    const { service } = setup(user({ organizationId: null }));
    await service.requestMagicLink('ana@example.com');
    expect(sent()[0].subject).toBe(ES);
  });

  it('gives an unknown address the same answer, with no new query', async () => {
    const { controller, prisma } = setup(null);
    await expect(controller.requestMagicLink({ email: 'nobody@example.com' }, request('en'))).resolves.toEqual({ sent: true });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
    expect(sent()).toEqual([]);
  });

  it('is still sent, in the page language, when the organization lookup fails', async () => {
    const { controller, prisma } = setup(user());
    prisma.organization.findUnique.mockRejectedValue(new Error('down'));
    await controller.requestMagicLink({ email: 'ana@example.com' }, request('en'));
    expect(sent()[0].subject).toBe(EN);
  });
});

describe('@BR-LOC-001.4 invitations to set a password', () => {
  const EN = 'Set up your account at Colegio';
  const ES = 'Configura tu cuenta en Colegio';
  const lang = () => new URL(sent()[0].text.match(/https:\/\/app\.test\/reset-password\S+/)![0]).searchParams.get('lang');

  it.each([
    ['the organization default over the page', {}, 'en', 'es', 'en'],
    ['their choice', { language: 'en' }, 'es', 'es', 'en'],
    ['the page without an organization default', {}, null, 'en', 'en'],
  ] as const)('asked for from a signed-out page, uses %s', async (_label, extra, organizationDefault, header, language) => {
    const organization = { name: 'Colegio', defaultLanguage: organizationDefault as string };
    const { controller } = setup(user({ ...extra, organization }));
    await expect(controller.createInvitationAccessLink({ email: 'ana@example.com' }, request(header))).resolves.toEqual({ sent: true });
    expect(sent()[0].subject).toBe(language === 'en' ? EN : ES);
    expect(lang()).toBe(language);
  });

  it('gives an unknown address the same answer, with no new query', async () => {
    const { controller, prisma } = setup(null);
    await expect(controller.createInvitationAccessLink({ email: 'nobody@example.com' }, request('en'))).resolves.toEqual({ sent: true });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([]);
  });

  it("resent by someone signed in, ignores the sender's language", async () => {
    const organization = { name: 'Colegio', defaultLanguage: null as unknown as string };
    const { controller } = setup(user({ organization }));
    const sender = { headers: { 'accept-language': 'en' }, user: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' } };
    await expect(controller.resendInvitation(sender as never, { email: 'ana@example.com' })).resolves.toBe(true);
    expect(sent()[0].subject).toBe(ES);
    expect(lang()).toBe('es');
  });

  it("names the account's organization when the caller gives none, as imports do", async () => {
    const { prisma } = setup(user({ organization: { name: 'Instituto Importado', defaultLanguage: 'en' } }));
    await sendUserInvitation({ prisma, email: 'ana@example.com', name: 'Ana', role: 'student' });
    expect(sent()[0].subject).toBe('Set up your account at Instituto Importado');
  });

  it('is still sent, in Spanish, when the account lookup fails', async () => {
    const { prisma } = setup(user());
    prisma.user.findUnique.mockRejectedValue(Object.assign(new Error('down'), { code: 'P1001' }));
    await sendUserInvitation({ prisma, email: 'ana@example.com', name: 'Ana', role: 'teacher' });
    expect(sent()[0].subject).toBe('Configura tu cuenta en Skooltrak');
    expect(console.warn).toHaveBeenCalledWith('[Email Service] Invitee lookup failed: P1001');
  });
});

describe('@BR-LOC-001.4 administrator invitation', () => {
  it.each([
    ['en', 'You’re invited to manage Instituto on Skooltrak'],
    ['es', 'Te invitamos a administrar Instituto en Skooltrak'],
  ])("is in the invited organization's default (%s)", async (defaultLanguage, subject) => {
    const prisma: any = {
      organization: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }) => ({ id: 'org-1', ...data, defaultLanguage })),
      },
      permission: { findMany: vi.fn(async () => []) },
      role: { create: vi.fn(async () => ({ id: 'r-1' })) },
      organizationInvitation: { create: vi.fn(async ({ data }) => ({ id: 'i-1', status: 'SENT', ...data })), update: vi.fn() },
      onboardingAuditLog: { create: vi.fn() },
    };
    prisma.$transaction = vi.fn(async (run) => run(prisma));

    await new OrgOnboardingService(prisma, {} as never).createWithInvitation('sysadmin-1', {
      name: 'Instituto',
      admin: { firstName: 'Ana', lastName: 'Torres', email: 'ana@example.com' },
    });

    expect(sent()[0].subject).toBe(subject);
  });
});
