import { $Enums } from '@generated/prisma';
import { eventEnded } from './store-digital';

/** STO-001-S07 BR .18: what the public catalog says of a product's stock, size range and age. */

/** From this many units down (and at least 1) a product, or a size, counts as running low. */
export const LOW_STOCK_MAX = 5;
/** A product is new for this many days after it first became visible. */
export const NEW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

type SizeRow = { label: string; stock: number };

/** The sizes in order: one shows its label (*Única*), several "{first}–{last}" (*4–XL*). */
export function sizeRange(sizes: Pick<SizeRow, 'label'>[]): string {
  if (sizes.length === 0) return '';
  const first = sizes[0].label;
  const last = sizes[sizes.length - 1].label;
  return sizes.length === 1 ? first : `${first}–${last}`;
}

/** Badge fields of a product row loaded with its sizes in order (`variants`), as the buyer sees them. */
export function catalogFlags(
  product: {
    firstVisibleAt: Date | null;
    variants: SizeRow[];
    fulfillment?: $Enums.StoreFulfillment;
    eventAt?: Date | null;
  },
  now: Date = new Date(),
) {
  const totalStock = product.variants.reduce((sum, v) => sum + v.stock, 0);
  const soldOut = totalStock <= 0;
  return {
    totalStock,
    soldOut,
    lowStock: !soldOut && totalStock <= LOW_STOCK_MAX,
    /** STO-001-S10: a digital product whose event has passed; the storefront says *Evento finalizado*. */
    eventEnded: eventEnded(product, now),
    isNew: !!product.firstVisibleAt && now.getTime() - product.firstVisibleAt.getTime() < NEW_DAYS * DAY_MS,
    sizeRange: sizeRange(product.variants),
  };
}
