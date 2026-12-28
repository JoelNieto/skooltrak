import { StoreBuyerOrder, StoreBySlug, StoreCatalogProduct, StoreCategoryOption, StorePublicSchool } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

/**
 * STO-001-S11: the store's reads (and the reopen notice), as the family app uses them. Query values go in
 * `params`, so the offline copy (core/offline.interceptor.ts) keys each request by its path and query.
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

  setReopenNotice(schoolId: string, subscribe: boolean) {
    const url = `/api/v1/store/schools/${encodeURIComponent(schoolId)}/reopen-subscription`;
    return subscribe
      ? this.#http.post<{ subscribed: boolean }>(url, {})
      : this.#http.delete<{ subscribed: boolean }>(url);
  }
}
