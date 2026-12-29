import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared', () => ({ appBaseUrl: () => 'https://app.skooltrak.test' }));

import {
  accountDeletedEmail,
  accountDeletionRequestedEmail,
  magicLinkEmail,
  memberInvitationEmail,
  organizationInvitationEmail,
  resetPasswordEmail,
  signUpVerificationEmail,
  verifyEmailEmail,
  welcomeEmail,
} from './templates';

/**
 * LOC-001-S07: the Spanish emails as they were before there was an English version. The snapshot was
 * written by the code of that time, so a change in it is a change in what Spanish readers get.
 * Instants are midday UTC, the same day in Panama.
 */
const LINK = 'https://app.skooltrak.test/page?token=abc&email=maria%40ejemplo.com';
const ORG = 'Colegio <San> "Andrés" & Co';
const invitation = { inviterName: 'Ana Gómez', organizationName: ORG, link: LINK };

const emails = {
  'welcome, teacher': () => welcomeEmail({ name: 'María Fernanda', role: 'teacher', organizationName: ORG, link: LINK }),
  'welcome, student': () => welcomeEmail({ name: 'Luis Ruiz', role: 'student', organizationName: ORG, link: LINK }),
  'welcome, staff': () => welcomeEmail({ name: 'Sofía', role: 'staff', organizationName: ORG, link: LINK }),
  'organization invitation': () =>
    organizationInvitationEmail({ firstName: 'Ana', organizationName: ORG, link: LINK, expiresAt: new Date('2026-12-27T12:00:00Z') }),
  'member invitation with a date': () => memberInvitationEmail({ ...invitation, expiresAt: new Date('2026-12-27T12:00:00Z') }),
  'member invitation without a date': () => memberInvitationEmail(invitation),
  'reset password': () => resetPasswordEmail({ name: 'Pedro Pérez', link: LINK }),
  'reset password without a name': () => resetPasswordEmail({ name: '', link: LINK }),
  'verify email': () => verifyEmailEmail({ name: 'Pedro Pérez', link: LINK }),
  'verify email without a name': () => verifyEmailEmail({ link: LINK }),
  'sign-up': () => signUpVerificationEmail({ link: LINK }),
  'magic link': () => magicLinkEmail({ name: 'Ana Torres', link: LINK }),
  'deletion requested': () =>
    accountDeletionRequestedEmail({ firstName: 'María', dueAt: new Date('2027-01-08T12:00:00Z'), deletedUserName: 'Usuario eliminado' }),
  'account deleted': () => accountDeletedEmail({ firstName: 'María' }),
};

describe('the Spanish emails', () => {
  it.each(Object.entries(emails))('%s is as it was', (_name, render) => {
    expect(render()).toMatchSnapshot();
  });
});
