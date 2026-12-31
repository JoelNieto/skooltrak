/**
 * The store's wording and rules that the web storefront and the family app share (STO-001-S11). The web's
 * `store-format.ts` re-exports them and keeps what only the web needs.
 */

import { FormatLanguage, formatsFor } from './formats';

/**
 * The wording of this file in both languages (LOC-001-S14). Every helper takes the language last and writes Spanish
 * without it, as the family app and the store's administration still read.
 */
const WORDS = {
  es: {
    status: {
      PENDING: 'Nuevo',
      CONFIRMED: 'Nuevo',
      PROCESSING: 'Preparando',
      READY: 'Listo para retirar',
      DELIVERED: 'Entregado',
      CANCELLED: 'Cancelado',
    },
    method: { FAMILY_ACCOUNT: 'Cuenta familiar', CARD: 'Tarjeta', COUNTER: 'Pagar al retirar' },
    paid: 'Pagado',
    refunded: 'Reembolsado',
    noCharge: 'Sin cobro',
    chargedToAccount: 'Cargado a tu cuenta familiar',
    payAtPickup: 'Pagas al retirar',
    paymentPending: 'Pago pendiente',
    digital: 'Digital',
    inClassroom: 'En su salón',
    storePickup: 'Retiro en la tienda',
    forChild: (name: string) => `Para ${name}`,
    forMe: 'Para mí',
    goingToClassroom: 'Va a su salón',
    ticketsLeft: (stock: number) => `Quedan ${stock} entradas.`,
    sizeLeft: (stock: number, size: string) => `Quedan ${stock} en talla ${size}.`,
    schoolPickup: 'Retiro en la escuela',
    pickupAt: (place: string | null | undefined) => `Retiro en ${place || 'la escuela'}`,
  },
  en: {
    status: {
      PENDING: 'New',
      CONFIRMED: 'New',
      PROCESSING: 'Preparing',
      READY: 'Ready for pickup',
      DELIVERED: 'Delivered',
      CANCELLED: 'Canceled',
    },
    method: { FAMILY_ACCOUNT: 'Family account', CARD: 'Card', COUNTER: 'Pay at pickup' },
    paid: 'Paid',
    refunded: 'Refunded',
    noCharge: 'No charge',
    chargedToAccount: 'Charged to your family account',
    payAtPickup: 'You pay at pickup',
    paymentPending: 'Payment pending',
    digital: 'Digital',
    inClassroom: 'To their classroom',
    storePickup: 'Pickup at the store',
    forChild: (name: string) => `For ${name}`,
    forMe: 'For me',
    goingToClassroom: 'Going to their classroom',
    ticketsLeft: (stock: number) => (stock === 1 ? 'Only 1 ticket left.' : `Only ${stock} tickets left.`),
    sizeLeft: (stock: number, size: string) => `Only ${stock} left in size ${size}.`,
    schoolPickup: 'Pickup at the school',
    pickupAt: (place: string | null | undefined) => `Pickup at ${place || 'the school'}`,
  },
};

/** STO-001: a school's store; no store at all counts as `OFF`. */
export type StoreStatus = 'OFF' | 'DRAFT' | 'OPEN' | 'PAUSED';

/** "8 ene": the day a paused store comes back (STO-001-S02, FR .20). */
export function reopenDay(reopensAt: string | Date, language?: FormatLanguage): string {
  if (language) return formatsFor(language).dayMonth(reopensAt);
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(reopensAt)).replace('.', '');
}

/** The statuses an order moves through (STO-001-S04 BR .9). */
export type StoreOrderStatusValue = 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'READY' | 'DELIVERED' | 'CANCELLED';
export type StorePaymentStatusValue = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

/** *Nuevo* covers both `PENDING` and `CONFIRMED`. */
export const ORDER_STATUS_LABEL: Record<StoreOrderStatusValue, string> = WORDS.es.status;

export function orderStatusLabel(status: StoreOrderStatusValue, language: FormatLanguage = 'es'): string {
  return WORDS[language].status[status];
}

/** How an order is paid (STO-001-S16 BR .14). */
export type StorePaymentMethodValue = 'FAMILY_ACCOUNT' | 'CARD' | 'COUNTER';

export const PAYMENT_METHOD_LABEL: Record<StorePaymentMethodValue, string> = WORDS.es.method;

export function paymentMethodLabel(method: StorePaymentMethodValue, language: FormatLanguage = 'es'): string {
  return WORDS[language].method[method];
}

