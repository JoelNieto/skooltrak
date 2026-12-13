import { $Enums } from '@generated/prisma';

/** STO-001-S19 FR .9: the unpaid part of this school's non-cancelled STORE_ORDER charges. */
export class StoreSummaryOwed {
  /** Sum of netAmount - paidAmount. */
  total: number;

  /** Charges with something still owed. */
  orders: number;
}

/** STO-001-S13 FR .9: one tile's count. */
export class StoreSummaryTiles {
  /** Orders in *Nuevo* (`PENDING`, `CONFIRMED`) plus *Preparando* (`PROCESSING`). */
  toPrepare: number;

  /** Of *Nuevo*, those placed since yesterday's local midnight. */
  newSinceYesterday: number;

  /** Orders in `READY`. */
  ready: number;

  /** Of those, the ones delivered to the classroom ("{n} van a salones"). */
  readyClassroom: number;

  /** Orders delivered on today's school day. */
  deliveredToday: number;

  /** Sum of the totals of this month's orders that aren't cancelled. */
  salesTotal: number;

  /** This month's orders that aren't cancelled. */
  salesOrders: number;

  /** Of those, the ones with `paymentStatus` PAID. */
  salesPaid: number;

  /** STO-001-S19: what families still owe on store orders charged to their accounts; null for managers (admins only). */
  owed: StoreSummaryOwed | null;
}

/** One of the oldest open orders, with its one forward step. */
export class StoreSummaryOrder {
  id: string;

  number: number;

  numberLabel: string;

  buyer: { id: string; name: string };

  total: number;

  status: $Enums.StoreOrderStatus;

  paymentStatus: $Enums.StorePaymentStatus;

  createdAt: Date;

  actions: { forward: $Enums.StoreOrderStatus | null; undo: $Enums.StoreOrderStatus | null; cancel: boolean };
}

/** BR .18: a size with 0-5 units left. */
export class StoreSummaryLowStock {
  productId: string;

  productName: string;

  variantLabel: string;

  stock: number;
}

export class StoreSummaryBestSeller {
  productId: string;

  productName: string;

  units: number;

  amount: number;
}

export class StoreSummary {
  schoolId: string;

  schoolName: string;

  /** The effective store status: DRAFT shows a banner, never OFF (that answers 409). */
  status: $Enums.StoreStatus;

  currencyCode: string | null;

  /** Whether the store charges to the family account (the owed tile hides when off and nothing is owed). */
  familyAccountEnabled: boolean;

  tiles: StoreSummaryTiles;

  /** The 5 oldest open orders, oldest first. */
  oldestOpen: StoreSummaryOrder[];

  /** Up to 8 sizes, *Agotado* first. */
  lowStock: StoreSummaryLowStock[];

  /** True when more sizes than `lowStock` shows are running low. */
  lowStockMore: boolean;

  /** Top 5 products by units sold this month. */
  bestSellers: StoreSummaryBestSeller[];
}
