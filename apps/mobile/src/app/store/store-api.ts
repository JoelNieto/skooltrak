import {
  StoreBuyerOrder,
  StoreBySlug,
  StoreCartLine,
  StoreCatalogProduct,
  StoreCategoryOption,
  StoreCheckoutOptionsData,
  StoreDeliveryMethodValue,
  StorePaymentMethodValue,
  StorePublicSchool,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

/** `POST /api/v1/store/checkout`: one delivery per child with physical lines. */
export interface StoreCheckout {
  schoolId: string;
  paymentMethod: StorePaymentMethodValue;
  notes: string;
  deliveries: { studentId: string | null; method: StoreDeliveryMethodValue }[];
}

/**
 * STO-001-S11: the store's reads (and the reopen notice), as the family app uses them;
 * STO-001-S12: the cart, checkout, paying and cancelling. Query values go in `params`, so the offline copy (core/offline.interceptor.ts) keys each request by its path and query.
 */
@Injectable({ providedIn: 'root' })
export class StoreApi {
  readonly #http = inject(HttpClient);

  schools() {
    return this.#http.get<StorePublicSchool[]>('/api/v1/store/public/schools');
  }

  school(slug: string) {
    return this.#http.get<StoreBySlug>(`/api/v1/store/public/schools/by-slug/${encodeURIComponent(slug)}`);
  }

  categories(schoolId: string) {
    return this.#http.get<StoreCategoryOption[]>('/api/v1/store/public/categories', { params: { schoolId } });
  }

  products(schoolId: string, search = '', categoryId: string | null = null) {
    return this.#http.get<StoreCatalogProduct[]>('/api/v1/store/public/products', {
      params: { schoolId, ...(search ? { search } : {}), ...(categoryId ? { categoryId } : {}) },
    });
  }

  /** Null when the product can't be bought (hidden, or its category is). */
  product(id: string) {
    return this.#http.get<StoreCatalogProduct | null>(`/api/v1/store/public/products/${encodeURIComponent(id)}`);
  }

  orders(schoolId: string) {
    return this.#http.get<StoreBuyerOrder[]>('/api/v1/store/orders', { params: { schoolId } });
  }

  order(id: string) {
    return this.#http.get<StoreBuyerOrder>(`/api/v1/store/orders/${encodeURIComponent(id)}`);
  }

  cart(schoolId: string) {
    return this.#http.get<StoreCartLine[]>('/api/v1/store/cart', { params: { schoolId } });
  }

  checkoutOptions(schoolId: string) {
    return this.#http.get<StoreCheckoutOptionsData>('/api/v1/store/checkout/options', { params: { schoolId } });
  }

  addToCart(line: { variantId: string; quantity: number; studentId: string }) {
    return this.#http.post<StoreCartLine>('/api/v1/store/cart/items', line);
  }

  updateCartItem(change: { cartItemId: string; quantity?: number; studentId?: string }) {
    return this.#http.patch<StoreCartLine>('/api/v1/store/cart/items', change);
  }

  removeCartItem(cartItemId: string) {
    return this.#http.delete<boolean>(`/api/v1/store/cart/items/${encodeURIComponent(cartItemId)}`);
  }

  clearCart(schoolId: string) {
    return this.#http.post<boolean>('/api/v1/store/cart/clear', { schoolId });
  }

  checkout(input: StoreCheckout) {
    return this.#http.post<{ orders: StoreBuyerOrder[] }>('/api/v1/store/checkout', input);
  }

  /** The store's mock card payment (BR .14, .19): one for all the orders of a checkout, all paid or none. */
  pay(orderIds: string[]) {
    return this.#http.post<{ orders: StoreBuyerOrder[] }>('/api/v1/store/payments/process', { orderIds, simulateSuccess: true });
  }

  /** BR .10: while the order is *Nuevo*. */
  cancelOrder(id: string) {
    return this.#http.post<StoreBuyerOrder>(`/api/v1/store/orders/${encodeURIComponent(id)}/cancel`, {});
  }

  setReopenNotice(schoolId: string, subscribe: boolean) {
    const url = `/api/v1/store/schools/${encodeURIComponent(schoolId)}/reopen-subscription`;
    return subscribe
      ? this.#http.post<{ subscribed: boolean }>(url, {})
      : this.#http.delete<{ subscribed: boolean }>(url);
  }
}
