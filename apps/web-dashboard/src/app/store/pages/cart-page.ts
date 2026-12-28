import { SchoolContext } from '#/shared';
import { Alert, Button, Card, CardBody, Toast, UiSelect, Formats } from '#/ui';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BuyingFor, FOR_ME } from '../buying-for.service';
import { CartLine, CartService } from '../cart.service';
import { StoreApiService } from '../store-api.service';
import { forText } from '../store-format';
import { Storefront } from '../storefront.service';

@Component({
  selector: 'app-cart-page',
  imports: [Alert, Card, CardBody, Button, RouterLink, UiSelect],
  template: `
    <h2 class="text-xl font-semibold mb-4">Carrito</h2>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else if (!lines().length) {
      <p class="text-ink-muted mb-4">Tu carrito está vacío.</p>
      <a uiButton variant="primary" [routerLink]="['..']">Seguir comprando</a>
    } @else {
      <div class="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div class="space-y-4" data-testid="cart-lines">
          @for (group of groups(); track group.key) {
            <section uiCard data-testid="cart-group">
              <h3 class="border-b border-line px-4 py-3 font-semibold text-ink-strong" data-testid="cart-group-title">
                {{ group.title }}
              </h3>
              <ul class="divide-y divide-line">
                @for (line of group.lines; track line.id) {
                  <li class="flex flex-wrap items-center justify-between gap-3 p-4" data-testid="cart-line">
                    <div class="min-w-0 flex-1">
                      <p class="font-medium text-ink-strong">{{ line.variant?.product?.name }}</p>
                      @if (line.variant?.label) {
                        <p class="text-sm text-ink-muted">Talla: {{ line.variant?.label }}</p>
                      }
                      <p class="text-sm text-ink-muted">{{ formatPrice(line.variant?.product?.price) }} c/u</p>
                    </div>
                    @if (moveChoices().length > 1) {
                      <select
                        uiSelect
                        class="w-32"
                        aria-label="Para"
                        data-testid="cart-move"
                        [value]="line.studentId ?? forMe"
                        (change)="move(line, $any($event.target).value)"
                      >
                        @for (c of moveChoices(); track c.id) {
                          <option [value]="c.id" [selected]="c.id === (line.studentId ?? forMe)">{{ c.label }}</option>
                        }
                      </select>
                    }
                    <div class="join">
                      <button
                        uiButton
                        size="sm"
                        type="button"
                        class="join-item"
                        aria-label="Quitar una unidad"
                        (click)="setQty(line, (line.quantity ?? 0) - 1)"
                      >
                        −
                      </button>
                      <span
                        class="join-item inline-flex h-8 min-w-10 items-center justify-center border-y border-line bg-surface-1 px-3 text-sm font-medium type-num"
                        aria-live="polite"
                        >{{ line.quantity }}</span
                      >
                      <button
                        uiButton
                        size="sm"
                        type="button"
                        class="join-item"
                        aria-label="Agregar una unidad"
                        (click)="setQty(line, (line.quantity ?? 0) + 1)"
                      >
                        +
                      </button>
                    </div>
                    <p class="w-24 text-right font-semibold type-num">{{ formatPrice(lineSubtotal(line)) }}</p>
                    <button uiButton variant="ghost" size="sm" type="button" (click)="remove(line.id!)">Quitar</button>
                  </li>
                }
              </ul>
            </section>
          }
        </div>
        <aside uiCard>
          <div uiCardBody class="gap-3">
            <p class="flex items-baseline justify-between text-lg font-semibold">
              <span>Total</span>
              <span class="type-num" data-testid="cart-total">{{ formatPrice(total()) }}</span>
            </p>
            @if (paused()) {
              <button uiButton variant="primary" type="button" disabled data-testid="cart-continue">Continuar</button>
            } @else {
              <a uiButton variant="primary" [routerLink]="['..', 'checkout']" data-testid="cart-continue">Continuar</a>
            }
            <a uiButton variant="ghost" size="sm" [routerLink]="['..']">Seguir comprando</a>
            <button uiButton variant="ghost" size="sm" type="button" (click)="clear()">Vaciar carrito</button>
          </div>
        </aside>
      </div>
    }
  `,
})
export default class CartPage {
  protected readonly formats = inject(Formats);
  protected readonly school = inject(SchoolContext);
  private readonly cart = inject(CartService);
  private readonly api = inject(StoreApiService);
  private readonly toast = inject(Toast);
  protected readonly paused = inject(Storefront).paused;

  private readonly buyingFor = inject(BuyingFor);
  protected readonly forMe = FOR_ME;
  protected lines = () => this.cart.lines();

  /** STO-001-S08: the lines under "Para Ana", "Para Beto" and "Para mí" (last). */
  protected readonly groups = computed(() => {
    const byKey = new Map<string, { key: string; title: string; lines: CartLine[] }>();
    for (const line of this.cart.lines()) {
      const key = line.studentId ?? FOR_ME;
      const group = byKey.get(key) ?? { key, title: forText(line.student?.firstName), lines: [] };
      group.lines.push(line);
      byKey.set(key, group);
    }
    return [...byKey.values()].sort((a, b) => (a.key === FOR_ME ? 1 : b.key === FOR_ME ? -1 : a.title.localeCompare(b.title)));
  });

  /** Where a line can move to: the caller's children, and "Para mí" when they can buy for themselves. */
  protected readonly moveChoices = this.buyingFor.choices;
  protected total = () => this.cart.subtotal();

  protected formatPrice(price: number | string | null | undefined): string {
    return this.formats.current().money(price ?? 0, this.school.currencyCode());
  }

  protected lineSubtotal(line: CartLine): number {
    return Number(line.variant?.product?.price ?? 0) * (line.quantity ?? 0);
  }

  protected setQty(line: CartLine, q: number) {
    if (q < 1) return;
    if (q > (line.variant?.stock ?? 0)) {
      this.toast.showWarning('Stock insuficiente');
      return;
    }
    const cartItemId = line.id;
    if (!cartItemId) return;
    this.api.updateStoreCartItem({ cartItemId, quantity: q }).subscribe({
      next: () => this.cart.invalidate(),
      error: (e: Error) => this.toast.showError(e.message),
    });
  }

  /** Moves a line to another child; the API merges it into a line of the same size and checks stock on the total. */
  protected move(line: CartLine, to: string) {
    const cartItemId = line.id;
    if (!cartItemId || to === (line.studentId ?? FOR_ME)) return;
    this.api.updateStoreCartItem({ cartItemId, studentId: to === FOR_ME ? null : to }).subscribe({
      next: () => this.cart.invalidate(),
      error: (e: { error?: { message?: string }; message: string }) => {
        this.toast.showError(e?.error?.message ?? e.message);
        this.cart.invalidate();
      },
    });
  }

  protected remove(id: string) {
    this.api.removeStoreCartItem(id).subscribe({
      next: () => this.cart.invalidate(),
      error: (e: Error) => this.toast.showError(e.message),
    });
  }

  protected clear() {
    const sid = this.school.currentSchoolId();
    if (!sid) return;
    this.api.clearStoreCart(sid).subscribe({
      next: () => this.cart.invalidate(),
      error: (e: Error) => this.toast.showError(e.message),
    });
  }
}
