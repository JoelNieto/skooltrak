/** Fixtures for the store specs. Not part of the app bundle. */
import { StoreBuyerOrder, StoreBySlug, StoreCartLine, StoreCatalogProduct, StoreCheckoutOptionsData } from '@/shared';
import { TestBed } from '@angular/core/testing';

export function product(patch: Partial<StoreCatalogProduct>): StoreCatalogProduct {
  return {
    id: 'p1',
    schoolId: 'sch-1',
    name: 'Polo',
    description: null,
    price: '12.5',
    imageUrl: null,
    fulfillment: 'PICKUP',
    eventAt: null,
    variants: [{ id: 'v-m', label: 'M', stock: 3 }],
    soldOut: false,
    lowStock: false,
    isNew: false,
    eventEnded: false,
    sizeRange: null,
    ...patch,
  };
}

export function storeBySlug(store: Partial<StoreBySlug['store']> = {}): StoreBySlug {
  return {
    id: 'sch-1',
    name: 'Colegio E2E',
    slug: 'colegio-e2e',
    currencyCode: 'USD',
    logoUrl: null,
    canBuy: true,
    store: {
      status: 'OPEN',
      name: 'Tienda E2E',
      description: null,
      pickupEnabled: true,
      classroomDeliveryEnabled: false,
      cardEnabled: true,
      pickupLocation: null,
      pickupHours: null,
      pauseMessage: null,
      reopensAt: null,
      reopenSubscribed: false,
      ...store,
    },
  };
}

export function order(patch: Partial<StoreBuyerOrder> = {}): StoreBuyerOrder {
  return {
    id: 'o4',
    numberLabel: 'T-0004',
    status: 'READY',
    paymentStatus: 'PENDING',
    paymentMethod: 'COUNTER',
    deliveryMethod: 'PICKUP',
    classGroupName: null,
    studentName: 'Ana',
    forSelf: false,
    total: '12.5',
    notes: null,
    createdAt: '2026-12-01T15:00:00Z',
    cancelReason: null,
    pickupCode: '2290',
    currencyCode: 'USD',
    items: [{ id: 'i1', quantity: 1, unitPrice: '12.5', variantLabel: 'M', product: { name: 'Polo', eventAt: null }, tickets: [] }],
    ...patch,
  };
}

/** A line of one Polo in M for Ana. */
export function cartLine(patch: Partial<StoreCartLine> = {}, item: Partial<StoreCartLine['variant']['product']> = {}): StoreCartLine {
  return {
    id: 'l1',
    studentId: 'ana',
    student: { id: 'ana', firstName: 'Ana' },
    quantity: 1,
    variant: {
      label: 'M',
      stock: 3,
      product: { name: 'Polo', price: '12.5', imageUrl: null, fulfillment: 'PICKUP', eventAt: null, ...item },
    },
    ...patch,
  };
}

/** Ana (classroom or pickup) and Beto (pickup), card and pay at pickup. */
export function checkoutOptions(patch: Partial<StoreCheckoutOptionsData> = {}): StoreCheckoutOptionsData {
  return {
    methods: ['CARD', 'COUNTER'],
    hasDigital: false,
    familyAccountUnavailable: null,
    children: [
      { id: 'ana', firstName: 'Ana', classGroupName: '7°A', deliveryMethods: ['CLASSROOM', 'PICKUP'] },
      { id: 'beto', firstName: 'Beto', classGroupName: null, deliveryMethods: ['PICKUP'] },
    ],
    canBuyForMe: false,
    selfDeliveryMethods: [],
    pickupLocation: 'Biblioteca',
    pickupHours: '7:30 a 9:00',
    ...patch,
  };
}

/** Lets resources start and settle; pending requests keep the app unstable, so tick instead of waiting. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
