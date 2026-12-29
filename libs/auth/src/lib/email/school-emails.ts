import { formatsFor } from '@/shared/formats';
import { NotificationRefund, refundText } from '@/shared/notification-texts';
import type { Language } from '../language/language';
import { bold, firstName, h } from './html';
import { localized } from './localized';
import type { RenderedEmail } from './render-email';

/** BR-LOC-001.7: posts are dated on Panama's clock, and so is an event of a school with no zone. */
const PANAMA = 'America/Panama';

/** A store without a name. */
const STORE = { es: 'la tienda', en: 'the store' } satisfies Record<Language, string>;

/** "domingo, 20 de diciembre de 2026, 7:00 p. m." / "Sunday, December 20, 2026, 7:00 PM" */
function eventWhen(at: Date, timeZone: string | null | undefined, language: Language): string {
  const formats = formatsFor(language);
  const zone = { timeZone: timeZone || PANAMA };
  return `${formats.fullDate(at, zone)}, ${formats.time(at, zone)}`;
}

/** A grade was published; to the student and each guardian. The score itself stays in the app. */
export function gradePublishedEmail(i: {
  studentName: string;
  courseName: string;
  gradeTitle: string;
  link: string;
  schoolName?: string | null;
  language: Language;
}): RenderedEmail {
  const first = firstName(i.studentName);
  return localized(i.language, { url: i.link, school: i.schoolName }, {
    es: () => ({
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
      button: 'Ver calificación',
      reason: i.schoolName
        ? `Recibiste este correo porque eres familiar o estudiante en ${i.schoolName}.`
        : 'Recibiste este correo porque eres familiar o estudiante en esta escuela.',
    }),
    en: () => ({
      subject: `New grade for ${first} in ${i.courseName}`,
      preheader: `${i.gradeTitle}. Open it in Skooltrak to see the details.`,
      badge: 'New grade',
      heading: `${first} has a new grade`,
      paragraphs: ['The teacher published a grade. You’ll find the details in Skooltrak.'],
      details: [
        ['Student', i.studentName],
        ['Course', i.courseName],
        ['Assessment', i.gradeTitle],
      ],
      button: 'View grade',
      reason: i.schoolName
        ? `You received this email because you’re a student or a family member at ${i.schoolName}.`
        : 'You received this email because you’re a student or a family member at this school.',
    }),
  });
}

/** One reminder to confirm reading a channel post. */
export function confirmationReminderEmail(i: {
  name: string;
  channel: string;
  publishedAt: Date;
  url: string;
  schoolName?: string | null;
  language: Language;
}): RenderedEmail {
  const first = firstName(i.name);
  const when = formatsFor(i.language).longDate(i.publishedAt, { timeZone: PANAMA });
  return localized(i.language, { url: i.url, school: i.schoolName }, {
    es: () => ({
      subject: `Confirma la lectura en «${i.channel}»`,
      preheader: `Una publicación del ${when} espera tu confirmación.`,
      heading: 'Tienes una lectura por confirmar',
      paragraphs: [
        h`Hola ${first}, en el canal ${bold(`«${i.channel}»`)} hay una publicación del ${when} que pide confirmar que la leíste.`,
      ],
      button: 'Abrir el canal',
      reason: 'Es el único recordatorio que recibirás sobre esta publicación.',
    }),
    en: () => ({
      subject: `Confirm that you read “${i.channel}”`,
      preheader: `A post from ${when} is waiting for your confirmation.`,
      heading: 'You have a post to confirm',
      paragraphs: [
        h`Hi ${first}, the channel ${bold(`“${i.channel}”`)} has a post from ${when} that asks you to confirm you read it.`,
      ],
      button: 'Open channel',
      reason: 'This is the only reminder you’ll get about this post.',
    }),
  });
}

/** What every email about a store order needs. */
interface OrderEmail {
  buyerName: string;
  orderNumber: string;
  /** Null when the store has no name. */
  storeName: string | null;
  link: string;
  schoolName?: string | null;
  language: Language;
}

const orderReason = (store: string) => ({
  es: `Recibiste este correo porque hiciste un pedido en ${store}.`,
  en: `You received this email because you placed an order at ${store}.`,
});

