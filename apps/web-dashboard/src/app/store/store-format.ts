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
