import { TranslationKey } from '../core/i18n/i18n';

/** The codes of Better Auth's refusals that these screens can meet; its own texts are English only. */
const KEYS: Record<string, TranslationKey> = {
  INVALID_PASSWORD: 'betterAuth.invalidPassword',
  PASSWORD_TOO_SHORT: 'betterAuth.passwordTooShort',
  PASSWORD_TOO_LONG: 'betterAuth.passwordTooLong',
  CREDENTIAL_ACCOUNT_NOT_FOUND: 'betterAuth.noPassword',
  INVITATION_NOT_FOUND: 'betterAuth.invitationNotFound',
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: 'betterAuth.notInvitationRecipient',
  EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION: 'betterAuth.emailNotVerified',
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: 'betterAuth.alreadyMember',
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: 'betterAuth.membershipLimit',
};

/** The dictionary key for a Better Auth error `code`, or `fallback` for one we don't name. */
export function betterAuthErrorKey(code: unknown, fallback: TranslationKey): TranslationKey {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(KEYS, code) ? KEYS[code] : fallback;
}
