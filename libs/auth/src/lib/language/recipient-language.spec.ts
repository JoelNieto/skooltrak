import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recipientLanguage } from './recipient-language';

/** A database with one account (its own choice and organization) and one other organization. */
function database(user: { language?: string | null; organization?: { defaultLanguage: string } | null } | null = null, other: string | null = null) {
  return {
    user: { findUnique: vi.fn(async () => user) },
    organization: { findUnique: vi.fn(async () => (other ? { defaultLanguage: other } : null)) },
  };
}

const failing = () => ({
  user: { findUnique: vi.fn(async () => Promise.reject(Object.assign(new Error('ana@example.com'), { code: 'P1001' }))) },
  organization: { findUnique: vi.fn(async () => Promise.reject(Object.assign(new Error('ana@example.com'), { code: 'P1001' }))) },
});

describe('@BR-LOC-001.4 recipientLanguage', () => {
  const warn = vi.spyOn(console, 'warn');
  beforeEach(() => warn.mockReset().mockImplementation(() => undefined));

  it.each([
    ['their own choice over everything', { own: 'en', organizationDefault: 'es', page: 'es' }, 'en'],
    ['their own choice of Spanish over an English organization', { own: 'es', organizationDefault: 'en', page: 'en' }, 'es'],
    ['the organization default without a choice', { own: null, organizationDefault: 'en', page: 'es' }, 'en'],
    ['a Spanish organization over an English page', { own: null, organizationDefault: 'es', page: 'en' }, 'es'],
    ['the page when there is neither', { own: null, organizationDefault: null, page: 'en' }, 'en'],
    ['Spanish with nothing', {}, 'es'],
    ['an unsupported stored value as none', { own: 'fr', organizationDefault: 'de', page: 'en' }, 'en'],
  ] as const)('uses %s', async (_label, recipient, language) => {
    const prisma = database();
    expect(await recipientLanguage(prisma as never, recipient)).toBe(language);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });

  it("reads the account's choice and its own organization in one query", async () => {
    const prisma = database({ language: null, organization: { defaultLanguage: 'en' } });
    expect(await recipientLanguage(prisma as never, { account: { id: 'u-1' }, page: 'es' })).toBe('en');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      select: { language: true, organization: { select: { defaultLanguage: true } } },
    });
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });

  it("reads the named organization instead of the account's", async () => {
    const prisma = database({ language: null, organization: { defaultLanguage: 'es' } }, 'en');
    expect(await recipientLanguage(prisma as never, { account: { email: 'ana@example.com' }, organizationId: 'org-2' })).toBe('en');
    expect(prisma.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'org-2' }, select: { defaultLanguage: true } });
  });

  it('does not read the organization of someone who chose', async () => {
    const prisma = database(null, 'es');
    expect(await recipientLanguage(prisma as never, { own: 'en', organizationId: 'org-1' })).toBe('en');
    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ['en', 'en'],
    [null, 'es'],
  ] as const)('uses the page (%s) for an account with no organization', async (page, language) => {
    const prisma = database({ language: null, organization: null });
    expect(await recipientLanguage(prisma as never, { account: { id: 'u-1' }, page })).toBe(language);
  });

  it('falls through when the account lookup fails, still reading the organization', async () => {
    const prisma = failing();
    prisma.organization.findUnique = vi.fn(async () => ({ defaultLanguage: 'en' })) as never;
    expect(await recipientLanguage(prisma as never, { account: { email: 'ana@example.com' }, organizationId: 'org-1' })).toBe('en');
  });

  it.each([
    ['en', 'en'],
    [null, 'es'],
  ] as const)('never throws: with every lookup failing it uses the page (%s), and logs no values', async (page, language) => {
    const recipient = { account: { id: 'u-1' }, organizationId: 'org-1', page };
    expect(await recipientLanguage(failing() as never, recipient)).toBe(language);
    expect(warn.mock.calls.flat()).toEqual(Array(2).fill('[Email Service] Language lookup failed: P1001'));
  });
});
