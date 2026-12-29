import { buildAppLink } from '@/shared';
import type { Language } from '../language/language';

/**
 * The link of a Better Auth organization invitation. The page behind it knows nothing about the recipient,
 * so the link carries the email's language (LOC-001).
 */
export function memberInvitationLink(invitationId: string, language: Language): string {
  return buildAppLink(`/accept-invitation/${encodeURIComponent(invitationId)}`, { query: { lang: language } });
}
