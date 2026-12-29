import { buildAppLink } from '@/shared';
import { PrismaClient } from '@generated/prisma';
import { randomUUID } from 'crypto';
import { appendFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { Resend } from 'resend';
import {
  gradePublishedEmail,
  INVITATION_TTL_MS,
  InvitedRole,
  magicLinkEmail,
  organizationInvitationEmail,
  welcomeEmail,
} from './email/templates';
import { errorSummary } from './error-summary';
import type { Language } from './language/language';
import { recipientLanguage } from './language/recipient-language';

let resendClient: Resend | undefined;

/** Created on the first real send, so a missing key at module load (or a file-mode run) never matters. */
function getResend(): Resend {
  if (!resendClient) {
    const apiKey = process.env['RESEND_API_KEY'];
    if (!apiKey) console.warn('[Email Service] RESEND_API_KEY is not set');
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

/**
 * `EMAIL_SENDER=file` + `EMAIL_FILE_PATH` (e2e): each message is appended to the file as one JSON line
 * and never reaches Resend. Anything else sends through Resend.
 */
function emailFilePath(): string | undefined {
  return process.env['EMAIL_SENDER'] === 'file' ? process.env['EMAIL_FILE_PATH'] || undefined : undefined;
}

export type { InvitedRole } from './email/templates';
/** The seeded role behind each invited role. */
export const INVITED_ROLE_NAMES: Record<string, InvitedRole> = { TEACHER: 'teacher', STUDENT: 'student', STAFF: 'staff' };

export async function sendEmail({ to, subject, html, text }: { to: string; subject: string; html: string; text?: string }) {
  const from = process.env['EMAIL_FROM'] || 'noreply@skooltrak.com';

  const filePath = emailFilePath();
  if (process.env['EMAIL_SENDER'] === 'file') {
    if (!filePath) throw new Error('EMAIL_SENDER=file requires EMAIL_FILE_PATH');
    mkdirSync(dirname(filePath), { recursive: true });
    appendFileSync(filePath, `${JSON.stringify({ to, from, subject, html, text, sentAt: new Date().toISOString() })}\n`);
    return { data: { id: `file-${randomUUID()}` }, error: null };
  }

  // §8: never log recipients, subjects or bodies: they carry names and addresses of minors and families.
  try {
    const result = await getResend().emails.send({
      from,
      to,
      subject,
      html,
      ...(text ? { text } : {}),
    });

    // Resend reports API failures in `error` instead of throwing.
    if (result.error) console.error(`[Email Service] Send failed: ${result.error.name}`);
    else console.log(`[Email Service] Sent: ${result.data?.id}`);
    return result;
  } catch (error) {
    console.error(`[Email Service] Send failed: ${error instanceof Error ? error.name : 'unknown error'}`);
    throw error;
  }
}

export async function sendWelcomeEmail({
  to,
  name,
  role,
  organizationName,
  resetPasswordUrl,
  language,
}: {
  to: string;
  name: string;
  role: InvitedRole;
  organizationName: string;
  resetPasswordUrl: string;
  language?: Language;
}) {
  const message = welcomeEmail({ name, role, organizationName, link: resetPasswordUrl, language });
  return sendEmail({ to, ...message });
}

/**
 * Sends a welcome invitation email to a newly created user (teacher or student).
 * Generates a password reset token and sends a welcome email with a link to set the password.
 */
export async function sendUserInvitation({
  prisma,
  email,
  name,
  role,
  organizationName,
  pageLanguage,
}: {
  prisma: PrismaClient;
  email: string;
  name: string;
  role: InvitedRole;
  /** The account's organization is named when this is left out. */
  organizationName?: string;
  /** The signed-out page that asked for the invitation. A signed-in sender has none: it isn't theirs to choose. */
  pageLanguage?: Language | null;
}) {

  // Generate a unique token for password reset
  const token = randomUUID();

  // Store the verification token (expires in 24 hours, as the email says)
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  await prisma.verification.create({
    data: {
      id: randomUUID(),
      identifier: email,
      value: token,
      expiresAt,
    },
  });

  // The account exists by now, so it says which organization the invitation is about.
  const user = await findInvitee(prisma, email);
  const language = await recipientLanguage(prisma, {
    own: user?.language ?? null,
    organizationDefault: user?.organization?.defaultLanguage ?? null,
    page: pageLanguage,
  });

  // Build the password reset URL (include email for resend flow when link expires)
  const resetPasswordUrl = buildAppLink('/reset-password', { query: { token, email, lang: language } });

  // Don't log resetPasswordUrl: the token in it lets anyone set this account's password.
  console.log(`[Email Service] Generated invitation for a ${role}`);

  // Send the welcome email
  return sendWelcomeEmail({
    to: email,
    name,
    role,
    organizationName: organizationName || user?.organization?.name || 'Skooltrak',
    resetPasswordUrl,
    language,
  });
}

/** A failed lookup never stops the invitation. */
async function findInvitee(prisma: PrismaClient, email: string) {
  try {
    return await prisma.user.findUnique({
      where: { email },
      select: { language: true, organization: { select: { name: true, defaultLanguage: true } } },
    });
  } catch (error) {
    console.warn(`[Email Service] Invitee lookup failed: ${errorSummary(error)}`);
    return null;
  }
}

/**
 * Sends an email notification when a grade has been published to students/parents.
 */
export async function sendGradePublishedEmail({
  to,
  studentName,
  gradeTitle,
  courseName,
  link,
  schoolName,
  language,
}: {
  to: string;
  studentName: string;
  gradeTitle: string;
  courseName: string;
  /** Where the recipient sees the grade; the app's root when omitted. */
  link?: string;
  schoolName?: string | null;
  language: Language;
}) {
  const message = gradePublishedEmail({
    studentName,
    gradeTitle,
    courseName,
    link: link ?? buildAppLink('/'),
    schoolName,
    language,
  });
  return sendEmail({ to, ...message });
}

/**
 * Sends a passwordless magic-link email. The link logs the user in exactly
 * once and expires, so it must never be confused with a reset-password link.
 */
export async function sendMagicLinkEmail({
  to,
  name,
  magicLinkUrl,
  ttlMs,
  language,
}: {
  to: string;
  name: string;
  magicLinkUrl: string;
  /** How long the link lives; the email says so. */
  ttlMs?: number;
  language?: Language;
}) {
  const message = magicLinkEmail({ name, link: magicLinkUrl, ttlMs, language });
  return sendEmail({ to, ...message });
}

/**
 * IAM-001 FR .2: invitation for an organization's first administrator.
 * The link carries the plain single-use token; never log it.
 */
export async function sendOrganizationInvitationEmail({
  to,
  firstName,
  organizationName,
  link,
  expiresAt,
  language,
}: {
  to: string;
  firstName: string;
  organizationName: string;
  link: string;
  expiresAt: Date;
  language?: Language;
}) {
  const message = organizationInvitationEmail({ firstName, organizationName, link, expiresAt, language });
  return sendEmail({ to, ...message });
}
