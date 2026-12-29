import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared', () => ({ appBaseUrl: () => 'https://app.skooltrak.test' }));

import type { Language } from '../language/language';
import { escapeHtml } from './html';
import {
  accountDeletedEmail,
  accountDeletionRequestedEmail,
  durationText,
  magicLinkEmail,
  memberInvitationEmail,
  organizationInvitationEmail,
  resetPasswordEmail,
  signUpVerificationEmail,
  verifyEmailEmail,
  welcomeEmail,
} from './templates';
import type { RenderedEmail } from './render-email';

const LINK = 'https://app.skooltrak.test/page?token=abc';
/** What a school typed: HTML characters, an accent and Spanish words that must stay as they are (BR-LOC-001.8). */
const ORG = 'Colegio <San> "Andrés" & Co';
/** 02:00 UTC on the 28th is still the 27th in Panama. */
const EXPIRES = new Date('2026-12-28T02:00:00Z');
const DUE = new Date('2027-01-09T02:00:00Z');

interface Expected {
  subject: string;
  preheader: string;
  heading: string;
  button?: string;
  /** As plain text. */
  box?: string;
  reason: string;
  /** Other sentences and values of the body. */
  body: string[];
}

interface Case {
  render: (language: Language) => RenderedEmail;
  es: Expected;
  en: Expected;
}

const invitation = { inviterName: 'Ana <b>', organizationName: ORG, link: LINK };

