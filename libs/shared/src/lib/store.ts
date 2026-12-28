import type {
  StoreDeliveryMethodValue,
  StoreOrderStatusValue,
  StorePaymentMethodValue,
  StorePaymentStatusValue,
  StoreStatus,
} from './store-format';

/**
 * STO-001-S11: what the family app reads of a school's store. The catalog and a product come from
 * `/api/v1/store/public/…` (the reads that carry the badge fields), orders from `/api/v1/store/orders`.
 */

/** `GET /api/v1/store/public/schools`: every `OPEN` or `PAUSED` store of the organization. */
export interface StorePublicSchool {
  id: string;
  name: string;
  slug: string;
  currencyCode: string;
  logoUrl: string | null;
}

/** `GET /api/v1/store/public/schools/by-slug/:slug`. */
export interface StoreBySlug extends StorePublicSchool {
  store: {
    status: StoreStatus;
    name: string | null;
    description: string | null;
    pickupEnabled: boolean;
    classroomDeliveryEnabled: boolean;
    cardEnabled: boolean;
    pickupLocation: string | null;
    pickupHours: string | null;
    pauseMessage: string | null;
    reopensAt: string | null;
    reopenSubscribed: boolean;
  };
  canBuy: boolean;
}

export interface StoreCategoryOption {
  id: string;
  name: string;
}

export interface StoreCatalogProduct {
  id: string;
  schoolId: string;
  name: string;
  description: string | null;
  /** A decimal, as the API serialises it. */
  price: string | number;
  imageUrl: string | null;
  fulfillment: 'PICKUP' | 'DIGITAL';
  eventAt: string | null;
  variants: { id: string; label: string; stock: number }[];
  soldOut: boolean;
  lowStock: boolean;
  isNew: boolean;
  eventEnded: boolean;
  /** "S–XL", or null when the product has one size only. */
  sizeRange: string | null;
}

export interface StoreBuyerOrderItem {
  id: string;
  quantity: number;
  unitPrice: string | number;
  variantLabel: string | null;
  product: { name: string; eventAt: string | null } | null;
  tickets: { id: string; code: string; voidedAt: string | null }[];
}

/** `GET /api/v1/store/orders` and `/orders/:id`, as the buyer gets them. */
export interface StoreBuyerOrder {
  id: string;
  numberLabel: string;
  status: StoreOrderStatusValue;
  paymentStatus: StorePaymentStatusValue;
  paymentMethod: StorePaymentMethodValue;
  deliveryMethod: StoreDeliveryMethodValue;
  classGroupName: string | null;
  studentName: string | null;
  forSelf?: boolean;
  total: string | number;
  notes: string | null;
  createdAt: string;
  cancelReason: string | null;
  /** BR .16: only on a `READY` pickup order. */
  pickupCode: string | null;
  currencyCode: string | null;
  items: StoreBuyerOrderItem[];
}
