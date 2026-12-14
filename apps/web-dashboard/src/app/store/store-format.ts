import type { StoreStatus } from '../core/store';

/** "8 ene": the day a paused store comes back (STO-001-S02, FR .20). */
export function reopenDay(reopensAt: string | Date): string {
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(reopensAt)).replace('.', '');
}

/** The toast after the starter template (STO-001-S06 FR .14). */
export function templateToast(r: { created: number; skipped: number }): string {
  if (r.created === 0) return 'Tu tienda ya tiene todos los productos de la plantilla.';
  return `Se agregaron ${r.created} productos de la plantilla.${r.skipped ? ` ${r.skipped} ya existían.` : ''}`;
}

export const STORE_STATUS_LABEL: Record<StoreStatus, string> = {
  OFF: 'Apagada',
  DRAFT: 'Borrador',
  OPEN: 'Abierta',
  PAUSED: 'En pausa',
};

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

export const PAYMENT_STATUS_LABEL: Record<StorePaymentStatusValue, string> = {
  PENDING: 'Pendiente',
  PAID: 'Pagado',
  FAILED: 'Fallido',
  REFUNDED: 'Reembolsado',
};

/** How an order is paid (STO-001-S16 BR .14). */
export type StorePaymentMethodValue = 'FAMILY_ACCOUNT' | 'CARD' | 'COUNTER';

export const PAYMENT_METHOD_LABEL: Record<StorePaymentMethodValue, string> = {
  FAMILY_ACCOUNT: 'Cuenta familiar',
  CARD: 'Tarjeta',
  COUNTER: 'Pagar al retirar',
};

/** What the buyer is told about each method on the checkout page. */
export const PAYMENT_METHOD_HINT: Record<StorePaymentMethodValue, string> = {
  FAMILY_ACCOUNT: 'Se carga a tu cuenta familiar.',
  CARD: 'Pagas ahora con tu tarjeta.',
  COUNTER: 'Pagas cuando retires tu pedido.',
};