const cases: Record<string, Case> = {
  welcome: {
    render: (language) => welcomeEmail({ name: 'María Fernanda', role: 'teacher', organizationName: ORG, link: LINK, language }),
    es: {
      subject: `Configura tu cuenta en ${ORG}`,
      preheader: 'Crea tu contraseña para entrar. El enlace vence en 24 horas.',
      heading: `Hola María, ya tienes cuenta en ${ORG}`,
      button: 'Crear mi contraseña',
      box: 'El enlace es personal y vence en 24 horas. Si vence, podrás pedir otro desde la misma página.',
      reason: `Recibiste este correo porque ${ORG} te registró en Skooltrak.`,
      body: [`${ORG} creó tu cuenta de docente en Skooltrak.`, 'Para entrar, crea tu contraseña:'],
    },
    en: {
      subject: `Set up your account at ${ORG}`,
      preheader: 'Create your password to sign in. The link expires in 24 hours.',
      heading: `Hi María, you now have an account at ${ORG}`,
      button: 'Create my password',
      box: 'This link is only for you and expires in 24 hours. If it expires, you can request another one from the same page.',
      reason: `You received this email because ${ORG} registered you on Skooltrak. If you weren’t expecting this account, ignore it or let the school know.`,
      body: [
        `${ORG} created your teacher account on Skooltrak. You’ll find your courses, messages and the school calendar there.`,
        'To sign in, create your password:',
      ],
    },
  },
  'organization invitation': {
    render: (language) =>
      organizationInvitationEmail({ firstName: 'Ana', organizationName: ORG, link: LINK, expiresAt: EXPIRES, language }),
    es: {
      subject: `Te invitamos a administrar ${ORG} en Skooltrak`,
      preheader: 'Crea tu acceso y configura tu escuela en unos 15 minutos. Vence el domingo, 27 de diciembre.',
      heading: 'Hola Ana, tu escuela ya tiene un lugar en Skooltrak',
      button: 'Aceptar invitación',
      box: 'El enlace es personal y vence el domingo, 27 de diciembre.',
      reason: 'Recibiste este correo porque el equipo de Skooltrak registró tu institución.',
      body: [`Te invitamos a administrar ${ORG}.`],
    },
    en: {
      subject: `You’re invited to manage ${ORG} on Skooltrak`,
      preheader: 'Create your account and set up your school in about 15 minutes. Expires on Sunday, December 27.',
      heading: 'Hi Ana, your school now has a place on Skooltrak',
      button: 'Accept invitation',
      box: 'This link is only for you and expires on Sunday, December 27. If it expires, ask the person who invited you for a new one.',
      reason:
        'You received this email because the Skooltrak team registered your institution. If you weren’t expecting this invitation, ignore it: no one can get in without the link.',
      body: [
        `You’re invited to manage ${ORG}. Use the link to create your account and set up your first school: grade levels, study plans, courses and groups. It takes about 15 minutes.`,
      ],
    },
  },
  'member invitation with a date': {
    render: (language) => memberInvitationEmail({ ...invitation, expiresAt: EXPIRES, language }),
    es: {
      subject: `Ana <b> te invitó a ${ORG} en Skooltrak`,
      preheader: 'Acepta la invitación antes del domingo, 27 de diciembre.',
      heading: `Ana <b> te invitó a ${ORG}`,
      button: 'Aceptar invitación',
      box: 'La invitación vence el domingo, 27 de diciembre.',
      reason: 'Recibiste este correo porque Ana <b> te invitó desde Skooltrak.',
      body: [`Acepta la invitación para unirte a ${ORG} en Skooltrak.`],
    },
    en: {
      subject: `Ana <b> invited you to ${ORG} on Skooltrak`,
      preheader: 'Accept the invitation before Sunday, December 27.',
      heading: `Ana <b> invited you to ${ORG}`,
      button: 'Accept invitation',
      box: 'The invitation expires on Sunday, December 27. If it expires, ask the person who invited you for a new one.',
      reason: 'You received this email because Ana <b> invited you from Skooltrak. If you don’t know this person, ignore it.',
      body: [`Accept the invitation to join ${ORG} on Skooltrak.`],
    },
  },
  'member invitation without a date': {
    render: (language) => memberInvitationEmail({ ...invitation, language }),
    es: {
      subject: `Ana <b> te invitó a ${ORG} en Skooltrak`,
      preheader: 'Acepta la invitación en las próximas 48 horas.',
      heading: `Ana <b> te invitó a ${ORG}`,
      button: 'Aceptar invitación',
      box: 'La invitación vence en 48 horas.',
      reason: 'Recibiste este correo porque Ana <b> te invitó desde Skooltrak.',
      body: [],
    },
    en: {
      subject: `Ana <b> invited you to ${ORG} on Skooltrak`,
      preheader: 'Accept the invitation within the next 48 hours.',
      heading: `Ana <b> invited you to ${ORG}`,
      button: 'Accept invitation',
      box: 'The invitation expires in 48 hours. If it expires, ask the person who invited you for a new one.',
      reason: 'You received this email because Ana <b> invited you from Skooltrak.',
      body: [],
    },
  },
  'reset password': {
    render: (language) => resetPasswordEmail({ name: 'Pedro Pérez', link: LINK, language }),
    es: {
      subject: 'Restablece tu contraseña de Skooltrak',
      preheader: 'El enlace vence en 1 hora. Si no lo pediste, ignora este correo.',
      heading: 'Crea una nueva contraseña',
      button: 'Crear nueva contraseña',
      box: 'El enlace vence en 1 hora y sirve una sola vez.',
      reason: 'Recibiste este correo porque alguien pidió restablecer la contraseña de esta cuenta en Skooltrak.',
      body: ['Hola Pedro, recibimos una solicitud para cambiar la contraseña de tu cuenta.'],
    },
    en: {
      subject: 'Reset your Skooltrak password',
      preheader: 'The link expires in 1 hour. If you didn’t ask for it, ignore this email.',
      heading: 'Create a new password',
      button: 'Create new password',
      box: 'The link expires in 1 hour and works only once. If you didn’t ask for it, ignore this email: your password won’t change.',
      reason: 'You received this email because someone asked to reset the password of this Skooltrak account.',
      body: ['Hi Pedro, we received a request to change your account’s password.'],
    },
  },
  'verify email': {
    render: (language) => verifyEmailEmail({ name: 'Pedro Pérez', link: LINK, language }),
    es: {
      subject: 'Confirma tu correo en Skooltrak',
      preheader: 'Un clic para activar tu cuenta.',
      heading: 'Confirma tu correo',
      button: 'Confirmar correo',
      reason: 'Si no creaste una cuenta en Skooltrak, ignora este correo.',
      body: ['Hola Pedro, confirma que este correo es tuyo para terminar de activar tu cuenta.'],
    },
    en: {
      subject: 'Confirm your email on Skooltrak',
      preheader: 'One click to activate your account.',
      heading: 'Confirm your email',
      button: 'Confirm email',
      reason: 'If you didn’t create a Skooltrak account, ignore this email.',
      body: ['Hi Pedro, confirm that this email is yours to finish activating your account.'],
    },
  },
  'sign-up': {
    render: (language) => signUpVerificationEmail({ link: LINK, language }),
    es: {
      subject: 'Confirma tu correo para crear tu cuenta',
      preheader: 'El enlace vence en 1 hora.',
      heading: 'Confirma tu correo para seguir',
      button: 'Confirmar y continuar',
      box: 'El enlace vence en 1 hora. Si vence, vuelve a empezar el registro y te enviaremos otro.',
      reason: 'Si no pediste una cuenta en Skooltrak, ignora este correo: no se creará nada.',
      body: ['Empezaste a crear una cuenta en Skooltrak con este correo.'],
    },
    en: {
      subject: 'Confirm your email to create your account',
      preheader: 'The link expires in 1 hour.',
      heading: 'Confirm your email to continue',
      button: 'Confirm and continue',
      box: 'The link expires in 1 hour. If it expires, start signing up again and we’ll send you another one.',
      reason: 'If you didn’t ask for a Skooltrak account, ignore this email: nothing will be created.',
      body: ['You started creating a Skooltrak account with this email. Confirm it to continue signing up.'],
    },
  },
  'magic link': {
    render: (language) => magicLinkEmail({ name: 'Ana Torres', link: LINK, language }),
    es: {
      subject: 'Tu enlace para entrar a Skooltrak',
      preheader: 'Sirve una vez y vence en 15 minutos.',
      heading: 'Tu enlace para entrar',
      button: 'Entrar a Skooltrak',
      box: 'Funciona una sola vez y vence en 15 minutos.',
      reason: 'Recibiste este correo porque alguien pidió entrar a Skooltrak con esta dirección.',
      body: ['Hola Ana, usa este botón para entrar a Skooltrak sin contraseña.'],
    },
    en: {
      subject: 'Your link to sign in to Skooltrak',
      preheader: 'It works once and expires in 15 minutes.',
      heading: 'Your sign-in link',
      button: 'Sign in to Skooltrak',
      box: 'It works only once and expires in 15 minutes. If you didn’t ask for it, ignore this email and don’t forward it.',
      reason: 'You received this email because someone asked to sign in to Skooltrak with this address.',
      body: ['Hi Ana, use this button to sign in to Skooltrak without a password.'],
    },
  },
  'deletion requested': {
    render: (language) =>
      accountDeletionRequestedEmail({ firstName: 'María', dueAt: DUE, deletedUserName: 'Usuario eliminado', language }),
    es: {
      subject: 'Tu cuenta de Skooltrak se eliminará el 8 de enero de 2027',
      preheader: 'Si cambias de opinión, entra antes de esa fecha y elige «Conservar mi cuenta».',
      heading: 'Tu cuenta se eliminará el 8 de enero de 2027',
      reason: 'Te escribimos porque se pidió eliminar esta cuenta.',
      body: [
        'Hola María, recibimos tu solicitud y cerramos tu sesión en la app.',
        'Fecha de eliminación',
        '8 de enero de 2027',
        'En el historial del colegio como «Usuario eliminado»',
        '¿Cambiaste de opinión?',
      ],
    },
    en: {
      subject: 'Your Skooltrak account will be deleted on January 8, 2027',
      preheader: 'If you change your mind, sign in before that date and choose “Conservar mi cuenta”.',
      heading: 'Your account will be deleted on January 8, 2027',
      reason: 'We’re writing because someone asked to delete this account. If it wasn’t you, sign in now and keep your account.',
      body: [
        'Hi María, we received your request and signed you out of the app.',
        'Deletion date',
        'January 8, 2027',
        'Deleted',
        'Your access and your personal data',
        'Kept',
        'The school’s records about your children',
        'Your messages',
        'In the school’s history as “Usuario eliminado”',
        'Changed your mind? Sign in to the app before that date and choose “Conservar mi cuenta” (keep my account).',
      ],
    },
  },
  'account deleted': {
    render: (language) => accountDeletedEmail({ firstName: 'María', language }),
    es: {
      subject: 'Eliminamos tu cuenta de Skooltrak',
      preheader: 'Ya no puedes iniciar sesión con ella.',
      heading: 'Eliminamos tu cuenta',
      reason: 'Este es el último correo que enviaremos a esta cuenta.',
      body: ['Hola María, eliminamos tu cuenta de Skooltrak, como pediste.'],
    },
    en: {
      subject: 'We deleted your Skooltrak account',
      preheader: 'You can no longer sign in with it.',
      heading: 'We deleted your account',
      reason: 'This is the last email we’ll send to this account.',
      body: [
        'Hi María, we deleted your Skooltrak account, as you asked. You can no longer sign in with it.',
        'The school’s records about your children don’t change. If you need an account again, ask the school for one.',
      ],
    },
  },
};