/** STO-001-S04: the buyer's order is ready, with the pickup code. */
export function storeOrderReadyEmail(
  i: OrderEmail & {
    /** "Biblioteca · 7:30 a 9:00", or null when the store has no place set. */
    pickup: string | null;
    pickupCode: string;
    /** STO-001-S08: a classroom order goes to the child's class; the email has no pickup code. */
    classroom?: { child: string | null; group: string | null };
  },
): RenderedEmail {
  const first = firstName(i.buyerName);
  const store = i.storeName ?? STORE[i.language];
  const layout = { url: i.link, school: i.schoolName };
  const reason = orderReason(store)[i.language];

  if (i.classroom) {
    const { child, group } = i.classroom;
    const inGroup = group ? ` (${group})` : '';
    return localized(i.language, layout, {
      es: () => {
        const who = child ?? 'tu hijo';
        return {
          subject: `El pedido ${i.orderNumber} de ${who} va a su salón`,
          preheader: `Lo entregamos en su salón${inGroup}.`,
          badge: 'Pedido listo',
          heading: `El pedido ${i.orderNumber} va a su salón`,
          paragraphs: [
            `Hola ${first}, el pedido de ${who} en ${store} ya está listo y va a su salón${inGroup}. No necesitas retirarlo.`,
          ],
          details: [
            ['Pedido', i.orderNumber],
            ['Para', who],
            ['Entrega', group ? `En su salón · ${group}` : 'En su salón'],
          ],
          button: 'Ver mi pedido',
          reason,
        };
      },
      en: () => {
        const who = child ?? 'your child';
        return {
          subject: `Order ${i.orderNumber} for ${who} is going to their classroom`,
          preheader: `We’ll deliver it to their classroom${inGroup}.`,
          badge: 'Order ready',
          heading: `Order ${i.orderNumber} is going to their classroom`,
          paragraphs: [
            `Hi ${first}, the order for ${who} from ${store} is ready and going to their classroom${inGroup}. You don’t need to pick it up.`,
          ],
          details: [
            ['Order', i.orderNumber],
            ['For', who],
            ['Delivery', group ? `To their classroom · ${group}` : 'To their classroom'],
          ],
          button: 'View my order',
          reason,
        };
      },
    });
  }

  return localized(i.language, layout, {
    es: () => ({
      subject: `Tu pedido ${i.orderNumber} está listo`,
      preheader: `Código de retiro: ${i.pickupCode}.`,
      badge: 'Pedido listo',
      heading: `Tu pedido ${i.orderNumber} está listo`,
      paragraphs: [`Hola ${first}, tu pedido en ${store} ya se puede retirar. Muestra el código de retiro en la tienda.`],
      details: [
        ['Pedido', i.orderNumber],
        ['Código de retiro', i.pickupCode],
        ['Retiro', i.pickup ?? 'En la tienda'],
      ],
      button: 'Ver mi pedido',
      reason,
    }),
    en: () => ({
      subject: `Your order ${i.orderNumber} is ready`,
      preheader: `Pickup code: ${i.pickupCode}.`,
      badge: 'Order ready',
      heading: `Your order ${i.orderNumber} is ready`,
      paragraphs: [`Hi ${first}, your order from ${store} is ready to pick up. Show the pickup code at the store.`],
      details: [
        ['Order', i.orderNumber],
        ['Pickup code', i.pickupCode],
        ['Pickup', i.pickup ?? 'At the store'],
      ],
      button: 'View my order',
      reason,
    }),
  });
}

/** STO-001-S04: the school cancelled the buyer's order; the reason is the manager's. */
export function storeOrderCancelledEmail(i: OrderEmail & { reason: string }): RenderedEmail {
  const first = firstName(i.buyerName);
  const store = i.storeName ?? STORE[i.language];
  const reason = orderReason(store)[i.language];
  return localized(i.language, { url: i.link, school: i.schoolName }, {
    es: () => ({
      subject: `Pedido ${i.orderNumber} cancelado`,
      preheader: `Motivo: ${i.reason}`,
      badge: 'Pedido cancelado',
      heading: `Cancelamos tu pedido ${i.orderNumber}`,
      paragraphs: [`Hola ${first}, ${store} canceló tu pedido. Los artículos volvieron al inventario de la tienda.`],
      details: [
        ['Pedido', i.orderNumber],
        ['Motivo', i.reason],
      ],
      button: 'Ver mi pedido',
      reason,
    }),
    en: () => ({
      subject: `Order ${i.orderNumber} canceled`,
      preheader: `Reason: ${i.reason}`,
      badge: 'Order canceled',
      heading: `We canceled your order ${i.orderNumber}`,
      paragraphs: [`Hi ${first}, ${store} canceled your order. The items went back to the store’s stock.`],
      details: [
        ['Order', i.orderNumber],
        ['Reason', i.reason],
      ],
      button: 'View my order',
      reason,
    }),
  });
}

