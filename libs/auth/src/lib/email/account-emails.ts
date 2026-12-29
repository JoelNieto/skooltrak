import { formatsFor } from '@/shared/formats';
import type { Language } from '../language/language';
import { bold, Copy, firstName, h } from './html';
import { EmailContent, renderEmail, RenderedEmail } from './render-email';

/** How long each emailed link works. The same constants issue the tokens, so the email never lies. */
export const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;
export const SIGNUP_VERIFICATION_TTL_MS = 60 * 60 * 1000;
export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
/** better-auth's default (`resetPasswordTokenExpiresIn`), set explicitly in `better-auth.ts`. */
export const RESET_PASSWORD_TTL_S = 60 * 60;
/** Member invitations expire after 48 hours unless the invitation says otherwise (better-auth default). */
export const MEMBER_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

const UNITS: Record<Language, { hours: [one: string, many: string]; minutes: [one: string, many: string] }> = {
  es: { hours: ['hora', 'horas'], minutes: ['minuto', 'minutos'] },
  en: { hours: ['hour', 'hours'], minutes: ['minute', 'minutes'] },
};

/** "24 horas", "1 hora", "15 minutos" / "24 hours", "1 hour", "15 minutes". */
export function durationText(ms: number, language: Language = 'es'): string {
  const minutes = Math.round(ms / 60_000);
  const inHours = minutes >= 60 && minutes % 60 === 0;
  const count = inHours ? minutes / 60 : minutes;
  const [one, many] = UNITS[language][inHours ? 'hours' : 'minutes'];
  return `${count} ${count === 1 ? one : many}`;
}

/** BR-LOC-001.7: the day is the school's, whatever the server's clock says. */
const ZONE = { timeZone: 'America/Panama' };
const expiryDate = (d: Date, language: Language) => formatsFor(language).fullDay(d, ZONE);
const longDate = (d: Date, language: Language) => formatsFor(language).longDate(d, ZONE);

/** The invited role, as the welcome email names it. */
const ROLES = {
  teacher: { es: 'docente', en: 'teacher' },
  student: { es: 'estudiante', en: 'student' },
  staff: { es: 'personal administrativo', en: 'staff' },
} satisfies Record<string, Record<Language, string>>;

/** Accounts created by the school and set up by the invitee (COM-004-S08 adds office staff). */
export type InvitedRole = keyof typeof ROLES;

/** The words of one email in one language. */
interface Words {
  subject: string;
  preheader: string;
  heading: string;
  paragraphs: Copy[];
  button?: string;
  box?: Copy;
  details?: EmailContent['details'];
  after?: Copy[];
  reason: Copy;
}

/**
 * Renders the email in one language. Both are required: the English one has to say everything the Spanish
 * one does.
 */
function localized<W extends Words>(
  language: Language = 'es',
  { url, ...layout }: { url?: string; fallbackLink?: boolean; school?: string },
  words: { es: () => W; en: () => NoInfer<W> },
): RenderedEmail {
  const { button, ...copy }: Words = words[language]();
  return renderEmail({ ...copy, ...layout, language, ...(button && url ? { cta: { label: button, url } } : {}) });
}

