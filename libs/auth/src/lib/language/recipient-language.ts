import type { PrismaClient } from '@generated/prisma';
import { errorSummary } from '../error-summary';
import { DEFAULT_LANGUAGE, isLanguage, Language } from './language';

/** What the caller knows about an email's recipient. `undefined` is unknown; `null` is known to be empty. */
export interface Recipient {
  /** The recipient's account, to read what isn't known. */
  account?: { id: string } | { email: string };
  /** The recipient's own choice. */
  own?: unknown;
  /** The organization the email is about. Left out, the account's own. */
  organizationId?: string | null;
  /** That organization's default language. */
  organizationDefault?: unknown;
  /** The language of the signed-out page that asked for the email. Never a signed-in sender's. */
  page?: Language | null;
}

type Lookups = Pick<PrismaClient, 'user' | 'organization'>;

/**
 * BR-LOC-001.4: the language of an email. The recipient's own choice, else the default of the organization,
 * else the page that asked for it, else Spanish. Reads only what the caller doesn't have, and never throws:
 * an email goes out with whatever is known.
 */
export async function recipientLanguage(prisma: Lookups, recipient: Recipient): Promise<Language> {
  const { account, organizationId, page } = recipient;
  let { own, organizationDefault } = recipient;

  if (own === undefined && account) {
    const user = await attempt(() =>
      prisma.user.findUnique({
        where: account,
        select: { language: true, organization: { select: { defaultLanguage: true } } },
      }),
    );
    own = user?.language;
    if (organizationId === undefined && organizationDefault === undefined) {
      organizationDefault = user?.organization?.defaultLanguage;
    }
  }
  if (isLanguage(own)) return own;

  if (organizationDefault === undefined && organizationId) {
    const organization = await attempt(() =>
      prisma.organization.findUnique({ where: { id: organizationId }, select: { defaultLanguage: true } }),
    );
    organizationDefault = organization?.defaultLanguage;
  }
  if (isLanguage(organizationDefault)) return organizationDefault;

  return page ?? DEFAULT_LANGUAGE;
}

async function attempt<T>(lookup: () => Promise<T>): Promise<T | null> {
  try {
    return await lookup();
  } catch (error) {
    console.warn(`[Email Service] Language lookup failed: ${errorSummary(error)}`);
    return null;
  }
}