export type BuyerOrderPayment = {
  status: StoreOrderStatusValue;
  paymentStatus: StorePaymentStatusValue;
  paymentMethod?: StorePaymentMethodValue | null;
};

/** *Nuevo* (BR .9): the only statuses the buyer may cancel from. */
export function isNewOrder(status: StoreOrderStatusValue): boolean {
  return status === 'PENDING' || status === 'CONFIRMED';
}

/** *En curso* in Mis pedidos: the school still has work to do (`OPEN_ORDER_STATUSES` of the API). */
export function isOpenOrder(status: StoreOrderStatusValue): boolean {
  return isNewOrder(status) || status === 'PROCESSING' || status === 'READY';
}

/** STO-001-S09: an order charged to the family account that still owes: the buyer pays it in Estado de cuenta. */
export function isChargedToAccount(o: BuyerOrderPayment): boolean {
  return o.paymentMethod === 'FAMILY_ACCOUNT' && o.paymentStatus === 'PENDING' && o.status !== 'CANCELLED';
}

/** The buyer's wording for the payment of an order (STO-001-S16 FR .19). */
export function buyerPaymentText(o: BuyerOrderPayment, language: FormatLanguage = 'es'): string {
  const words = WORDS[language];
  if (o.paymentStatus === 'PAID') return words.paid;
  if (o.paymentStatus === 'REFUNDED') return words.refunded;
  if (o.status === 'CANCELLED') return words.noCharge;
  if (isChargedToAccount(o)) return words.chargedToAccount;
  if (o.paymentMethod === 'COUNTER') return words.payAtPickup;
  return words.paymentPending;
}

export function buyerPaymentTone(o: BuyerOrderPayment): StatusToneName {
  if (o.paymentStatus === 'PAID') return 'success';
  if (o.paymentStatus === 'REFUNDED' || o.status === 'CANCELLED') return 'neutral';
  if (o.paymentMethod === 'COUNTER' || isChargedToAccount(o)) return 'info';
  return 'warning';
}

export type StatusToneName = 'neutral' | 'action' | 'info' | 'success' | 'warning' | 'danger';

export const ORDER_STATUS_TONE: Record<StoreOrderStatusValue, StatusToneName> = {
  PENDING: 'action',
  CONFIRMED: 'action',
  PROCESSING: 'info',
  READY: 'success',
  DELIVERED: 'neutral',
  CANCELLED: 'danger',
};

/** An amount in the school's currency. */
export function formatMoney(amount: unknown, currencyCode: string | null | undefined): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currencyCode || 'USD' }).format(Number(amount));
}

/** BR .18: a size with this many units or fewer is *Poco inventario* (the summary's rule). */
export const LOW_STOCK_MAX = 5;

/** How an order reaches the family (STO-001-S08 BR .13). */
export type StoreDeliveryMethodValue = 'PICKUP' | 'CLASSROOM' | 'DIGITAL';

/**
 * "Sáb 20 dic · 7:00 p. m.": the date and time of a digital product's event (STO-001-S10), in the school's time
 * zone when it is known, the browser's otherwise.
 */
export function eventText(
  eventAt: string | Date | null | undefined,
  timeZone?: string | null,
  language?: FormatLanguage,
): string {
  if (!eventAt) return '';
  if (language) {
    const formats = formatsFor(language);
    const on = formats.weekdayDate(eventAt, { timeZone }).replace(',', '');
    return `${on.charAt(0).toUpperCase()}${on.slice(1)} · ${formats.time(eventAt, { timeZone })}`;
  }
  const date = new Date(eventAt);
  const zone = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short', ...zone })
    .format(date)
    .replace(/\./g, '')
    .replace(',', '');
  const time = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit', hour12: true, ...zone }).format(date);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time.replace(/\s/g, ' ')}`;
}

/** A digital product (an event ticket, STO-001-S10). */
export function isDigitalProduct(p: { fulfillment?: string | null } | null | undefined): boolean {
  return p?.fulfillment === 'DIGITAL';
}

/** A digital product whose event has passed: *Evento finalizado*, it can't be bought (STO-001-S10 BR .17). */
export function isEventEnded(p: { fulfillment?: string | null; eventAt?: string | Date | null }, now: Date = new Date()): boolean {
  return isDigitalProduct(p) && !!p.eventAt && new Date(p.eventAt).getTime() <= now.getTime();
}