type BuyerOrderPayment = {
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

/** STO-001-S16: a card order that is still unpaid, and neither cancelled nor delivered, shows *Pagar* (BR .19). */
export function canPayOrder(o: BuyerOrderPayment): boolean {
  return (
    (o.paymentMethod ?? 'CARD') === 'CARD' &&
    (o.paymentStatus === 'PENDING' || o.paymentStatus === 'FAILED') &&
    o.status !== 'CANCELLED' &&
    o.status !== 'DELIVERED'
  );
}

/** STO-001-S09: an order charged to the family account that still owes: the buyer pays it in Estado de cuenta. */
export function isChargedToAccount(o: BuyerOrderPayment): boolean {
  return o.paymentMethod === 'FAMILY_ACCOUNT' && o.paymentStatus === 'PENDING' && o.status !== 'CANCELLED';
}

/** Where the family pays what the store charged to its account (STO-001-S09). */
export const FAMILY_ACCOUNT_STATEMENT_LINK = '/parent/finances';

/** The buyer's wording for the payment of an order (STO-001-S16 FR .19). */
export function buyerPaymentText(o: BuyerOrderPayment): string {
  if (o.paymentStatus === 'PAID') return 'Pagado';
  if (o.paymentStatus === 'REFUNDED') return 'Reembolsado';
  if (o.status === 'CANCELLED') return 'Sin cobro';
  if (isChargedToAccount(o)) return 'Cargado a tu cuenta familiar';
  if (o.paymentMethod === 'COUNTER') return 'Pagas al retirar';
  return 'Pago pendiente';
}

/** The back office's wording for the payment of an order; a family-account order that owes reads as its charge (STO-001-S09). */
export function managerPaymentText(o: BuyerOrderPayment): string {
  return isChargedToAccount(o) ? 'Cargo pendiente en cuenta familiar' : PAYMENT_STATUS_LABEL[o.paymentStatus];
}

export function buyerPaymentTone(o: BuyerOrderPayment): StatusToneName {
  if (o.paymentStatus === 'PAID') return 'success';
  if (o.paymentStatus === 'REFUNDED' || o.status === 'CANCELLED') return 'neutral';
  if (o.paymentMethod === 'COUNTER' || isChargedToAccount(o)) return 'info';
  return 'warning';
}

export const PAYMENT_FAILED_TEXT = 'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.';

export type StatusToneName = 'neutral' | 'action' | 'info' | 'success' | 'warning' | 'danger';

export const ORDER_STATUS_TONE: Record<StoreOrderStatusValue, StatusToneName> = {
  PENDING: 'action',
  CONFIRMED: 'action',
  PROCESSING: 'info',
  READY: 'success',
  DELIVERED: 'neutral',
  CANCELLED: 'danger',
};

export const PAYMENT_STATUS_TONE: Record<StorePaymentStatusValue, StatusToneName> = {
  PENDING: 'warning',
  PAID: 'success',
  FAILED: 'danger',
  REFUNDED: 'neutral',
};

/** The forward step's button, by the status it moves to. */
export const FORWARD_LABEL: Partial<Record<StoreOrderStatusValue, string>> = {
  PROCESSING: 'Empezar a preparar',
  READY: 'Marcar listo',
  DELIVERED: 'Marcar entregado',
};

/** The forward button: a classroom order that is *Listo* is handed over in the classroom (STO-001-S17). */
export function forwardLabelFor(
  status: StoreOrderStatusValue,
  deliveryMethod?: 'PICKUP' | 'CLASSROOM' | 'DIGITAL' | null,
): string {
  if (status === 'DELIVERED' && deliveryMethod === 'CLASSROOM') return 'Marcar entregado en el salón';
  return FORWARD_LABEL[status] ?? '';
}

/** "T-0007" (`T-12345` past 9999), the same as the API's `numberLabel`. */
export function orderNumberLabel(n: number): string {
  return `T-${String(n).padStart(4, '0')}`;
}

/** "1 artículo", "3 artículos". */
export function articlesText(n: number): string {
  return `${n} ${n === 1 ? 'artículo' : 'artículos'}`;
}

/**
 * "hace 2 h": how long ago an instant was (STO-001-S04 board cards). `long` spells the days out ("hace 3 días"),
 * as Resumen's oldest open orders do (STO-001-S13).
 */
export function timeSince(from: string | Date, now: Date = new Date(), long = false): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 60_000));
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (!long) return `hace ${days} d`;
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

/** An amount in the school's currency. */
export function formatMoney(amount: unknown, currencyCode: string | null | undefined): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currencyCode || 'USD' }).format(Number(amount));
}

/** BR .18: a size with this many units or fewer is *Poco inventario* (the summary's rule). */
export const LOW_STOCK_MAX = 5;

export type StockLevel = 'out' | 'low' | 'ok';

/** *Agotado* at 0, *Poco inventario* at 1 to 5. */
export function stockLevel(stock: number): StockLevel {
  if (stock <= 0) return 'out';
  return stock <= LOW_STOCK_MAX ? 'low' : 'ok';
}

/** *Sin inventario* (BR .18): the product has sizes and every one of them is at 0. */
export function isSoldOut(variants: readonly { stock: number }[]): boolean {
  return variants.length > 0 && variants.every((v) => v.stock <= 0);
}

/** The filters of the products table (FR .12), in the URL as `?ver=`. */
export type ProductFilter = 'todos' | 'visibles' | 'ocultos' | 'sin-inventario';

export const PRODUCT_FILTERS: readonly ProductFilter[] = ['todos', 'visibles', 'ocultos', 'sin-inventario'];

/** *Visibles* is what a buyer can see (`visible`); *Ocultos* is the rest. */
export function matchesProductFilter(
  product: { visible: boolean; variants: readonly { stock: number }[] },
  filter: ProductFilter,
): boolean {
  switch (filter) {
    case 'visibles':
      return product.visible;
    case 'ocultos':
      return !product.visible;
    case 'sin-inventario':
      return isSoldOut(product.variants);
    default:
      return true;
  }
}