/** The text of the HTML's body, with the inline tags of a sentence removed. */
const readable = (html: string) => html.replace(/<\/?(strong|a)\b[^>]*>/g, '');

describe.each(Object.entries(cases))('@FR-LOC-001.11 %s', (_name, c) => {
  it.each(['es', 'en'] as const)('in %s', (language) => {
    const expected = c[language];
    const mail = c.render(language);
    const html = readable(mail.html);

    expect(mail.subject).toBe(expected.subject);
    expect(mail.html).toContain(`<html lang="${language}"`);
    expect(mail.html).toContain(`<title>${escapeHtml(expected.subject)}</title>`);
    expect(mail.html).toContain(`>${escapeHtml(expected.preheader)}&#8199;`);
    expect(html).toContain(`>${escapeHtml(expected.heading)}</h1>`);
    expect(mail.text.startsWith(`${expected.heading}\n`)).toBe(true);
    for (const sentence of [...expected.body, expected.reason, ...(expected.box ? [expected.box] : [])]) {
      expect(html).toContain(escapeHtml(sentence));
      expect(mail.text).toContain(sentence);
    }
    if (expected.button) {
      expect(mail.html).toContain(`>${escapeHtml(expected.button)}</a>`);
      expect(mail.text).toContain(`${expected.button}: ${LINK}`);
    } else {
      expect(mail.html).not.toContain('class="btn-a"');
    }
    // Nothing typed reaches the HTML as markup.
    expect(mail.html).not.toContain('<San>');
    expect(mail.html).not.toContain('<b>');

    const other = c[language === 'es' ? 'en' : 'es'];
    for (const foreign of [other.subject, other.heading, other.reason]) expect(mail.text).not.toContain(foreign);
  });
});

