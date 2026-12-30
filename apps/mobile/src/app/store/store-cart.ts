import { StoreCartLine } from '@/shared';
import { computed, inject, Injectable, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, Observable } from 'rxjs';
import { Session } from '../core/session';
import { StoreApi } from './store-api';

/**
 * STO-001-S12, FR-STO-001.16 / .18: the guardian's cart in one store, and what checkout offers for what is in it.
 * The methods depend on the lines, so both reload after every change. Neither is kept on the phone: they say
 * which children have a family account (BR-MOB-003.4).
 */
@Injectable({ providedIn: 'root' })
export class StoreCart {
  readonly #api = inject(StoreApi);
  readonly #schoolId = signal<string | null>(null);
  readonly #writing = signal(false);

  readonly schoolId = this.#schoolId.asReadonly();
  /** A change is on its way: the controls wait, so two never cross. */
  readonly writing = this.#writing.asReadonly();

  readonly cart = rxResource({
    params: () => this.#schoolId() ?? undefined,
    stream: ({ params }) => this.#api.cart(params),
  });
  readonly options = rxResource({
    params: () => this.#schoolId() ?? undefined,
    stream: ({ params }) => this.#api.checkoutOptions(params),
  });

  /** `value()` throws while a resource is in error, so they are read only with a value. */
  readonly lines = computed<StoreCartLine[]>(() => (this.cart.hasValue() ? this.cart.value() : []));
  readonly offered = computed(() => (this.options.hasValue() ? this.options.value() : null));
  readonly count = computed(() => this.lines().reduce((sum, l) => sum + l.quantity, 0));
  readonly total = computed(() => this.lines().reduce((sum, l) => sum + Number(l.variant.product.price) * l.quantity, 0));
  /** The options answer for the lines on screen: nothing changing and nothing on its way. */
  readonly settled = computed(
    () => !this.#writing() && !this.cart.isLoading() && !this.options.isLoading() && this.cart.hasValue() && this.options.hasValue(),
  );

  constructor() {
    inject(Session).signedOut.subscribe(() => this.#schoolId.set(null));
  }

  /** Each store screen opens its store's cart: loads it, or refreshes it when it is the one already open. */
  open(schoolId: string): void {
    if (untracked(this.#schoolId) === schoolId) this.reload();
    else this.#schoolId.set(schoolId);
  }

  reload(): void {
    this.cart.reload();
    this.options.reload();
  }

  add(variantId: string, quantity: number, studentId: string): Promise<unknown> {
    return this.#write(this.#api.addToCart({ variantId, quantity, studentId }));
  }

  setQuantity(cartItemId: string, quantity: number): Promise<unknown> {
    return this.#write(this.#api.updateCartItem({ cartItemId, quantity }));
  }

  /** The API merges it into the child's line of the same size, if there is one. */
  move(cartItemId: string, studentId: string): Promise<unknown> {
    return this.#write(this.#api.updateCartItem({ cartItemId, studentId }));
  }

  remove(cartItemId: string): Promise<unknown> {
    return this.#write(this.#api.removeCartItem(cartItemId));
  }

  clear(schoolId: string): Promise<unknown> {
    return this.#write(this.#api.clearCart(schoolId));
  }

  /** Reloads whatever the answer: a refusal means the cart on screen is out of date. */
  async #write(request: Observable<unknown>): Promise<unknown> {
    this.#writing.set(true);
    try {
      return await firstValueFrom(request);
    } finally {
      this.#writing.set(false);
      this.reload();
    }
  }
}
