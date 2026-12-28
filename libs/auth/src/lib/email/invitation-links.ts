import { buildAppLink } from '@/shared';
import type { PrismaClient } from '@generated/prisma';
import { isLanguage } from '../language/language';

/**
 * LOC-001-S05: the pages behind an invitation link know nothing about the organization, so the link carries
 * its default language. Nothing for an unknown organization.
 */
export function invitationLanguageQuery(defaultLanguage: unknown): { lang?: string } {
  return isLanguage(defaultLanguage) ? { lang: defaultLanguage } : {};
}

/** The link of a Better Auth organization invitation. A failed lookup only loses `lang`. */
export async function memberInvitationLink(
  prisma: PrismaClient,
  invitationId: string,
  organizationId: string,
): Promise<string> {
  const organization = await prisma.organization
    .findUnique({ where: { id: organizationId }, select: { defaultLanguage: true } })
    .catch(() => null);
  return buildAppLink(`/accept-invitation/${encodeURIComponent(invitationId)}`, {
    query: invitationLanguageQuery(organization?.defaultLanguage),
  });
}