describe('@BR-LOC-001.7 durations and roles', () => {
  it.each([
    [24 * 60 * 60_000, '24 horas', '24 hours'],
    [60 * 60_000, '1 hora', '1 hour'],
    [15 * 60_000, '15 minutos', '15 minutes'],
    [60_000, '1 minuto', '1 minute'],
    [90 * 60_000, '90 minutos', '90 minutes'],
  ])('%i ms', (ms, es, en) => {
    expect(durationText(ms)).toBe(es);
    expect(durationText(ms, 'en')).toBe(en);
  });

  it.each([
    ['teacher', 'docente'],
    ['student', 'estudiante'],
    ['staff', 'personal administrativo'],
  ] as const)('names the %s role', (role, es) => {
    const input = { name: 'Ana', organizationName: 'Colegio', link: LINK, role };
    expect(welcomeEmail(input).text).toContain(`tu cuenta de ${es} en Skooltrak`);
    expect(welcomeEmail({ ...input, language: 'en' }).text).toContain(`your ${role} account on Skooltrak`);
  });

  it('works without a name', () => {
    expect(resetPasswordEmail({ name: '', link: LINK, language: 'en' }).text).toContain('\nWe received a request to change');
    expect(verifyEmailEmail({ link: LINK, language: 'en' }).text).toContain('\nConfirm that this email is yours');
  });
});
