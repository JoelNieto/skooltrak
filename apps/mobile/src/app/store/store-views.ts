import {
  isDigitalProduct,
  isEventEnded,
  StoreCatalogProduct,
  StoreOrderStatusValue,
  StorePublicSchool,
} from '@/shared';
import { SchoolChoice } from '../core/my-schools';

/** A *Tienda* tile of the *Más* grid. */
export interface StoreRow {
  slug: string;
  label: string;
}

/**
 * FR-STO-001.23: the stores the *Más* grid offers: those of the guardian's children's schools in the active
 * organization (BR-STO-001.3 lists every store of the organization). One reads *Tienda*.
 */
export function storeRows(
  stores: StorePublicSchool[],
  schools: SchoolChoice[],
  organizationId: string | undefined,
): StoreRow[] {
  const mine = new Set(
    schools.filter((s) => s.organizationId === organizationId && s.children.length > 0).map((s) => s.id),
  );
  const shown = stores.filter((s) => mine.has(s.id));
  return shown.map((s) => ({ slug: s.slug, label: shown.length === 1 ? 'Tienda' : `Tienda · ${s.name}` }));
}

/** The banner: the digital product with the nearest event still ahead, if any. */
export function nextEvent(products: StoreCatalogProduct[], now: Date = new Date()): StoreCatalogProduct | null {
  return (
    products
      .filter((p) => isDigitalProduct(p) && !!p.eventAt && !isEventEnded(p, now))
      .sort((a, b) => Date.parse(a.eventAt ?? '') - Date.parse(b.eventAt ?? ''))[0] ?? null
  );
}

export interface ProductBadge {
  id: 'event-ended' | 'soldout' | 'low' | 'new' | 'digital';
  label: string;
  tone: 'neutral' | 'warning' | 'info';
}

/** A card's one badge, in the web catalog's priority; a ticket with none of those reads *Entrada digital*. */
export function productBadge(p: StoreCatalogProduct): ProductBadge | null {
  if (p.eventEnded) return { id: 'event-ended', label: 'Evento finalizado', tone: 'neutral' };
  if (p.soldOut) return { id: 'soldout', label: 'Agotado', tone: 'neutral' };
  if (p.lowStock) return { id: 'low', label: 'Pocas unidades', tone: 'warning' };
  if (p.isNew) return { id: 'new', label: 'Nuevo', tone: 'info' };
  return isDigitalProduct(p) ? { id: 'digital', label: 'Entrada digital', tone: 'info' } : null;
}

export const TRACKER_STEPS = ['Recibido', 'Preparando', 'Listo', 'Entregado'] as const;

const STEP_OF: Record<Exclude<StoreOrderStatusValue, 'CANCELLED'>, number> = {
  PENDING: 0,
  CONFIRMED: 0,
  PROCESSING: 1,
  READY: 2,
  DELIVERED: 3,
};

/** FR-STO-001.19: the tracker's current step; null for a cancelled order and a digital one (no tracker). */
export function trackerStep(o: { status: StoreOrderStatusValue; deliveryMethod: string }): number | null {
  if (o.status === 'CANCELLED' || o.deliveryMethod === 'DIGITAL') return null;
  return STEP_OF[o.status];
}

/** "8 ene, 3:05 p. m.": when an order was placed, on the phone's clock. */
export function orderDate(createdAt: string): string {
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(
    new Date(createdAt),
  );
}