/** An invited teacher, student or staff member sets their password. */
export function welcomeEmail(i: {
  name: string;
  role: InvitedRole;
  organizationName: string;
  link: string;
  language?: Language;
}): RenderedEmail {
  const first = firstName(i.name);
  const org = i.organizationName;
  return localized(i.language, { url: i.link, fallbackLink: true, school: org }, {
    es: () => ({
      subject: `Configura tu cuenta en ${org}`,
      preheader: `Crea tu contraseña para entrar. El enlace vence en ${durationText(INVITATION_TTL_MS)}.`,
      heading: `Hola ${first}, ya tienes cuenta en ${org}`,
      paragraphs: [
        h`${bold(org)} creó tu cuenta de ${ROLES[i.role].es} en Skooltrak. Ahí tendrás tus cursos, mensajes y el calendario de la escuela.`,
        'Para entrar, crea tu contraseña:',
      ],
      button: 'Crear mi contraseña',
      box: h`El enlace es personal y vence en <strong>${durationText(INVITATION_TTL_MS)}</strong>. Si vence, podrás pedir otro desde la misma página.`,
      reason: `Recibiste este correo porque ${org} te registró en Skooltrak. Si no esperabas esta cuenta, ignóralo o avisa a la escuela.`,
    }),
    en: () => ({
      subject: `Set up your account at ${org}`,
      preheader: `Create your password to sign in. The link expires in ${durationText(INVITATION_TTL_MS, 'en')}.`,
      heading: `Hi ${first}, you now have an account at ${org}`,
      paragraphs: [
        h`${bold(org)} created your ${ROLES[i.role].en} account on Skooltrak. You’ll find your courses, messages and the school calendar there.`,
        'To sign in, create your password:',
      ],
      button: 'Create my password',
      box: h`This link is only for you and expires in <strong>${durationText(INVITATION_TTL_MS, 'en')}</strong>. If it expires, you can request another one from the same page.`,
      reason: `You received this email because ${org} registered you on Skooltrak. If you weren’t expecting this account, ignore it or let the school know.`,
    }),
  });
}

/** Skooltrak staff invite a school's first administrator. */
export function organizationInvitationEmail(i: {
  firstName: string;
  organizationName: string;
  link: string;
  expiresAt: Date;
  language?: Language;
}): RenderedEmail {
  const org = i.organizationName;
  return localized(i.language, { url: i.link, fallbackLink: true }, {
    es: () => {
      const expires = expiryDate(i.expiresAt, 'es');
      return {
        subject: `Te invitamos a administrar ${org} en Skooltrak`,
        preheader: `Crea tu acceso y configura tu escuela en unos 15 minutos. Vence el ${expires}.`,
        heading: `Hola ${i.firstName}, tu escuela ya tiene un lugar en Skooltrak`,
        paragraphs: [
          h`Te invitamos a administrar ${bold(org)}. Con el enlace crearás tu acceso y configurarás tu primera escuela: grados, planes de estudio, cursos y grupos. Toma unos 15 minutos.`,
        ],
        button: 'Aceptar invitación',
        box: h`El enlace es personal y vence el <strong>${expires}</strong>. Si vence, pide uno nuevo a quien te invitó.`,
        reason:
          'Recibiste este correo porque el equipo de Skooltrak registró tu institución. Si no esperabas esta invitación, ignórala: nadie podrá entrar sin el enlace.',
      };
    },
    en: () => {
      const expires = expiryDate(i.expiresAt, 'en');
      return {
        subject: `You’re invited to manage ${org} on Skooltrak`,
        preheader: `Create your account and set up your school in about 15 minutes. Expires on ${expires}.`,
        heading: `Hi ${i.firstName}, your school now has a place on Skooltrak`,
        paragraphs: [
          h`You’re invited to manage ${bold(org)}. Use the link to create your account and set up your first school: grade levels, study plans, courses and groups. It takes about 15 minutes.`,
        ],
        button: 'Accept invitation',
        box: h`This link is only for you and expires on <strong>${expires}</strong>. If it expires, ask the person who invited you for a new one.`,
        reason:
          'You received this email because the Skooltrak team registered your institution. If you weren’t expecting this invitation, ignore it: no one can get in without the link.',
      };
    },
  });
}

