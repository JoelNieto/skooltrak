import { Prisma } from '@generated/prisma';
import { StoreCategory } from './store-category.entity';
import { StoreProductVariant } from './store-product-variant.entity';

export class StoreProduct {
    id: string;

    schoolId: string;

    categoryId: string | null;

    category: StoreCategory | null;

    name: string;

    description: string | null;

    price: Prisma.Decimal;

    /** The link to show: the signed link of the uploaded photo, or a legacy http(s) link; null for neither (S15). */
    imageUrl: string | null;

    /** There is a photo or a legacy link to remove (the editor offers *Quitar foto*). */
    hasPhoto: boolean;

    active: boolean;

    /** STO-001-S05 BR .18: the first time the product became visible; null if it never was. */
    firstVisibleAt: Date | null;

    /** STO-001-S10: PICKUP, or DIGITAL for an event ticket with one code per unit. */
    fulfillment: 'PICKUP' | 'DIGITAL';

    /** STO-001-S10: the event's date and time (digital products); sales stop once it has passed. */
    eventAt: Date | null;

    variants: StoreProductVariant[];

    createdAt: Date;

    updatedAt: Date;
}

/** STO-001-S05 FR .12: a product of the admin table. */
export class StoreProductAdminRow extends StoreProduct {
  /** Has order lines, so it can be hidden but not deleted. */
  hasOrders: boolean;

  /** A buyer can see it: it is active and its category is none or active. */
  visible: boolean;
}

/** STO-001-S14 FR .13: what the editor's side panel shows. */
export class StoreProductStats {
  /** Sum of the stock of every size. */
  totalStock: number;

  /** Units in orders that aren't cancelled, placed this calendar year in the school's time zone. */
  soldThisYear: number;

  /** Units in Nuevo, Preparando and Listo orders. */
  inOpenOrders: number;

  /** Units in open orders per size (by variant id). */
  openBySize: Record<string, number>;
}