/** How an order reaches the family (STO-001-S08 BR .13). */
export type StoreDeliveryMethodValue = 'PICKUP' | 'CLASSROOM' | 'DIGITAL';

/**
 * "Sáb 20 dic · 7:00 p. m.": the date and time of a digital product's event (STO-001-S10), in the school's time
 * zone when it is known, the browser's otherwise.
 */
export function eventText(eventAt: string | Date | null | undefined, timeZone?: string | null): string {
  if (!eventAt) return '';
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

/**
 * STO-001-S20: the refund line of cancelling a delivered ticket order, by how it was paid (the server's notice says
 * the same): the card gets the total back, a family-account charge is removed or its paid part becomes saldo a favor.
 */
export function ticketRefundText(o: {
  paymentMethod?: StorePaymentMethodValue | null;
  paymentStatus: StorePaymentStatusValue;
  total: unknown;
  currencyCode?: string | null;
  chargePaidAmount?: number | null;
}): string {
  if (o.paymentMethod === 'FAMILY_ACCOUNT') {
    const paid = Number(o.chargePaidAmount ?? 0);
    return paid > 0
      ? `${formatMoney(paid, o.currencyCode)} quedan como saldo a favor en la cuenta familiar.`
      : 'Quitamos el cargo de la cuenta familiar.';
  }
  return o.paymentStatus === 'PAID' ? `Devolvemos ${formatMoney(o.total, o.currencyCode)} a la tarjeta.` : '';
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
export function deliveryText(o: {
  deliveryMethod?: StoreDeliveryMethodValue | null;
  classGroupName?: string | null;
  items?: { product?: { eventAt?: string | null } | null }[] | null;
}): string {
  if (o.deliveryMethod === 'DIGITAL') {
    const at = (o.items ?? []).map((i) => i.product?.eventAt).find((e) => !!e);
    return at ? `Digital · ${eventText(at)}` : 'Digital';
  }
  if (o.deliveryMethod === 'CLASSROOM') return o.classGroupName ? `En su salón · ${o.classGroupName}` : 'En su salón';
  return 'Retiro en la tienda';
}

/** "Para Ana", or "Para mí" for the caller's own lines (teachers and staff). */
export function forText(studentName: string | null | undefined): string {
  return studentName ? `Para ${studentName}` : 'Para mí';
}

/** The order's "for" in the buyer's pages: "Para Ana", "Para mí" (own purchase), "—" (a guardian's order without a child). */
export function orderForText(o: { studentName?: string | null; forSelf?: boolean }): string {
  return o.studentName ? `Para ${o.studentName}` : o.forSelf === false ? '—' : 'Para mí';
}

/** The buyer's status wording: a classroom order that is *Listo* "Va a su salón" (it has no pickup to wait for). */
export function buyerStatusText(o: { status: StoreOrderStatusValue; deliveryMethod?: StoreDeliveryMethodValue | null }): string {
  return o.status === 'READY' && o.deliveryMethod === 'CLASSROOM' ? 'Va a su salón' : ORDER_STATUS_LABEL[o.status];
}

/** "2 × Polo E2E (M)": one article line on the printed delivery list and label (STO-001-S18). */
export function itemLineText(i: { quantity: number; productName?: string | null; variantLabel?: string | null }): string {
  const size = i.variantLabel ? ` (${i.variantLabel})` : '';
  return `${i.quantity} × ${i.productName ?? ''}${size}`;
}

/**
 * Who a label is for (STO-001-S18): "Para Ana · 7°A", "Para sí · Buyer" for an own purchase, or the buyer
 * for an order from before S08 (a guardian's order without a child).
 */
export function labelForText(o: {
  studentName?: string | null;
  classGroupName?: string | null;
  forSelf?: boolean;
  buyer?: { name: string } | null;
}): string {
  const buyer = o.buyer?.name ?? '';
  if (o.studentName) return o.classGroupName ? `Para ${o.studentName} · ${o.classGroupName}` : `Para ${o.studentName}`;
  return o.forSelf ? `Para sí · ${buyer}` : buyer;
}