/** better-auth organization plugin: an admin invites someone to the organization. */
export function memberInvitationEmail(i: {
  inviterName: string;
  organizationName: string;
  link: string;
  /** From the invitation; 48 hours when unknown. */
  expiresAt?: Date | null;
  language?: Language;
}): RenderedEmail {
  const expiresAt = i.expiresAt && !Number.isNaN(i.expiresAt.getTime()) ? i.expiresAt : null;
  const org = i.organizationName;
  return localized(i.language, { url: i.link, fallbackLink: true, school: org }, {
    es: () => {
      const expires = expiresAt ? expiryDate(expiresAt, 'es') : null;
      return {
        subject: `${i.inviterName} te invitó a ${org} en Skooltrak`,
        preheader: expires
          ? `Acepta la invitación antes del ${expires}.`
          : `Acepta la invitación en las próximas ${durationText(MEMBER_INVITATION_TTL_MS)}.`,
        heading: `${i.inviterName} te invitó a ${org}`,
        paragraphs: [h`Acepta la invitación para unirte a ${bold(org)} en Skooltrak.`],
        button: 'Aceptar invitación',
        box: expires
          ? h`La invitación vence el <strong>${expires}</strong>. Si vence, pide una nueva a quien te invitó.`
          : h`La invitación vence en <strong>${durationText(MEMBER_INVITATION_TTL_MS)}</strong>. Si vence, pide una nueva a quien te invitó.`,
        reason: `Recibiste este correo porque ${i.inviterName} te invitó desde Skooltrak. Si no conoces a esta persona, ignóralo.`,
      };
    },
    en: () => {
      const expires = expiresAt ? expiryDate(expiresAt, 'en') : null;
      return {
        subject: `${i.inviterName} invited you to ${org} on Skooltrak`,
        preheader: expires
          ? `Accept the invitation before ${expires}.`
          : `Accept the invitation within the next ${durationText(MEMBER_INVITATION_TTL_MS, 'en')}.`,
        heading: `${i.inviterName} invited you to ${org}`,
        paragraphs: [h`Accept the invitation to join ${bold(org)} on Skooltrak.`],
        button: 'Accept invitation',
        box: expires
          ? h`The invitation expires on <strong>${expires}</strong>. If it expires, ask the person who invited you for a new one.`
          : h`The invitation expires in <strong>${durationText(MEMBER_INVITATION_TTL_MS, 'en')}</strong>. If it expires, ask the person who invited you for a new one.`,
        reason: `You received this email because ${i.inviterName} invited you from Skooltrak. If you don’t know this person, ignore it.`,
      };
    },
  });
}

export function resetPasswordEmail(i: { name?: string | null; link: string; language?: Language }): RenderedEmail {
  const first = firstName(i.name);
  const ttl = RESET_PASSWORD_TTL_S * 1000;
  return localized(i.language, { url: i.link, fallbackLink: true }, {
    es: () => ({
      subject: 'Restablece tu contraseña de Skooltrak',
      preheader: `El enlace vence en ${durationText(ttl)}. Si no lo pediste, ignora este correo.`,
      heading: 'Crea una nueva contraseña',
      paragraphs: [
        first
          ? `Hola ${first}, recibimos una solicitud para cambiar la contraseña de tu cuenta.`
          : 'Recibimos una solicitud para cambiar la contraseña de tu cuenta.',
      ],
      button: 'Crear nueva contraseña',
      box: h`El enlace vence en <strong>${durationText(ttl)}</strong> y sirve una sola vez. Si no lo pediste, ignora este correo: tu contraseña no cambia.`,
      reason: 'Recibiste este correo porque alguien pidió restablecer la contraseña de esta cuenta en Skooltrak.',
    }),
    en: () => ({
      subject: 'Reset your Skooltrak password',
      preheader: `The link expires in ${durationText(ttl, 'en')}. If you didn’t ask for it, ignore this email.`,
      heading: 'Create a new password',
      paragraphs: [
        first
          ? `Hi ${first}, we received a request to change your account’s password.`
          : 'We received a request to change your account’s password.',
      ],
      button: 'Create new password',
      box: h`The link expires in <strong>${durationText(ttl, 'en')}</strong> and works only once. If you didn’t ask for it, ignore this email: your password won’t change.`,
      reason: 'You received this email because someone asked to reset the password of this Skooltrak account.',
    }),
  });
}

