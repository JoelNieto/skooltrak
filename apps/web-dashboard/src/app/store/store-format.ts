import {
  isChargedToAccount,
  LOW_STOCK_MAX,
  type BuyerOrderPayment,
  type StatusToneName,
  type StoreOrderStatusValue,
  type StorePaymentMethodValue,
  type StorePaymentStatusValue,
  type StoreStatus,
} from '#/shared';
import {
  deliveryText as sharedDeliveryText,
  eventText as sharedEventText,
  FormatLanguage,
  LanguageFormats,
  reopenDay as sharedReopenDay,
} from '#/shared';

/** Shared with the family app (STO-001-S11): they live in `libs/shared`. */
export {
  buyerPaymentText,
  buyerPaymentTone,
  buyerStatusText,
  digitalEventPending,
  isChargedToAccount,
  isDigitalProduct,
  isEventEnded,
  isInProgress,
  isNewOrder,
  isOpenOrder,
  LOW_STOCK_MAX,
  lowStockNote,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  orderForText,
  orderTicketCodes,
  PAYMENT_METHOD_LABEL,
  storePickupText,
} from '#/shared';
export type {
  BuyerOrderPayment,
  StatusToneName,
  StoreDeliveryMethodValue,
  StoreOrderStatusValue,
  StorePaymentMethodValue,
  StorePaymentStatusValue,
} from '#/shared';

// The shared wording with the reader's language required, so no web caller falls back to the phone's Spanish.

export const eventText = (eventAt: string | Date | null | undefined, language: FormatLanguage) =>
  sharedEventText(eventAt, null, language);

export const reopenDay = (reopensAt: string | Date, language: FormatLanguage) => sharedReopenDay(reopensAt, language);

export const deliveryText = (order: Parameters<typeof sharedDeliveryText>[0], language: FormatLanguage) =>
  sharedDeliveryText(order, language);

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

export const PAYMENT_STATUS_LABEL: Record<StorePaymentStatusValue, string> = {
  PENDING: 'Pendiente',
  PAID: 'Pagado',
  FAILED: 'Fallido',
  REFUNDED: 'Reembolsado',
};

/** What the buyer is told about each method on the checkout page. */
export const PAYMENT_METHOD_HINT: Record<StorePaymentMethodValue, string> = {
  FAMILY_ACCOUNT: 'Se carga a tu cuenta familiar.',
  CARD: 'Pagas ahora con tu tarjeta.',
  COUNTER: 'Pagas cuando retires tu pedido.',
};

/** STO-001-S16: a card order that is still unpaid, and neither cancelled nor delivered, shows *Pagar* (BR .19). */
export function canPayOrder(o: BuyerOrderPayment): boolean {
  return (
    (o.paymentMethod ?? 'CARD') === 'CARD' &&
    (o.paymentStatus === 'PENDING' || o.paymentStatus === 'FAILED') &&
    o.status !== 'CANCELLED' &&
    o.status !== 'DELIVERED'
  );
}

/** Where the family pays what the store charged to its account (STO-001-S09). */
export const FAMILY_ACCOUNT_STATEMENT_LINK = '/parent/finances';

/** The back office's wording for the payment of an order; a family-account order that owes reads as its charge (STO-001-S09). */
export function managerPaymentText(o: BuyerOrderPayment): string {
  return isChargedToAccount(o) ? 'Cargo pendiente en cuenta familiar' : PAYMENT_STATUS_LABEL[o.paymentStatus];
}

export const PAYMENT_FAILED_TEXT = 'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.';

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

/**
 * STO-001-S20: the refund line of cancelling a delivered ticket order, by how it was paid (the server's notice says
 * the same): the card gets the total back, a family-account charge is removed or its paid part becomes saldo a favor.
 */
export function ticketRefundText(
  o: {
    paymentMethod?: StorePaymentMethodValue | null;
    paymentStatus: StorePaymentStatusValue;
    total: number | string;
    currencyCode?: string | null;
    chargePaidAmount?: number | null;
  },
  formats: LanguageFormats,
): string {
  if (o.paymentMethod === 'FAMILY_ACCOUNT') {
    const paid = Number(o.chargePaidAmount ?? 0);
    return paid > 0
      ? `${formats.money(paid, o.currencyCode)} quedan como saldo a favor en la cuenta familiar.`
      : 'Quitamos el cargo de la cuenta familiar.';
  }
  return o.paymentStatus === 'PAID' ? `Devolvemos ${formats.money(o.total, o.currencyCode)} a la tarjeta.` : '';
}

/** "Para Ana", or "Para mí" for the caller's own lines (teachers and staff). */
export function forText(studentName: string | null | undefined): string {
  return studentName ? `Para ${studentName}` : 'Para mí';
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
