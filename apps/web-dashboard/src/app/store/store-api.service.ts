import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import type { Observable } from 'rxjs';
import type { StoreStatus } from '../core/store';
import type { StoreDeliveryMethodValue, StoreOrderStatusValue, StorePaymentMethodValue, StorePaymentStatusValue } from './store-format';

/** One row of Tiendas (STO-001-S01), as `GET /api/v1/store/manage/schools` answers. */
export type StoreSchoolRow = {
  schoolId: string;
  name: string;
  shortName: string;
  logoUrl: string | null;
  slug: string | null;
  status: StoreStatus;
  /** Return date of a paused store (ISO instant). */
  reopensAt: string | null;
  ordersThisMonth: number;
  openOrders: number;
  /** Names of the store's managers (STO-001-S03). */
  managers: string[];
};

/** A person who manages (or could manage) a store (STO-001-S03). `email` only comes for admins. */
export type StoreManagerPerson = { userId: string; name: string; email: string | null; role: string | null };

/** Settings of one store (STO-001-S02), as `GET /api/v1/store/manage/schools/:id/settings` answers. */
export type StoreSettingsView = {
  schoolId: string;
  schoolName: string;
  status: StoreStatus;
  name: string;
  description: string | null;
  slug: string | null;
  /** The school's currency (STO-001-S05, for prices). */
  currencyCode: string | null;
  pickupEnabled: boolean;
  /** STO-001-S08 BR .13: deliver to the child's classroom. */
  classroomDeliveryEnabled: boolean;
  pickupLocation: string | null;
  pickupHours: string | null;
  cardEnabled: boolean;
  /** STO-001-S09: guardians with a family account can charge the order to it. */
  chargeToAccountEnabled: boolean;
  /** Each new order notifies the managers (STO-001-S03). */
  notifyManagers: boolean;
  /** STO-001-S07: the storefront header shows the school's logo and colour. */
  useSchoolBranding: boolean;
  pauseMessage: string | null;
  reopensAt: string | null;
  openedAt: string | null;
  /** What a draft store still needs before it can open (BR-STO-001.5), in Spanish. */
  missing: string[];
};

export type StoreSettingsPatch = Partial<
  Pick<StoreSettingsView, 'name' | 'description' | 'pickupLocation' | 'pickupHours' | 'slug' | 'notifyManagers' | 'useSchoolBranding' | 'pickupEnabled' | 'classroomDeliveryEnabled' | 'chargeToAccountEnabled' | 'cardEnabled'>
>;

/** What the starter template did (STO-001-S06): products created and template products the store already had. */
export type StoreTemplateResult = { created: number; skipped: number };

export type SlugAvailability = { available: boolean; reason?: 'INVALID' | 'TAKEN' };

/** The four columns of the orders board (STO-001-S04). */
export type StoreOrderStage = 'NEW' | 'PREPARING' | 'READY' | 'DELIVERED_TODAY';

/** One card of the board, as `GET /api/v1/store/admin/orders` answers. */
export type StoreBoardOrder = {
  id: string;
  number: number;
  numberLabel: string;
  buyer: { id: string; name: string };
  /** STO-001-S17: who it is for and where it goes. `forSelf`: no child and the buyer isn't a guardian ("Para sí"). */
  child: { id: string; firstName: string; lastName: string } | null;
  classGroupName: string | null;
  deliveryMethod: StoreDeliveryMethodValue;
  forSelf: boolean;
  itemCount: number;
  total: string | number;
  status: StoreOrderStatusValue;
  paymentStatus: StorePaymentStatusValue;
  createdAt: string;
  readyAt: string | null;
  deliveredAt: string | null;
};

/** The board's filters (STO-001-S17 FR .10): delivery and the group snapshot. Empty is no filter. */
export type StoreBoardFilters = { delivery?: string; group?: string };

export type StoreBoardPage = { items: StoreBoardOrder[]; total: number; currencyCode: string | null };

/** `GET /api/v1/store/admin/orders/classroom-list` (STO-001-S18): ready classroom orders by group. */
export type StoreClassroomList = {
  groups: {
    name: string;
    orders: {
      id: string;
      number: number;
      numberLabel: string;
      childFirstName: string;
      childLastName: string;
      items: { quantity: number; productName: string; variantLabel: string | null }[];
      notes: string | null;
    }[];
  }[];
  total: number;
};