/** better-auth: a new account confirms its address. */
export function verifyEmailEmail(i: { name?: string | null; link: string; language?: Language }): RenderedEmail {
  const first = firstName(i.name);
  return localized(i.language, { url: i.link, fallbackLink: true }, {
    es: () => ({
      subject: 'Confirma tu correo en Skooltrak',
      preheader: 'Un clic para activar tu cuenta.',
      heading: 'Confirma tu correo',
      paragraphs: [
        `${first ? `Hola ${first}, confirma` : 'Confirma'} que este correo es tuyo para terminar de activar tu cuenta.`,
      ],
      button: 'Confirmar correo',
      reason: 'Si no creaste una cuenta en Skooltrak, ignora este correo.',
    }),
    en: () => ({
      subject: 'Confirm your email on Skooltrak',
      preheader: 'One click to activate your account.',
      heading: 'Confirm your email',
      paragraphs: [
        `${first ? `Hi ${first}, confirm` : 'Confirm'} that this email is yours to finish activating your account.`,
      ],
      button: 'Confirm email',
      reason: 'If you didn’t create a Skooltrak account, ignore this email.',
    }),
  });
}

/** A family member starts self-registration. */
export function signUpVerificationEmail(i: { link: string; language?: Language }): RenderedEmail {
  return localized(i.language, { url: i.link, fallbackLink: true }, {
    es: () => ({
      subject: 'Confirma tu correo para crear tu cuenta',
      preheader: `El enlace vence en ${durationText(SIGNUP_VERIFICATION_TTL_MS)}.`,
      heading: 'Confirma tu correo para seguir',
      paragraphs: ['Empezaste a crear una cuenta en Skooltrak con este correo. Confírmalo para continuar con el registro.'],
      button: 'Confirmar y continuar',
      box: h`El enlace vence en <strong>${durationText(SIGNUP_VERIFICATION_TTL_MS)}</strong>. Si vence, vuelve a empezar el registro y te enviaremos otro.`,
      reason: 'Si no pediste una cuenta en Skooltrak, ignora este correo: no se creará nada.',
    }),
    en: () => ({
      subject: 'Confirm your email to create your account',
      preheader: `The link expires in ${durationText(SIGNUP_VERIFICATION_TTL_MS, 'en')}.`,
      heading: 'Confirm your email to continue',
      paragraphs: ['You started creating a Skooltrak account with this email. Confirm it to continue signing up.'],
      button: 'Confirm and continue',
      box: h`The link expires in <strong>${durationText(SIGNUP_VERIFICATION_TTL_MS, 'en')}</strong>. If it expires, start signing up again and we’ll send you another one.`,
      reason: 'If you didn’t ask for a Skooltrak account, ignore this email: nothing will be created.',
    }),
  });
}

/** Passwordless sign-in. No fallback link: the link signs in, so less of it on screen is better. */
export function magicLinkEmail(i: { name: string; link: string; ttlMs?: number; language?: Language }): RenderedEmail {
  const first = firstName(i.name);
  const ttlMs = i.ttlMs ?? MAGIC_LINK_TTL_MS;
  return localized(i.language, { url: i.link }, {
    es: () => ({
      subject: 'Tu enlace para entrar a Skooltrak',
      preheader: `Sirve una vez y vence en ${durationText(ttlMs)}.`,
      heading: 'Tu enlace para entrar',
      paragraphs: [`Hola ${first}, usa este botón para entrar a Skooltrak sin contraseña.`],
      button: 'Entrar a Skooltrak',
      box: h`Funciona una sola vez y vence en <strong>${durationText(ttlMs)}</strong>. Si no lo pediste, ignora este correo y no lo reenvíes.`,
      reason: 'Recibiste este correo porque alguien pidió entrar a Skooltrak con esta dirección.',
    }),
    en: () => ({
      subject: 'Your link to sign in to Skooltrak',
      preheader: `It works once and expires in ${durationText(ttlMs, 'en')}.`,
      heading: 'Your sign-in link',
      paragraphs: [`Hi ${first}, use this button to sign in to Skooltrak without a password.`],
      button: 'Sign in to Skooltrak',
      box: h`It works only once and expires in <strong>${durationText(ttlMs, 'en')}</strong>. If you didn’t ask for it, ignore this email and don’t forward it.`,
      reason: 'You received this email because someone asked to sign in to Skooltrak with this address.',
    }),
  });
}

