import { bold, firstName, h } from './html';
import { renderEmail, RenderedEmail } from './render-email';

/** The account and invitation emails, in the recipient's language (LOC-001-S07). The ones below are Spanish. */
export * from './account-emails';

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