/** An order as `GET /api/v1/store/orders/:id` answers (the buyer's view hides the pickup code until READY). */
export type StoreOrderDetail = {
  id: string;
  number: number;
  numberLabel: string;
  status: StoreOrderStatusValue;
  paymentStatus: StorePaymentStatusValue;
  /** STO-001-S16: how the buyer pays. */
  paymentMethod: StorePaymentMethodValue;
  /** STO-001-S08: how it is delivered, the child it is for (null: "Para mí") and their class group at the time. */
  deliveryMethod: StoreDeliveryMethodValue;
  studentId: string | null;
  studentName: string | null;
  /** The child's last name (STO-001-S17), for the back office. */
  studentLastName?: string | null;
  /** The caller's own purchase as a non-guardian ("Mí"); false for a guardian's order without a child ("—"). */
  forSelf?: boolean;
  classGroupName: string | null;
  total: string | number;
  notes: string | null;
  createdAt: string;
  readyAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  pickupCode: string | null;
  buyer: { id: string; name: string } | null;
  deliveredByName: string | null;
  cancelledByName: string | null;
  currencyCode: string | null;
  pickup: { enabled: boolean; location: string | null; hours: string | null } | null;
  /** The next steps; only for the school's back office. */
  actions: { forward: StoreOrderStatusValue | null; undo: StoreOrderStatusValue | null; cancel: boolean } | null;
  items: {
    id: string;
    quantity: number;
    unitPrice: string | number;
    variantLabel: string | null;
    product?: { name: string; fulfillment?: 'PICKUP' | 'DIGITAL'; eventAt?: string | null } | null;
    /** STO-001-S10: the ticket codes of a digital line, one per unit. */
    tickets?: { id: string; code: string; /** STO-001-S20: when the code was voided by a cancel. */ voidedAt?: string | null }[];
  }[];
  /** STO-001-S20: what was paid on the family-account charge (managers only), for the cancel dialog's refund line. */
  chargePaidAmount?: number | null;
};

/** One of the oldest open orders of Resumen, with its next steps (STO-001-S13). */
export type StoreSummaryOrder = {
  id: string;
  number: number;
  numberLabel: string;
  buyer: { id: string; name: string };
  total: number;
  status: StoreOrderStatusValue;
  paymentStatus: StorePaymentStatusValue;
  createdAt: string;
  actions: { forward: StoreOrderStatusValue | null; undo: StoreOrderStatusValue | null; cancel: boolean };
};

/** `GET /api/v1/store/manage/schools/:id/summary` (STO-001-S13 FR .9). */
export type StoreSummary = {
  schoolId: string;
  schoolName: string;
  status: StoreStatus;
  currencyCode: string | null;
  /** Whether the store charges to the family account (STO-001-S19). */
  familyAccountEnabled: boolean;
  tiles: {
    toPrepare: number;
    newSinceYesterday: number;
    ready: number;
    deliveredToday: number;
    /** Of the Listos, those that go to a classroom (STO-001-S17). */
    readyClassroom: number;
    salesTotal: number;
    salesOrders: number;
    salesPaid: number;
    /** What families still owe on store orders charged to their accounts; null for managers (STO-001-S19). */
    owed: { total: number; orders: number } | null;
  };
  oldestOpen: StoreSummaryOrder[];
  lowStock: { productId: string; productName: string; variantLabel: string; stock: number }[];
  lowStockMore: boolean;
  bestSellers: { productId: string; productName: string; units: number; amount: number }[];
};

/** A category as `GET /api/v1/store/admin/categories` answers (STO-001-S05). */
export type StoreCategoryRow = {
  id: string;
  schoolId: string;
  name: string;
  description: string | null;
  sortOrder: number;
  active: boolean;
};

/** A product of the admin table, as `GET /api/v1/store/admin/products` answers (STO-001-S05 FR .12). */
export type StoreProductRow = {
  id: string;
  schoolId: string;
  categoryId: string | null;
  category: StoreCategoryRow | null;
  name: string;
  description: string | null;
  price: string | number;
  /** The link to show: the uploaded photo's signed link or a legacy http(s) link; null for neither (STO-001-S15). */
  imageUrl: string | null;
  /** There is a photo (or a legacy link) to remove. */
  hasPhoto: boolean;
  active: boolean;
  firstVisibleAt: string | null;
  variants: { id: string; label: string; stock: number; sortOrder: number }[];
  /** Has order lines: it can be hidden, not deleted. */
  hasOrders: boolean;
  /** STO-001-S10: `DIGITAL` is an event ticket with one code per unit. */
  fulfillment: 'PICKUP' | 'DIGITAL';
  /** STO-001-S10: the event's date and time (ISO instant) of a digital product. */
  eventAt: string | null;
  /** A buyer can see it: it is active and its category is none or active. */
  visible: boolean;
};