/** The codes of an order's digital lines, flat. */
export function orderTicketCodes(o: { items?: { tickets?: { code: string }[] | null }[] | null }): string[] {
  return (o.items ?? []).flatMap((i) => (i.tickets ?? []).map((t) => t.code));
}

/** *En curso* for a digital order until its event has passed (STO-001-S10): the latest event date among its lines. */
export function digitalEventPending(
  o: { deliveryMethod?: StoreDeliveryMethodValue | null; items?: { product?: { eventAt?: string | null } | null }[] | null },
  now: Date = new Date(),
): boolean {
  if (o.deliveryMethod !== 'DIGITAL') return false;
  return (o.items ?? []).some((i) => !!i.product?.eventAt && new Date(i.product.eventAt).getTime() > now.getTime());
}

/** *En curso* in Mis pedidos: the school has work to do, or a delivered digital order whose event is still ahead (STO-001-S10). */
export function isInProgress(
  o: { status: StoreOrderStatusValue } & Parameters<typeof digitalEventPending>[0],
  now: Date = new Date(),
): boolean {
  return isOpenOrder(o.status) || (o.status === 'DELIVERED' && digitalEventPending(o, now));
}

/** "En su salón · 7°A" or "Retiro en la tienda": what the buyer reads for an order's delivery. */
export function deliveryText(
  o: {
    deliveryMethod?: StoreDeliveryMethodValue | null;
    classGroupName?: string | null;
    items?: { product?: { eventAt?: string | null } | null }[] | null;
  },
  language?: FormatLanguage,
  /** The language of the event's date, when a screen not yet translated writes it in the reader's (LOC-001). */
  dateLanguage: FormatLanguage | undefined = language,
): string {
  const words = WORDS[language ?? 'es'];
  if (o.deliveryMethod === 'DIGITAL') {
    const at = (o.items ?? []).map((i) => i.product?.eventAt).find((e) => !!e);
    return at ? `${words.digital} · ${eventText(at, null, dateLanguage)}` : words.digital;
  }
  if (o.deliveryMethod === 'CLASSROOM') {
    return o.classGroupName ? `${words.inClassroom} · ${o.classGroupName}` : words.inClassroom;
  }
  return words.storePickup;
}

/** The order's "for" in the buyer's pages: "Para Ana", "Para mí" (own purchase), "—" (a guardian's order without a child). */
export function orderForText(o: { studentName?: string | null; forSelf?: boolean }, language: FormatLanguage = 'es'): string {
  const words = WORDS[language];
  return o.studentName ? words.forChild(o.studentName) : o.forSelf === false ? '—' : words.forMe;
}

/** "Para Ana", or "Para mí" for the caller's own lines (teachers and staff). */
export function forText(studentName: string | null | undefined, language: FormatLanguage = 'es'): string {
  return studentName ? WORDS[language].forChild(studentName) : WORDS[language].forMe;
}

/** The buyer's status wording: a classroom order that is *Listo* "Va a su salón" (it has no pickup to wait for). */
export function buyerStatusText(
  o: { status: StoreOrderStatusValue; deliveryMethod?: StoreDeliveryMethodValue | null },
  language: FormatLanguage = 'es',
): string {
  return o.status === 'READY' && o.deliveryMethod === 'CLASSROOM'
    ? WORDS[language].goingToClassroom
    : orderStatusLabel(o.status, language);
}

/** BR .18: *Quedan {n} en talla {t}.* (entries for an event ticket) when the chosen size has 1 to 5 units. */
export function lowStockNote(
  stock: number,
  sizeLabel: string,
  digital = false,
  language: FormatLanguage = 'es',
): string | null {
  if (stock < 1 || stock > LOW_STOCK_MAX) return null;
  return digital ? WORDS[language].ticketsLeft(stock) : WORDS[language].sizeLeft(stock, sizeLabel);
}

/** The store header's pickup line (STO-001-S07); null when the store has no pickup. */
export function storePickupText(
  s: { pickupEnabled?: boolean; pickupLocation?: string | null; pickupHours?: string | null } | null | undefined,
  language: FormatLanguage = 'es',
): string | null {
  if (!s?.pickupEnabled) return null;
  if (!s.pickupLocation && !s.pickupHours) return WORDS[language].schoolPickup;
  return `${WORDS[language].pickupAt(s.pickupLocation)}${s.pickupHours ? ` · ${s.pickupHours}` : ''}`;
}
