import { SchoolContext } from '#/shared';
import { computed, EnvironmentInjector, inject, Service, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { STORE_TEXTS } from './i18n/store.texts';
import { StoreApiService, type StoreCheckoutOptionsView } from './store-api.service';
import { FOR_ME } from './store-format';
import { Storefront } from './storefront.service';

const key = (schoolId: string) => `store-buying-for:${schoolId}`;

/**
 * STO-001-S08 FR .16: who the caller is buying for in this store, chosen with the header chips. The children come from
 * `checkout/options`; the choice is kept for the visit (session storage, per school) and never filters the catalog.
 */
@Service()
export class BuyingFor {
  readonly #injector = inject(EnvironmentInjector);
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);
  private readonly storefront = inject(Storefront);
  private readonly t = inject(I18n).area(STORE_TEXTS);

  private readonly tick = signal(0);
  private readonly picked = signal<string | null>(null);

  // Primitives, so a change elsewhere in the storefront info (the reopen notice) doesn't reload the options.
  private readonly status = computed(() => this.storefront.info()?.status ?? null);

  readonly options = rxResource({
    injector: this.#injector,
    params: () => ({
      schoolId: this.school.currentSchoolId(),
      status: this.status(),
      canBuy: this.storefront.canBuy(),
      tick: this.tick(),
    }),
    stream: ({ params }) =>
      !params.schoolId || !params.status || !params.canBuy
        ? of(null)
        : this.api.storeCheckoutOptions(params.schoolId).pipe(catchError(() => of(null))),
  });

  readonly data = computed<StoreCheckoutOptionsView | null>(() => (this.options.hasValue() ? (this.options.value() ?? null) : null));
  readonly children = computed(() => this.data()?.children ?? []);
  readonly canBuyForMe = computed(() => this.data()?.canBuyForMe ?? false);

  /** The chips: each buyable child, then "Para mí" when the caller can buy for themselves. */
  readonly choices = computed(() => [
    ...this.children().map((c) => ({ id: c.id, label: c.firstName })),
    ...(this.canBuyForMe() && this.children().length > 0 ? [{ id: FOR_ME, label: this.t('forMe') }] : []),
  ]);

  /** Chips show for a guardian (a single child shows its name, with no choice). Teachers and staff see nothing. */
  readonly visible = computed(() => this.children().length > 0);

  /** The current choice: the saved one if still valid, else the first child, else "Para mí". */
  readonly choice = computed(() => {
    const ids = this.choices().map((c) => c.id);
    const saved = this.picked() ?? this.read();
    if (saved && ids.includes(saved)) return saved;
    if (ids.length) return ids[0];
    return this.canBuyForMe() ? FOR_ME : null;
  });

  /** The `studentId` to send when adding to the cart: a child's id, or null for "Para mí". */
  readonly studentId = computed(() => {
    const c = this.choice();
    return c && c !== FOR_ME ? c : null;
  });

  readonly chosenName = computed(() => this.choices().find((c) => c.id === this.choice())?.label ?? null);

  choose(id: string): void {
    this.picked.set(id);
    const schoolId = this.school.currentSchoolId();
    if (schoolId) {
      try {
        sessionStorage.setItem(key(schoolId), id);
      } catch {
        // Storage can be blocked; the choice then lasts as long as the page.
      }
    }
  }

  reload(): void {
    this.tick.update((n) => n + 1);
  }

  private read(): string | null {
    const schoolId = this.school.currentSchoolId();
    if (!schoolId) return null;
    try {
      return sessionStorage.getItem(key(schoolId));
    } catch {
      return null;
    }
  }
}