/** `GET /api/v1/store/admin/products/:id/stats`: the editor's side panel (STO-001-S14 FR .13). */
export type StoreProductStats = {
  totalStock: number;
  soldThisYear: number;
  inOpenOrders: number;
  /** Units in open orders per size, by variant id. */
  openBySize: Record<string, number>;
};

/** A child the caller can buy for (STO-001-S08 BR .12) and how the store can deliver their order (BR .13). */
export type StoreChild = {
  id: string;
  firstName: string;
  classGroupName: string | null;
  deliveryMethods: StoreDeliveryMethodValue[];
};

/** `GET /api/v1/store/checkout/options`: payment, the children (the "Comprando para" chips) and "Para mí". */
export type StoreCheckoutOptionsView = {
  methods: StorePaymentMethodValue[];
  /** STO-001-S10: the cart has a digital line, so pay at pickup isn't offered. */
  hasDigital: boolean;
  /** STO-001-S09 BR .14: why the family account isn't offered, when the store has it on. */
  familyAccountUnavailable: string | null;
  children: StoreChild[];
  canBuyForMe: boolean;
  selfDeliveryMethods: StoreDeliveryMethodValue[];
  pickupLocation: string | null;
  pickupHours: string | null;
};

/** One order per child; what checkout answers. */
export type StoreCheckoutDelivery = { studentId: string | null; method: StoreDeliveryMethodValue };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/**
 * REST client for dashboard store + auth session (replaces GraphQL store operations).
 */
@Service()
export class StoreApiService {
  private readonly http = inject(HttpClient);

  getMe(): Observable<Json> {
    return this.http.get<Json>('/api/v1/auth/me');
  }

  updateThemePreference(themePreference: string): Observable<Json> {
    return this.http.patch<Json>('/api/v1/auth/me/theme', { themePreference });
  }

  publicSchoolsForStore(): Observable<Json[]> {
    return this.http.get<Json[]>('/api/v1/store/public/schools');
  }

  publicSchoolBySlug(slug: string): Observable<Json> {
    return this.http.get<Json>(`/api/v1/store/public/schools/by-slug/${encodeURIComponent(slug)}`);
  }

