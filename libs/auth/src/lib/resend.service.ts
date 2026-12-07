import { buildAppLink } from '@/shared';
import { PrismaClient } from '@generated/prisma';
import { randomUUID } from 'crypto';
import { appendFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { Resend } from 'resend';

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

/** Accounts created by the school and set up by the invitee (COM-004-S08 adds office staff). */
export type InvitedRole = 'teacher' | 'student' | 'staff';
const INVITED_ROLE_LABELS: Record<InvitedRole, string> = {
  teacher: 'docente',
  student: 'estudiante',
  staff: 'personal administrativo',
};
/** The seeded role behind each invited role. */
export const INVITED_ROLE_NAMES: Record<string, InvitedRole> = { TEACHER: 'teacher', STUDENT: 'student', STAFF: 'staff' };

export async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }) {
  const from = process.env['EMAIL_FROM'] || 'noreply@skooltrak.com';

  const filePath = emailFilePath();
  if (process.env['EMAIL_SENDER'] === 'file') {
    if (!filePath) throw new Error('EMAIL_SENDER=file requires EMAIL_FILE_PATH');
    mkdirSync(dirname(filePath), { recursive: true });
    appendFileSync(filePath, `${JSON.stringify({ to, from, subject, html, sentAt: new Date().toISOString() })}\n`);
    return { data: { id: `file-${randomUUID()}` }, error: null };
  }

  // §8: never log recipients, subjects or bodies: they carry names and addresses of minors and families.
  try {
    const result = await getResend().emails.send({
      from,
      to,
      subject,
      html,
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
}: {
  to: string;
  name: string;
  role: InvitedRole;
  organizationName: string;
  resetPasswordUrl: string;
}) {
  const roleLabel = INVITED_ROLE_LABELS[role];
  const subject = `Bienvenido a Skooltrak - Configura tu cuenta`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background-color: #f4f4f5;">
      <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <div style="background-color: white; border-radius: 8px; padding: 40px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <h1 style="color: #18181b; font-size: 24px; font-weight: 600; margin: 0 0 24px 0;">¡Bienvenido a Skooltrak!</h1>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 16px 0;">Hola ${name},</p>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 16px 0;">
            Se ha creado una cuenta de ${roleLabel} para ti en <strong>${organizationName}</strong>.
          </p>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 24px 0;">
            Para comenzar a usar tu cuenta, necesitas establecer tu contraseña haciendo clic en el siguiente botón:
          </p>
          <a href="${resetPasswordUrl}" style="display: inline-block; padding: 12px 24px; background-color: #0ea5e9; color: white; text-decoration: none; border-radius: 6px; font-weight: 500;">
            Configurar Contraseña
          </a>
          <p style="color: #71717a; font-size: 14px; line-height: 20px; margin: 24px 0 0 0;">
            Este enlace expira en 24 horas. Si no solicitaste esta cuenta, puedes ignorar este correo.
          </p>
          <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
          <p style="color: #a1a1aa; font-size: 12px; line-height: 18px; margin: 0;">
            Este correo fue enviado por Skooltrak. Si tienes preguntas, contacta a tu administrador.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({ to, subject, html });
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
}: {
  prisma: PrismaClient;
  email: string;
  name: string;
  role: InvitedRole;
  organizationName: string;
}) {

  // Generate a unique token for password reset
  const token = randomUUID();

  // Store the verification token (expires in 24 hours)
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.verification.create({
    data: {
      id: randomUUID(),
      identifier: email,
      value: token,
      expiresAt,
    },
  });

  // Build the password reset URL (include email for resend flow when link expires)
  const resetPasswordUrl = buildAppLink('/reset-password', { query: { token, email } });

  // Don't log resetPasswordUrl: the token in it lets anyone set this account's password.
  console.log(`[Email Service] Generated invitation for a ${role}`);

  // Send the welcome email
  return sendWelcomeEmail({
    to: email,
    name,
    role,
    organizationName,
    resetPasswordUrl,
  });
}

/**
 * Sends an email notification when a grade has been published to students/parents.
 */
export async function sendGradePublishedEmail({
  to,
  studentName,
  gradeTitle,
  courseName,
}: {
  to: string;
  studentName: string;
  gradeTitle: string;
  courseName: string;
}) {
  const subject = `Nueva calificación publicada - ${gradeTitle}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background-color: #f4f4f5;">
      <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <div style="background-color: white; border-radius: 8px; padding: 40px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <h1 style="color: #18181b; font-size: 24px; font-weight: 600; margin: 0 0 24px 0;">Nueva calificación publicada</h1>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 16px 0;">
            Se ha publicado una nueva calificación para <strong>${studentName}</strong>.
          </p>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 16px 0;">
            <strong>Curso:</strong> ${courseName}<br>
            <strong>Calificación:</strong> ${gradeTitle}
          </p>
          <p style="color: #71717a; font-size: 14px; line-height: 20px; margin: 24px 0 0 0;">
            Inicia sesión en la plataforma para ver los detalles completos del informe de calificaciones.
          </p>
          <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
          <p style="color: #a1a1aa; font-size: 12px; line-height: 18px; margin: 0;">
            Este correo fue enviado por Skooltrak.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({ to, subject, html });
}

/**
 * Sends a passwordless magic-link email. The link logs the user in exactly
 * once and expires, so it must never be confused with a reset-password link.
 */
export async function sendMagicLinkEmail({
  to,
  name,
  magicLinkUrl,
}: {
  to: string;
  name: string;
  magicLinkUrl: string;
}) {
  const subject = 'Tu enlace de acceso a Skooltrak';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background-color: #f4f4f5;">
      <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <div style="background-color: white; border-radius: 8px; padding: 40px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <h1 style="color: #18181b; font-size: 24px; font-weight: 600; margin: 0 0 24px 0;">Enlace de acceso</h1>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 16px 0;">Hola ${name},</p>
          <p style="color: #52525b; font-size: 16px; line-height: 24px; margin: 0 0 24px 0;">
            Haz clic en el botón para iniciar sesión sin contraseña. Este enlace funciona una sola vez y expira pronto.
          </p>
          <a href="${magicLinkUrl}" style="display: inline-block; padding: 12px 24px; background-color: #0ea5e9; color: white; text-decoration: none; border-radius: 6px; font-weight: 500;">
            Iniciar sesión
          </a>
          <p style="color: #71717a; font-size: 14px; line-height: 20px; margin: 24px 0 0 0;">
            Si no solicitaste este enlace, puedes ignorar el correo. Nadie más podrá usarlo.
          </p>
          <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0;">
          <p style="color: #a1a1aa; font-size: 12px; line-height: 18px; margin: 0;">
            Este correo fue enviado por Skooltrak.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({ to, subject, html });
}

/** Escape text interpolated into email HTML (names and org names are admin-entered). */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
}: {
  to: string;
  firstName: string;
  organizationName: string;
  link: string;
  expiresAt: Date;
}) {
  const org = escapeHtml(organizationName);
  const name = escapeHtml(firstName);
  const expires = new Intl.DateTimeFormat('es-PA', { weekday: 'long', day: 'numeric', month: 'long' }).format(expiresAt);
  const subject = `Te invitamos a administrar ${organizationName} en Skooltrak`;

  const html = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; margin: 0; padding: 0; background-color: #E9EDF6;">
      <div style="max-width: 600px; margin: 0 auto; padding: 32px 16px;">
        <div style="background-color: #FFFFFF; border: 1px solid #DCE2EF; border-radius: 16px; padding: 40px;">
          <p style="margin: 0 0 24px 0; font-size: 18px; letter-spacing: 0.02em; color: #0B1530;"><strong>SKOOL</strong>TRAK</p>
          <h1 style="margin: 0 0 16px 0; font-size: 26px; line-height: 32px; color: #0B1530;">Hola ${name}, tu escuela ya tiene un lugar en Skooltrak</h1>
          <p style="margin: 0 0 24px 0; font-size: 17px; line-height: 27px; color: #26314F;">
            Te invitamos a administrar <strong>${org}</strong>. Con el enlace crearás tu acceso y configurarás tu primera escuela: grados, planes de estudio, cursos y grupos. Toma unos 15 minutos.
          </p>
          <a href="${link}" style="display: inline-block; padding: 14px 28px; background-color: #1D4ED8; color: #FFFFFF; text-decoration: none; border-radius: 999px; font-size: 16px; font-weight: 600;">Aceptar invitación</a>
          <div style="margin: 24px 0; padding: 16px; background-color: #F4F6FB; border-radius: 8px; font-size: 14px; line-height: 20px; color: #26314F;">
            El enlace es personal y vence el <strong>${expires}</strong>.<br>Si vence, pide uno nuevo a quien te invitó.
          </div>
          <p style="margin: 0 0 4px 0; font-size: 13px; color: #475069;">¿El botón no funciona? Copia este enlace:</p>
          <p style="margin: 0 0 24px 0; font-family: 'Geist Mono', monospace; font-size: 12px; color: #26314F; word-break: break-all;">${link}</p>
          <hr style="border: none; border-top: 1px solid #DCE2EF; margin: 24px 0;">
          <p style="margin: 0; font-size: 12px; line-height: 18px; color: #475069;">
            Recibiste este correo porque el equipo de Skooltrak registró tu institución. Si no esperabas esta invitación, ignórala: nadie podrá entrar sin el enlace.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({ to, subject, html });
}
