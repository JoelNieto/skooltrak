import { bold, firstName, h } from './html';
import { renderEmail, RenderedEmail } from './render-email';

/** How long each emailed link works. The same constants issue the tokens, so the email never lies. */
export const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;
export const SIGNUP_VERIFICATION_TTL_MS = 60 * 60 * 1000;
export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
/** better-auth's default (`resetPasswordTokenExpiresIn`), set explicitly in `better-auth.ts`. */
export const RESET_PASSWORD_TTL_S = 60 * 60;
/** Member invitations expire after 48 hours unless the invitation says otherwise (better-auth default). */
export const MEMBER_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

/** "24 horas", "1 hora", "15 minutos". */
export function durationText(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  }
  return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
}

const expiryDate = (d: Date) =>
  new Intl.DateTimeFormat('es-PA', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
const longDate = (d: Date) =>
  new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Panama' }).format(d);

/** An invited teacher, student or staff member sets their password. */
export function welcomeEmail(i: {
  name: string;
  roleLabel: string;
  organizationName: string;
  link: string;
}): RenderedEmail {
  return renderEmail({
    subject: `Configura tu cuenta en ${i.organizationName}`,
    preheader: `Crea tu contraseña para entrar. El enlace vence en ${durationText(INVITATION_TTL_MS)}.`,
    heading: `Hola ${firstName(i.name)}, ya tienes cuenta en ${i.organizationName}`,
    paragraphs: [
      h`${bold(i.organizationName)} creó tu cuenta de ${i.roleLabel} en Skooltrak. Ahí tendrás tus cursos, mensajes y el calendario de la escuela.`,
      'Para entrar, crea tu contraseña:',
    ],
    cta: { label: 'Crear mi contraseña', url: i.link },
    box: h`El enlace es personal y vence en <strong>${durationText(INVITATION_TTL_MS)}</strong>. Si vence, podrás pedir otro desde la misma página.`,
    fallbackLink: true,
    school: i.organizationName,
    reason: `Recibiste este correo porque ${i.organizationName} te registró en Skooltrak. Si no esperabas esta cuenta, ignóralo o avisa a la escuela.`,
  });
}

/** Skooltrak staff invite a school's first administrator. */
export function organizationInvitationEmail(i: {
  firstName: string;
  organizationName: string;
  link: string;
  expiresAt: Date;
}): RenderedEmail {
  const expires = expiryDate(i.expiresAt);
  return renderEmail({
    subject: `Te invitamos a administrar ${i.organizationName} en Skooltrak`,
    preheader: `Crea tu acceso y configura tu escuela en unos 15 minutos. Vence el ${expires}.`,
    heading: `Hola ${i.firstName}, tu escuela ya tiene un lugar en Skooltrak`,
    paragraphs: [
      h`Te invitamos a administrar ${bold(i.organizationName)}. Con el enlace crearás tu acceso y configurarás tu primera escuela: grados, planes de estudio, cursos y grupos. Toma unos 15 minutos.`,
    ],
    cta: { label: 'Aceptar invitación', url: i.link },
    box: h`El enlace es personal y vence el <strong>${expires}</strong>. Si vence, pide uno nuevo a quien te invitó.`,
    fallbackLink: true,
    reason:
      'Recibiste este correo porque el equipo de Skooltrak registró tu institución. Si no esperabas esta invitación, ignórala: nadie podrá entrar sin el enlace.',
  });
}

/** better-auth organization plugin: an admin invites someone to the organization. */
export function memberInvitationEmail(i: {
  inviterName: string;
  organizationName: string;
  link: string;
  /** From the invitation; 48 hours when unknown. */
  expiresAt?: Date | null;
}): RenderedEmail {
  const expires = i.expiresAt && !Number.isNaN(i.expiresAt.getTime()) ? expiryDate(i.expiresAt) : null;
  return renderEmail({
    subject: `${i.inviterName} te invitó a ${i.organizationName} en Skooltrak`,
    preheader: expires
      ? `Acepta la invitación antes del ${expires}.`
      : `Acepta la invitación en las próximas ${durationText(MEMBER_INVITATION_TTL_MS)}.`,
    heading: `${i.inviterName} te invitó a ${i.organizationName}`,
    paragraphs: [h`Acepta la invitación para unirte a ${bold(i.organizationName)} en Skooltrak.`],
    cta: { label: 'Aceptar invitación', url: i.link },
    box: expires
      ? h`La invitación vence el <strong>${expires}</strong>. Si vence, pide una nueva a quien te invitó.`
      : h`La invitación vence en <strong>${durationText(MEMBER_INVITATION_TTL_MS)}</strong>. Si vence, pide una nueva a quien te invitó.`,
    fallbackLink: true,
    school: i.organizationName,
    reason: `Recibiste este correo porque ${i.inviterName} te invitó desde Skooltrak. Si no conoces a esta persona, ignóralo.`,
  });
}

export function resetPasswordEmail(i: { name?: string | null; link: string }): RenderedEmail {
  const first = firstName(i.name);
  return renderEmail({
    subject: 'Restablece tu contraseña de Skooltrak',
    preheader: `El enlace vence en ${durationText(RESET_PASSWORD_TTL_S * 1000)}. Si no lo pediste, ignora este correo.`,
    heading: 'Crea una nueva contraseña',
    paragraphs: [
      first
        ? `Hola ${first}, recibimos una solicitud para cambiar la contraseña de tu cuenta.`
        : 'Recibimos una solicitud para cambiar la contraseña de tu cuenta.',
    ],
    cta: { label: 'Crear nueva contraseña', url: i.link },
    box: h`El enlace vence en <strong>${durationText(RESET_PASSWORD_TTL_S * 1000)}</strong> y sirve una sola vez. Si no lo pediste, ignora este correo: tu contraseña no cambia.`,
    fallbackLink: true,
    reason: 'Recibiste este correo porque alguien pidió restablecer la contraseña de esta cuenta en Skooltrak.',
  });
}

/** better-auth: a new account confirms its address. */
export function verifyEmailEmail(i: { name?: string | null; link: string }): RenderedEmail {
  const first = firstName(i.name);
  return renderEmail({
    subject: 'Confirma tu correo en Skooltrak',
    preheader: 'Un clic para activar tu cuenta.',
    heading: 'Confirma tu correo',
    paragraphs: [
      `${first ? `Hola ${first}, confirma` : 'Confirma'} que este correo es tuyo para terminar de activar tu cuenta.`,
    ],
    cta: { label: 'Confirmar correo', url: i.link },
    fallbackLink: true,
    reason: 'Si no creaste una cuenta en Skooltrak, ignora este correo.',
  });
}

/** A family member starts self-registration. */
export function signUpVerificationEmail(i: { link: string }): RenderedEmail {
  return renderEmail({
    subject: 'Confirma tu correo para crear tu cuenta',
    preheader: `El enlace vence en ${durationText(SIGNUP_VERIFICATION_TTL_MS)}.`,
    heading: 'Confirma tu correo para seguir',
    paragraphs: ['Empezaste a crear una cuenta en Skooltrak con este correo. Confírmalo para continuar con el registro.'],
    cta: { label: 'Confirmar y continuar', url: i.link },
    box: h`El enlace vence en <strong>${durationText(SIGNUP_VERIFICATION_TTL_MS)}</strong>. Si vence, vuelve a empezar el registro y te enviaremos otro.`,
    fallbackLink: true,
    reason: 'Si no pediste una cuenta en Skooltrak, ignora este correo: no se creará nada.',
  });
}

/** Passwordless sign-in. No fallback link: the link signs in, so less of it on screen is better. */
export function magicLinkEmail(i: { name: string; link: string; ttlMs?: number }): RenderedEmail {
  const ttl = durationText(i.ttlMs ?? MAGIC_LINK_TTL_MS);
  return renderEmail({
    subject: 'Tu enlace para entrar a Skooltrak',
    preheader: `Sirve una vez y vence en ${ttl}.`,
    heading: 'Tu enlace para entrar',
    paragraphs: [`Hola ${firstName(i.name)}, usa este botón para entrar a Skooltrak sin contraseña.`],
    cta: { label: 'Entrar a Skooltrak', url: i.link },
    box: h`Funciona una sola vez y vence en <strong>${ttl}</strong>. Si no lo pediste, ignora este correo y no lo reenvíes.`,
    reason: 'Recibiste este correo porque alguien pidió entrar a Skooltrak con esta dirección.',
  });
}

/** A grade was published; to the student and each guardian. The score itself stays in the app. */
export function gradePublishedEmail(i: {
  studentName: string;
  courseName: string;
  gradeTitle: string;
  link: string;
  schoolName?: string | null;
}): RenderedEmail {
  const first = firstName(i.studentName);
  return renderEmail({
    subject: `Nueva calificación de ${first} en ${i.courseName}`,
    preheader: `${i.gradeTitle}. Ábrela en Skooltrak para ver el detalle.`,
    badge: 'Nueva calificación',
    heading: `Hay una nueva calificación de ${first}`,
    paragraphs: ['La docente publicó una calificación. El detalle está en Skooltrak.'],
    details: [
      ['Estudiante', i.studentName],
      ['Curso', i.courseName],
      ['Evaluación', i.gradeTitle],
    ],
    cta: { label: 'Ver calificación', url: i.link },
    school: i.schoolName,
    reason: i.schoolName
      ? `Recibiste este correo porque eres familiar o estudiante en ${i.schoolName}.`
      : 'Recibiste este correo porque eres familiar o estudiante en esta escuela.',
  });
}

/** One reminder to confirm reading a channel post. */
export function confirmationReminderEmail(i: {
  name: string;
  channel: string;
  when: string;
  url: string;
  schoolName?: string | null;
}): RenderedEmail {
  return renderEmail({
    subject: `Confirma la lectura en «${i.channel}»`,
    preheader: `Una publicación del ${i.when} espera tu confirmación.`,
    heading: 'Tienes una lectura por confirmar',
    paragraphs: [
      h`Hola ${firstName(i.name)}, en el canal ${bold(`«${i.channel}»`)} hay una publicación del ${i.when} que pide confirmar que la leíste.`,
    ],
    cta: { label: 'Abrir el canal', url: i.url },
    school: i.schoolName,
    reason: 'Es el único recordatorio que recibirás sobre esta publicación.',
  });
}

/** A guardian asked to delete their account. No button: the app has no web page to keep it from. */
export function accountDeletionRequestedEmail(i: {
  firstName: string;
  dueAt: Date;
  deletedUserName: string;
}): RenderedEmail {
  const due = longDate(i.dueAt);
  return renderEmail({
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
  });
}

export function accountDeletedEmail(i: { firstName: string }): RenderedEmail {
  return renderEmail({
    subject: 'Eliminamos tu cuenta de Skooltrak',
    preheader: 'Ya no puedes iniciar sesión con ella.',
    heading: 'Eliminamos tu cuenta',
    paragraphs: [
      `Hola ${i.firstName}, eliminamos tu cuenta de Skooltrak, como pediste. Ya no puedes iniciar sesión con ella.`,
      'Los registros que el colegio tiene sobre tus hijos no cambian. Si necesitas una cuenta de nuevo, pídesela al colegio.',
    ],
    reason: 'Este es el último correo que enviaremos a esta cuenta.',
  });
}

/** STO-001-S04: the buyer's order is ready, with the pickup code. */
export function storeOrderReadyEmail(i: {
  buyerName: string;
  orderNumber: string;
  storeName: string;
  /** "Biblioteca · 7:30 a 9:00", or null when the store has no place set. */
  pickup: string | null;
  pickupCode: string;
  /** STO-001-S08: a classroom order goes to the child's class; the email has no pickup code. */
  classroom?: { child: string; group: string | null };
  link: string;
  schoolName?: string | null;
}): RenderedEmail {
  if (i.classroom) {
    const { child, group } = i.classroom;
    return renderEmail({
      subject: `El pedido ${i.orderNumber} de ${child} va a su salón`,
      preheader: `Lo entregamos en su salón${group ? ` (${group})` : ''}.`,
      badge: 'Pedido listo',
      heading: `El pedido ${i.orderNumber} va a su salón`,
      paragraphs: [
        `Hola ${firstName(i.buyerName)}, el pedido de ${child} en ${i.storeName} ya está listo y va a su salón${group ? ` (${group})` : ''}. No necesitas retirarlo.`,
      ],
      details: [
        ['Pedido', i.orderNumber],
        ['Para', child],
        ['Entrega', group ? `En su salón · ${group}` : 'En su salón'],
      ],
      cta: { label: 'Ver mi pedido', url: i.link },
      school: i.schoolName,
      reason: `Recibiste este correo porque hiciste un pedido en ${i.storeName}.`,
    });
  }
  return renderEmail({
    subject: `Tu pedido ${i.orderNumber} está listo`,
    preheader: `Código de retiro: ${i.pickupCode}.`,
    badge: 'Pedido listo',
    heading: `Tu pedido ${i.orderNumber} está listo`,
    paragraphs: [
      `Hola ${firstName(i.buyerName)}, tu pedido en ${i.storeName} ya se puede retirar. Muestra el código de retiro en la tienda.`,
    ],
    details: [
      ['Pedido', i.orderNumber],
      ['Código de retiro', i.pickupCode],
      ['Retiro', i.pickup ?? 'En la tienda'],
    ],
    cta: { label: 'Ver mi pedido', url: i.link },
    school: i.schoolName,
    reason: `Recibiste este correo porque hiciste un pedido en ${i.storeName}.`,
  });
}

/** STO-001-S04: the school cancelled the buyer's order; the reason is the manager's. */
export function storeOrderCancelledEmail(i: {
  buyerName: string;
  orderNumber: string;
  storeName: string;
  reason: string;
  link: string;
  schoolName?: string | null;
}): RenderedEmail {
  return renderEmail({
    subject: `Pedido ${i.orderNumber} cancelado`,
    preheader: `Motivo: ${i.reason}`,
    badge: 'Pedido cancelado',
    heading: `Cancelamos tu pedido ${i.orderNumber}`,
    paragraphs: [
      `Hola ${firstName(i.buyerName)}, ${i.storeName} canceló tu pedido. Los artículos volvieron al inventario de la tienda.`,
    ],
    details: [
      ['Pedido', i.orderNumber],
      ['Motivo', i.reason],
    ],
    cta: { label: 'Ver mi pedido', url: i.link },
    school: i.schoolName,
    reason: `Recibiste este correo porque hiciste un pedido en ${i.storeName}.`,
  });
}

/** STO-001-S20 FR .22: the codes of the tickets the buyer just got, printed large. */
export function storeTicketsEmail(i: {
  buyerName: string;
  orderNumber: string;
  storeName: string;
  /** The product name, or the names joined for an order with several. */
  productName: string;
  /** "sábado, 20 de diciembre de 2026, 7:00 p. m.", or null when the event has no date. */
  eventDate: string | null;
  codes: string[];
  link: string;
  schoolName?: string | null;
}): RenderedEmail {
  return renderEmail({
    subject: `Tus entradas de ${i.productName}`,
    preheader: `${i.codes.length === 1 ? 'Tu código' : 'Tus códigos'}: ${i.codes.join(', ')}.`,
    badge: 'Entradas listas',
    heading: `Tus entradas de ${i.productName}`,
    paragraphs: [
      `Hola ${firstName(i.buyerName)}, estos son los códigos de tu pedido ${i.orderNumber} en ${i.storeName}. Muéstralos en el evento.`,
    ],
    details: [
      ['Pedido', i.orderNumber],
      ...(i.eventDate ? ([['Evento', i.eventDate]] as [string, string][]) : []),
    ],
    codes: i.codes.map((code) => ({ code })),
    cta: { label: 'Ver mi pedido', url: i.link },
    school: i.schoolName,
    reason: `Recibiste este correo porque hiciste un pedido en ${i.storeName}.`,
  });
}

/** STO-001-S20 BR .10, .17: the school cancelled a ticket order; its codes no longer work. */
export function storeTicketsVoidedEmail(i: {
  buyerName: string;
  orderNumber: string;
  storeName: string;
  productName: string;
  reason: string;
  /** "Devolvemos $10.00 a la tarjeta." and its siblings. */
  refund: string;
  codes: string[];
  link: string;
  schoolName?: string | null;
}): RenderedEmail {
  return renderEmail({
    subject: `Entradas anuladas · Pedido ${i.orderNumber}`,
    preheader: `Estos códigos ya no son válidos. Motivo: ${i.reason}`,
    badge: 'Entradas anuladas',
    heading: `Anulamos tus entradas de ${i.productName}`,
    paragraphs: [
      `Hola ${firstName(i.buyerName)}, ${i.storeName} canceló tu pedido ${i.orderNumber}. Estos códigos ya no son válidos.`,
    ],
    details: [
      ['Pedido', i.orderNumber],
      ['Producto', i.productName],
      ['Motivo', i.reason],
      ['Reembolso', i.refund],
    ],
    codes: i.codes.map((code) => ({ code, voided: true })),
    cta: { label: 'Ver mi pedido', url: i.link },
    school: i.schoolName,
    reason: `Recibiste este correo porque hiciste un pedido en ${i.storeName}.`,
  });
}

/** STO-001-S07 BR .6: the paused store a subscriber asked about is open again. */
export function storeReopenedEmail(i: {
  buyerName: string;
  storeName: string;
  link: string;
  schoolName?: string | null;
}): RenderedEmail {
  return renderEmail({
    subject: `La tienda ${i.storeName} ya abrió`,
    preheader: 'Ya puedes hacer tu pedido.',
    badge: 'Tienda abierta',
    heading: `La tienda ${i.storeName} ya abrió`,
    paragraphs: [`Hola ${firstName(i.buyerName)}, ${i.storeName} ya está abierta. Ya puedes hacer tu pedido.`],
    cta: { label: 'Ir a la tienda', url: i.link },
    school: i.schoolName,
    reason: `Recibiste este correo porque pediste que te avisáramos cuando ${i.storeName} abriera. Es el único aviso: no volveremos a escribirte por esto.`,
  });
}
