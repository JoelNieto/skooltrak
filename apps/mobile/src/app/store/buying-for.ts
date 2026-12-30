import { computed, inject, Injectable, signal } from '@angular/core';
import { Session } from '../core/session';
import { StoreCart } from './store-cart';

/**
 * STO-001-S12, FR-STO-001.16: which child the guardian is buying for in the open store. The children are those
 * `checkout/options` lists (linked, in this school, actively enrolled: BR .12). The choice is kept per school until
 * the app closes or the guardian signs out, and never filters the catalog.
 */
@Injectable({ providedIn: 'root' })
export class BuyingFor {
  readonly #cart = inject(StoreCart);
  readonly #picked = signal<Record<string, string>>({});

  readonly children = computed(() => this.#cart.offered()?.children ?? []);
  /** The child picked in this store if still there, else the first one. */
  readonly child = computed(() => {
    const picked = this.#picked()[this.#cart.schoolId() ?? ''];
    const children = this.children();
    return children.find((c) => c.id === picked) ?? children[0] ?? null;
  });
  readonly studentId = computed(() => this.child()?.id ?? null);
  /** The options are in and list nobody. */
  readonly nobody = computed(() => !!this.#cart.offered() && !this.children().length);

  constructor() {
    inject(Session).signedOut.subscribe(() => this.#picked.set({}));
  }

  choose(studentId: string): void {
    const schoolId = this.#cart.schoolId();
    if (schoolId) this.#picked.update((p) => ({ ...p, [schoolId]: studentId }));
  }
}