  publicStoreCategories(schoolId: string): Observable<Json[]> {
    return this.http.get<Json[]>('/api/v1/store/public/categories', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  publicStoreProducts(schoolId: string, search?: string | null, categoryId?: string | null): Observable<Json[]> {
    let p = new HttpParams().set('schoolId', schoolId);
    if (search) p = p.set('search', search);
    if (categoryId) p = p.set('categoryId', categoryId);
    return this.http.get<Json[]>('/api/v1/store/public/products', { params: p });
  }

  publicStoreProduct(id: string): Observable<Json> {
    return this.http.get<Json>(`/api/v1/store/public/products/${encodeURIComponent(id)}`);
  }

  storeCategories(schoolId: string): Observable<Json[]> {
    return this.http.get<Json[]>('/api/v1/store/categories', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  storeCategoriesAdmin(schoolId: string): Observable<StoreCategoryRow[]> {
    return this.http.get<StoreCategoryRow[]>('/api/v1/store/admin/categories', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  storeProducts(schoolId: string, search?: string | null, categoryId?: string | null): Observable<Json[]> {
    let p = new HttpParams().set('schoolId', schoolId);
    if (search) p = p.set('search', search);
    if (categoryId) p = p.set('categoryId', categoryId);
    return this.http.get<Json[]>('/api/v1/store/products', { params: p });
  }

  storeProductsAdmin(schoolId: string): Observable<StoreProductRow[]> {
    return this.http.get<StoreProductRow[]>('/api/v1/store/admin/products', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  storeProductStats(id: string): Observable<StoreProductStats> {
    return this.http.get<StoreProductStats>(`/api/v1/store/admin/products/${encodeURIComponent(id)}/stats`);
  }

  storeProduct(id: string): Observable<Json> {
    return this.http.get<Json>(`/api/v1/store/products/${encodeURIComponent(id)}`);
  }

  myStoreCart(schoolId: string): Observable<Json[]> {
    return this.http.get<Json[]>('/api/v1/store/cart', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  myStoreOrders(schoolId: string): Observable<StoreOrderDetail[]> {
    return this.http.get<StoreOrderDetail[]>('/api/v1/store/orders', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  storeOrder(id: string): Observable<StoreOrderDetail> {
    return this.http.get<StoreOrderDetail>(`/api/v1/store/orders/${encodeURIComponent(id)}`);
  }

  /** One column of the orders board, 50 at a time (STO-001-S04). */
  storeOrdersBoard(
    schoolId: string,
    stage: StoreOrderStage,
    q = '',
    skip = 0,
    filters: StoreBoardFilters = {},
  ): Observable<StoreBoardPage> {
    let params = new HttpParams().set('schoolId', schoolId).set('stage', stage).set('skip', skip);
    if (q.trim()) params = params.set('q', q.trim());
    if (filters.delivery) params = params.set('delivery', filters.delivery);
    if (filters.group) params = params.set('group', filters.group);
    return this.http.get<StoreBoardPage>('/api/v1/store/admin/orders', { params });
  }

  /** The group names the board can filter by (STO-001-S17). */
  storeOrderGroups(schoolId: string): Observable<string[]> {
    return this.http.get<string[]>('/api/v1/store/admin/orders/groups', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  /** The classroom delivery list to print, narrowed by the board's group and search (STO-001-S18). */
  storeClassroomList(schoolId: string, group = '', q = ''): Observable<StoreClassroomList> {
    let params = new HttpParams().set('schoolId', schoolId);
    if (group.trim()) params = params.set('group', group.trim());
    if (q.trim()) params = params.set('q', q.trim());
    return this.http.get<StoreClassroomList>('/api/v1/store/admin/orders/classroom-list', { params });
  }

  addToStoreCart(input: Record<string, unknown>): Observable<Json> {
    return this.http.post<Json>('/api/v1/store/cart/items', input);
  }

  updateStoreCartItem(input: Record<string, unknown>): Observable<Json> {
    return this.http.patch<Json>('/api/v1/store/cart/items', input);
  }

  removeStoreCartItem(cartItemId: string): Observable<Json> {
    return this.http.delete<Json>(`/api/v1/store/cart/items/${encodeURIComponent(cartItemId)}`);
  }

  clearStoreCart(schoolId: string): Observable<Json> {
    return this.http.post<Json>('/api/v1/store/cart/clear', { schoolId });
  }

  /** STO-001-S07: *Avisarme cuando abra* (only while the store is paused). */
  subscribeStoreReopen(schoolId: string): Observable<{ subscribed: boolean }> {
    return this.http.post<{ subscribed: boolean }>(
      `/api/v1/store/schools/${encodeURIComponent(schoolId)}/reopen-subscription`,
      {},
    );
  }

  unsubscribeStoreReopen(schoolId: string): Observable<{ subscribed: boolean }> {
    return this.http.delete<{ subscribed: boolean }>(
      `/api/v1/store/schools/${encodeURIComponent(schoolId)}/reopen-subscription`,
    );
  }

  /** STO-001-S16 BR .14: the payment methods offered to the caller in this store, in order. */
  storeCheckoutOptions(schoolId: string): Observable<StoreCheckoutOptionsView> {
    return this.http.get<StoreCheckoutOptionsView>('/api/v1/store/checkout/options', {
      params: new HttpParams().set('schoolId', schoolId),
    });
  }

  /** STO-001-S16 BR .10: the buyer cancels their own order while it is *Nuevo*. */
  cancelMyStoreOrder(id: string): Observable<StoreOrderDetail> {
    return this.http.post<StoreOrderDetail>(`/api/v1/store/orders/${encodeURIComponent(id)}/cancel`, {});
  }

  checkoutStore(input: Record<string, unknown>): Observable<Json> {
    return this.http.post<Json>('/api/v1/store/checkout', input);
  }

  processStorePayment(input: Record<string, unknown>): Observable<Json> {
    return this.http.post<Json>('/api/v1/store/payments/process', input);
  }

  createStoreCategory(input: Record<string, unknown>): Observable<Json> {
    return this.http.post<Json>('/api/v1/store/admin/categories', input);
  }

  updateStoreCategory(input: Record<string, unknown>): Observable<Json> {
    return this.http.patch<Json>('/api/v1/store/admin/categories', input);
  }

  deleteStoreCategory(id: string): Observable<Json> {
    return this.http.delete<Json>(`/api/v1/store/admin/categories/${encodeURIComponent(id)}`);
  }

  createStoreProduct(input: Record<string, unknown>): Observable<Json> {
    return this.http.post<Json>('/api/v1/store/admin/products', input);
  }

  updateStoreProduct(input: Record<string, unknown>): Observable<Json> {
    return this.http.patch<Json>('/api/v1/store/admin/products', input);
  }

  /** STO-001-S15: sets the product's photo (multipart, field `file`). */
  uploadStoreProductPhoto(id: string, file: File): Observable<StoreProductRow> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<StoreProductRow>(`/api/v1/store/admin/products/${encodeURIComponent(id)}/photo`, form);
  }

  removeStoreProductPhoto(id: string): Observable<StoreProductRow> {
    return this.http.delete<StoreProductRow>(`/api/v1/store/admin/products/${encodeURIComponent(id)}/photo`);
  }

  deleteStoreProduct(id: string): Observable<Json> {
    return this.http.delete<Json>(`/api/v1/store/admin/products/${encodeURIComponent(id)}`);
  }

  updateStoreOrderStatus(input: {
    orderId: string;
    status: StoreOrderStatusValue;
    reason?: string;
  }): Observable<StoreOrderDetail> {
    return this.http.patch<StoreOrderDetail>('/api/v1/store/admin/orders/status', input);
  }

  manageStoreSchools(): Observable<StoreSchoolRow[]> {
    return this.http.get<StoreSchoolRow[]>('/api/v1/store/manage/schools');
  }

  setStoreEnabled(schoolId: string, enabled: boolean): Observable<{ schoolId: string; status: StoreStatus }> {
    return this.http.put<{ schoolId: string; status: StoreStatus }>(
      `/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/enabled`,
      { enabled },
    );
  }

  changeStoreStatus(
    schoolId: string,
    status: StoreStatus,
    extra: { pauseMessage?: string; reopensAt?: string } = {},
  ): Observable<{ schoolId: string; status: StoreStatus; reopensAt?: string | null }> {
    return this.http.post<{ schoolId: string; status: StoreStatus; reopensAt?: string | null }>(
      `/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/status`,
      { status, ...extra },
    );
  }

  /** FR-STO-001.14: adds the uniforms and supplies template, hidden and without price (administration only). */
  applyStoreTemplate(schoolId: string): Observable<StoreTemplateResult> {
    return this.http.post<StoreTemplateResult>(
      `/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/template`,
      {},
    );
  }

  storeSummary(schoolId: string): Observable<StoreSummary> {
    return this.http.get<StoreSummary>(`/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/summary`);
  }

  storeSettings(schoolId: string): Observable<StoreSettingsView> {
    return this.http.get<StoreSettingsView>(`/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/settings`);
  }

  updateStoreSettings(schoolId: string, patch: StoreSettingsPatch): Observable<StoreSettingsView> {
    return this.http.patch<StoreSettingsView>(
      `/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/settings`,
      patch,
    );
  }

  slugAvailability(schoolId: string, slug: string): Observable<SlugAvailability> {
    return this.http.get<SlugAvailability>('/api/v1/store/manage/slug-availability', {
      params: new HttpParams().set('schoolId', schoolId).set('slug', slug),
    });
  }

  /** STO-001-S03: the managers of a store, the people who could be added (admins) and the changes (admins). */
  storeManagers(schoolId: string): Observable<StoreManagerPerson[]> {
    return this.http.get<StoreManagerPerson[]>(managersUrl(schoolId));
  }

  storeManagerCandidates(schoolId: string): Observable<StoreManagerPerson[]> {
    return this.http.get<StoreManagerPerson[]>(`${managersUrl(schoolId)}/candidates`);
  }

  addStoreManager(schoolId: string, userId: string): Observable<StoreManagerPerson[]> {
    return this.http.post<StoreManagerPerson[]>(managersUrl(schoolId), { userId });
  }

  removeStoreManager(schoolId: string, userId: string): Observable<StoreManagerPerson[]> {
    return this.http.delete<StoreManagerPerson[]>(`${managersUrl(schoolId)}/${encodeURIComponent(userId)}`);
  }
}

const managersUrl = (schoolId: string) => `/api/v1/store/manage/schools/${encodeURIComponent(schoolId)}/managers`;
