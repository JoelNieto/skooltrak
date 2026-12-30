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
 * STO-001-S12 adds what buying reads: the cart and the checkout options.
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
  /** The store's pickup place, for what happens next on the confirmation. */
  pickup?: { enabled: boolean; location: string | null; hours: string | null } | null;
  items: StoreBuyerOrderItem[];
}

/** A line of `GET /api/v1/store/cart`. */
export interface StoreCartLine {
  id: string;
  /** The child it is for; null is "Para mí" (teachers and staff, on the web). */
  studentId: string | null;
  student: { id: string; firstName: string } | null;
  quantity: number;
  variant: {
    label: string;
    stock: number;
    product: {
      name: string;
      price: string | number;
      imageUrl: string | null;
      fulfillment: 'PICKUP' | 'DIGITAL';
      eventAt: string | null;
    };
  };
}

/** A child the caller can buy for (STO-001-S08 BR .12) and how the store can deliver their order (BR .13). */
export interface StoreBuyableChild {
  id: string;
  firstName: string;
  classGroupName: string | null;
  deliveryMethods: StoreDeliveryMethodValue[];
}

/** `GET /api/v1/store/checkout/options`: payment, the children (the "Comprando para" chips) and "Para mí". */
export interface StoreCheckoutOptionsData {
  methods: StorePaymentMethodValue[];
  /** STO-001-S10: the cart has a digital line, so pay at pickup isn't offered. */
  hasDigital: boolean;
  /** STO-001-S09 BR .14: why the family account isn't offered, when the store has it on. */
  familyAccountUnavailable: string | null;
  children: StoreBuyableChild[];
  canBuyForMe: boolean;
  selfDeliveryMethods: StoreDeliveryMethodValue[];
  pickupLocation: string | null;
  pickupHours: string | null;
}
