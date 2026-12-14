import { SchoolContext } from '#/shared';
import { computed, EnvironmentInjector, inject, ResourceRef, Service, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { map, of } from 'rxjs';
import { StoreApiService } from './store-api.service';

export type CartLine = {
  id?: string;
  /** STO-001-S08: the child the line is for; null is "Para mí". */
  studentId?: string | null;
  student?: { id: string; firstName: string } | null;
  quantity?: number | null;
  /** The API nests the product under the variant (`line.variant.product`). */
  variant?: {
    label?: string | null;
    stock?: number | null;
    product?: {
      name?: string;
      price?: number | string | null;
      imageUrl?: string | null;
      /** STO-001-S10: `DIGITAL` is an event ticket. */
      fulfillment?: 'PICKUP' | 'DIGITAL';
      eventAt?: string | null;
    } | null;
  } | null;
};

@Service()
export class CartService {
  readonly #resourceInjector = inject(EnvironmentInjector);
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);

  /** Bump to refetch cart after mutations */
  readonly refreshTick = signal(0);

  readonly cart!: ResourceRef<CartLine[] | undefined>;

  constructor() {
    this.cart = rxResource({
      injector: this.#resourceInjector,
      params: () => ({
        schoolId: this.school.currentSchoolId(),
        tick: this.refreshTick(),
      }),
      stream: ({ params }) => {
        if (!params.schoolId) {
          return of([]);
        }
        return this.api
          .myStoreCart(params.schoolId)
          .pipe(map((rows) => (Array.isArray(rows) ? (rows as CartLine[]) : [])));
      },
    });
  }

  /** `value()` throws while the resource is in error (a store that is off answers 404), so read it only with a value. */
  readonly lines = computed(() => (this.cart.hasValue() ? (this.cart.value() ?? []) : []));

  readonly itemCount = computed(() => {
    const lines = this.lines();
    return lines.reduce((sum, l) => sum + (l.quantity ?? 0), 0);
  });

  readonly subtotal = computed(() => {
    const lines = this.lines();
    return lines.reduce((sum, l) => {
      const price = Number(l.variant?.product?.price ?? 0);
      return sum + price * (l.quantity ?? 0);
    }, 0);
  });

  invalidate() {
    this.refreshTick.update((n) => n + 1);
  }
}
