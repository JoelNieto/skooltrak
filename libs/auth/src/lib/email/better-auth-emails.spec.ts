import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  organization: { findUnique: vi.fn() },
  client: undefined as object | undefined,
}));
const sendEmail = vi.hoisted(() => vi.fn());

vi.mock('@/shared', () => ({
  appBaseUrl: () => 'https://app.test',
  buildAppLink: (path: string, opts: { query: Record<string, string> }) =>
    `https://app.test${path}?${new URLSearchParams(opts.query)}`,
}));
vi.mock('@generated/prisma', () => ({
  PrismaClient: class {
    user = db.user;
    organization = db.organization;
    constructor(options: object) {
      db.client = options;
    }
  },
}));
vi.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
vi.mock('better-auth/adapters/prisma', () => ({ prismaAdapter: () => ({}) }));
// The options are the callbacks under test, so the instance is simply what it was built with.
vi.mock('better-auth', () => ({ betterAuth: (options: unknown) => ({ options }) }));
vi.mock('better-auth/plugins', () => ({
  bearer: () => ({}),
  magicLink: () => ({}),
  organization: (options: object) => ({ id: 'organization', ...options }),
}));
vi.mock('../resend.service', () => ({ sendEmail }));

vi.spyOn(console, 'log').mockImplementation(() => undefined);
vi.stubEnv('OPENAPI_EXPORT', '');
const { auth } = await import('../better-auth');
const options = auth.options as any;
const invite = options.plugins.find((p: { id?: string }) => p.id === 'organization').sendInvitationEmail;

afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const account = { id: 'u-1', email: 'ana@example.com', name: 'Ana Torres' };
const page = (language: string) => new Request('https://api.test', { headers: { 'accept-language': language } });
const stored = (language: string | null, organization: string | null) =>
  db.user.findUnique.mockResolvedValue({ language, organization: organization && { defaultLanguage: organization } });
const email = () => sendEmail.mock.calls[0][0];

beforeEach(() => {
  sendEmail.mockReset();
  db.user.findUnique.mockReset();
  db.organization.findUnique.mockReset();
});

it('reads whole rows for sign-in and password changes (its client omits nothing)', () => {
  expect(db.client).not.toHaveProperty('omit');
});

describe.each([
  ['new password', () => options.emailAndPassword.sendResetPassword, 'Reset your Skooltrak password', 'Restablece tu contraseña de Skooltrak'],
  ['email confirmation', () => options.emailVerification.sendVerificationEmail, 'Confirm your email on Skooltrak', 'Confirma tu correo en Skooltrak'],
])('@BR-LOC-001.4 %s', (_name, callback, english, spanish) => {
  const send = (request?: Request) => callback()({ user: account, url: 'https://api.test/link' }, request);

  it.each([
    ['their choice over the organization and the page', 'en', 'es', 'es', english],
    ['the organization default over the page', null, 'es', 'en', spanish],
    ['the page with neither', null, null, 'en', english],
    ["Spanish for a browser's own list", null, null, 'en-US,en;q=0.9', spanish],
  ])('uses %s', async (_label, own, organization, header, subject) => {
    stored(own, organization);
    await send(page(header));
    expect(email().subject).toBe(subject);
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u-1' } }));
  });

  it('works without a request', async () => {
    stored(null, 'en');
    await send();
    expect(email()).toMatchObject({ to: 'ana@example.com', subject: english });
  });
});

describe('@BR-LOC-001.4 member invitation', () => {
  const data = {
    id: 'inv-1',
    email: 'guest@example.com',
    organization: { id: 'org-2', name: 'Colegio' },
    inviter: { user: { name: 'Luis' } },
    invitation: {},
  };

  it.each([
    ["the invited account's choice", { language: 'en', organization: null }, 'es', 'en'],
    ["the inviting organization's default for an account without a choice", { language: null, organization: { defaultLanguage: 'es' } }, 'en', 'en'],
    ["the inviting organization's default with no account", null, 'en', 'en'],
    ['Spanish when that is the default', null, 'es', 'es'],
  ])("uses %s, whatever the inviter's page says", async (_label, user, organizationDefault, language) => {
    db.user.findUnique.mockResolvedValue(user);
    db.organization.findUnique.mockResolvedValue({ defaultLanguage: organizationDefault });

    await invite(data, page(language === 'en' ? 'es' : 'en'));

    expect(email().subject).toBe(language === 'en' ? 'Luis invited you to Colegio on Skooltrak' : 'Luis te invitó a Colegio en Skooltrak');
    expect(email().text).toContain(`https://app.test/accept-invitation/inv-1?lang=${language}`);
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'guest@example.com' } }));
  });
});