/** STO-001-S20 FR .22: the codes of the tickets the buyer just got, printed large. */
export function storeTicketsEmail(
  i: OrderEmail & {
    /** The product name, or the names joined for an order with several. */
    productName: string;
    /** Null when the event has no date. */
    eventAt: Date | null;
    /** The school's zone, for the event's time. */
    timeZone: string | null;
    codes: string[];
  },
): RenderedEmail {
  const first = firstName(i.buyerName);
  const store = i.storeName ?? STORE[i.language];
  const reason = orderReason(store)[i.language];
  const when = i.eventAt ? eventWhen(i.eventAt, i.timeZone, i.language) : null;
  const event = (label: string): [string, string][] => (when ? [[label, when]] : []);
  const codes = i.codes.join(', ');
  const layout = { url: i.link, school: i.schoolName, codes: i.codes.map((code) => ({ code })) };
  return localized(i.language, layout, {
    es: () => ({
      subject: `Tus entradas de ${i.productName}`,
      preheader: `${i.codes.length === 1 ? 'Tu código' : 'Tus códigos'}: ${codes}.`,
      badge: 'Entradas listas',
      heading: `Tus entradas de ${i.productName}`,
      paragraphs: [`Hola ${first}, estos son los códigos de tu pedido ${i.orderNumber} en ${store}. Muéstralos en el evento.`],
      details: [['Pedido', i.orderNumber], ...event('Evento')],
      button: 'Ver mi pedido',
      reason,
    }),
    en: () => ({
      subject: `Your tickets for ${i.productName}`,
      preheader: `${i.codes.length === 1 ? 'Your code' : 'Your codes'}: ${codes}.`,
      badge: 'Tickets ready',
      heading: `Your tickets for ${i.productName}`,
      paragraphs: [`Hi ${first}, these are the codes for your order ${i.orderNumber} at ${store}. Show them at the event.`],
      details: [['Order', i.orderNumber], ...event('Event')],
      button: 'View my order',
      reason,
    }),
  });
}

/** STO-001-S20 BR .10, .17: the school cancelled a ticket order; its codes no longer work. */
export function storeTicketsVoidedEmail(
  i: OrderEmail & {
    productName: string;
    reason: string;
    refund: NotificationRefund;
    codes: string[];
  },
): RenderedEmail {
  const first = firstName(i.buyerName);
  const store = i.storeName ?? STORE[i.language];
  const reason = orderReason(store)[i.language];
  const refund = refundText(i.refund, i.language);
  const layout = { url: i.link, school: i.schoolName, codes: i.codes.map((code) => ({ code, voided: true })) };
  return localized(i.language, layout, {
    es: () => ({
      subject: `Entradas anuladas · Pedido ${i.orderNumber}`,
      preheader: `Estos códigos ya no son válidos. Motivo: ${i.reason}`,
      badge: 'Entradas anuladas',
      heading: `Anulamos tus entradas de ${i.productName}`,
      paragraphs: [`Hola ${first}, ${store} canceló tu pedido ${i.orderNumber}. Estos códigos ya no son válidos.`],
      details: [
        ['Pedido', i.orderNumber],
        ['Producto', i.productName],
        ['Motivo', i.reason],
        ['Reembolso', refund],
      ],
      button: 'Ver mi pedido',
      reason,
    }),
    en: () => ({
      subject: `Tickets voided · Order ${i.orderNumber}`,
      preheader: `These codes are no longer valid. Reason: ${i.reason}`,
      badge: 'Tickets voided',
      heading: `We voided your tickets for ${i.productName}`,
      paragraphs: [`Hi ${first}, ${store} canceled your order ${i.orderNumber}. These codes are no longer valid.`],
      details: [
        ['Order', i.orderNumber],
        ['Product', i.productName],
        ['Reason', i.reason],
        ['Refund', refund],
      ],
      button: 'View my order',
      reason,
    }),
  });
}

/** STO-001-S07 BR .6: the paused store a subscriber asked about is open again. */
export function storeReopenedEmail(i: {
  buyerName: string;
  storeName: string;
  link: string;
  schoolName?: string | null;
  language: Language;
}): RenderedEmail {
  const first = firstName(i.buyerName);
  return localized(i.language, { url: i.link, school: i.schoolName }, {
    es: () => ({
      subject: `La tienda ${i.storeName} ya abrió`,
      preheader: 'Ya puedes hacer tu pedido.',
      badge: 'Tienda abierta',
      heading: `La tienda ${i.storeName} ya abrió`,
      paragraphs: [`Hola ${first}, ${i.storeName} ya está abierta. Ya puedes hacer tu pedido.`],
      button: 'Ir a la tienda',
      reason: `Recibiste este correo porque pediste que te avisáramos cuando ${i.storeName} abriera. Es el único aviso: no volveremos a escribirte por esto.`,
    }),
    en: () => ({
      subject: `${i.storeName} is open again`,
      preheader: 'You can place your order now.',
      badge: 'Store open',
      heading: `${i.storeName} is open again`,
      paragraphs: [`Hi ${first}, ${i.storeName} is open again. You can place your order now.`],
      button: 'Go to the store',
      reason: `You received this email because you asked us to tell you when ${i.storeName} opened. This is the only notice: we won’t write to you about this again.`,
    }),
  });
}