/** A guardian asked to delete their account. No button: the app has no web page to keep it from. */
export function accountDeletionRequestedEmail(i: {
  firstName: string;
  dueAt: Date;
  deletedUserName: string;
  language?: Language;
}): RenderedEmail {
  return localized(i.language, {}, {
    es: () => {
      const due = longDate(i.dueAt, 'es');
      return {
        subject: `Tu cuenta de Skooltrak se eliminará el ${due}`,
        preheader: 'Si cambias de opinión, entra antes de esa fecha y elige «Conservar mi cuenta».',
        heading: `Tu cuenta se eliminará el ${due}`,
        paragraphs: [`Hola ${i.firstName}, recibimos tu solicitud y cerramos tu sesión en la app.`],
        details: [
          ['Fecha de eliminación', due],
          ['Se borra', 'Tu acceso y tus datos personales'],
          ['Se queda', 'Los registros del colegio sobre tus hijos'],
          ['Tus mensajes', `En el historial del colegio como «${i.deletedUserName}»`],
        ],
        after: ['¿Cambiaste de opinión? Entra a la app antes de esa fecha y elige «Conservar mi cuenta».'],
        reason: 'Te escribimos porque se pidió eliminar esta cuenta. Si no fuiste tú, entra ahora y conserva tu cuenta.',
      };
    },
    // The button keeps its Spanish name: the mobile app is in Spanish until its own slice.
    en: () => {
      const due = longDate(i.dueAt, 'en');
      return {
        subject: `Your Skooltrak account will be deleted on ${due}`,
        preheader: 'If you change your mind, sign in before that date and choose “Conservar mi cuenta”.',
        heading: `Your account will be deleted on ${due}`,
        paragraphs: [`Hi ${i.firstName}, we received your request and signed you out of the app.`],
        details: [
          ['Deletion date', due],
          ['Deleted', 'Your access and your personal data'],
          ['Kept', 'The school’s records about your children'],
          ['Your messages', `In the school’s history as “${i.deletedUserName}”`],
        ],
        after: ['Changed your mind? Sign in to the app before that date and choose “Conservar mi cuenta” (keep my account).'],
        reason: 'We’re writing because someone asked to delete this account. If it wasn’t you, sign in now and keep your account.',
      };
    },
  });
}

export function accountDeletedEmail(i: { firstName: string; language?: Language }): RenderedEmail {
  return localized(i.language, {}, {
    es: () => ({
      subject: 'Eliminamos tu cuenta de Skooltrak',
      preheader: 'Ya no puedes iniciar sesión con ella.',
      heading: 'Eliminamos tu cuenta',
      paragraphs: [
        `Hola ${i.firstName}, eliminamos tu cuenta de Skooltrak, como pediste. Ya no puedes iniciar sesión con ella.`,
        'Los registros que el colegio tiene sobre tus hijos no cambian. Si necesitas una cuenta de nuevo, pídesela al colegio.',
      ],
      reason: 'Este es el último correo que enviaremos a esta cuenta.',
    }),
    en: () => ({
      subject: 'We deleted your Skooltrak account',
      preheader: 'You can no longer sign in with it.',
      heading: 'We deleted your account',
      paragraphs: [
        `Hi ${i.firstName}, we deleted your Skooltrak account, as you asked. You can no longer sign in with it.`,
        'The school’s records about your children don’t change. If you need an account again, ask the school for one.',
      ],
      reason: 'This is the last email we’ll send to this account.',
    }),
  });
}
