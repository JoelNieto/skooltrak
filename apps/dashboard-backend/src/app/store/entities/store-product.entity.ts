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

    imageUrl: string | null;

    active: boolean;

    /** STO-001-S05 BR .18: the first time the product became visible; null if it never was. */
    firstVisibleAt: Date | null;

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
