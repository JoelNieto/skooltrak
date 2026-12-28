/**
 * The store's wording and rules that the web storefront and the family app share (STO-001-S11). The web's
 * `store-format.ts` re-exports them and keeps what only the web needs.
 */

import { FormatLanguage, formatsFor } from './formats';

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
export const ORDER_STATUS_LABEL: Record<StoreOrderStatusValue, string> = {
  PENDING: 'Nuevo',
  CONFIRMED: 'Nuevo',
  PROCESSING: 'Preparando',
  READY: 'Listo para retirar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

/** How an order is paid (STO-001-S16 BR .14). */
export type StorePaymentMethodValue = 'FAMILY_ACCOUNT' | 'CARD' | 'COUNTER';

export const PAYMENT_METHOD_LABEL: Record<StorePaymentMethodValue, string> = {
  FAMILY_ACCOUNT: 'Cuenta familiar',
  CARD: 'Tarjeta',
  COUNTER: 'Pagar al retirar',
};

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
export function buyerPaymentText(o: BuyerOrderPayment): string {
  if (o.paymentStatus === 'PAID') return 'Pagado';
  if (o.paymentStatus === 'REFUNDED') return 'Reembolsado';
  if (o.status === 'CANCELLED') return 'Sin cobro';
  if (isChargedToAccount(o)) return 'Cargado a tu cuenta familiar';
  if (o.paymentMethod === 'COUNTER') return 'Pagas al retirar';
  return 'Pago pendiente';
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
): string {
  if (o.deliveryMethod === 'DIGITAL') {
    const at = (o.items ?? []).map((i) => i.product?.eventAt).find((e) => !!e);
    return at ? `Digital · ${eventText(at, null, language)}` : 'Digital';
  }
  if (o.deliveryMethod === 'CLASSROOM') return o.classGroupName ? `En su salón · ${o.classGroupName}` : 'En su salón';
  return 'Retiro en la tienda';
}

/** The order's "for" in the buyer's pages: "Para Ana", "Para mí" (own purchase), "—" (a guardian's order without a child). */
export function orderForText(o: { studentName?: string | null; forSelf?: boolean }): string {
  return o.studentName ? `Para ${o.studentName}` : o.forSelf === false ? '—' : 'Para mí';
}

/** The buyer's status wording: a classroom order that is *Listo* "Va a su salón" (it has no pickup to wait for). */
export function buyerStatusText(o: { status: StoreOrderStatusValue; deliveryMethod?: StoreDeliveryMethodValue | null }): string {
  return o.status === 'READY' && o.deliveryMethod === 'CLASSROOM' ? 'Va a su salón' : ORDER_STATUS_LABEL[o.status];
}

/** BR .18: *Quedan {n} en talla {t}.* (entries for an event ticket) when the chosen size has 1 to 5 units. */
export function lowStockNote(stock: number, sizeLabel: string, digital = false): string | null {
  if (stock < 1 || stock > LOW_STOCK_MAX) return null;
  return digital ? `Quedan ${stock} entradas.` : `Quedan ${stock} en talla ${sizeLabel}.`;
}

/** The store header's pickup line (STO-001-S07); null when the store has no pickup. */
export function storePickupText(
  s: { pickupEnabled?: boolean; pickupLocation?: string | null; pickupHours?: string | null } | null | undefined,
): string | null {
  if (!s?.pickupEnabled) return null;
  if (!s.pickupLocation && !s.pickupHours) return 'Retiro en la escuela';
  return `Retiro en ${s.pickupLocation || 'la escuela'}${s.pickupHours ? ` · ${s.pickupHours}` : ''}`;
}
