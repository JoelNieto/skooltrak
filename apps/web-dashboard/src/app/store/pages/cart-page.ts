import { SchoolContext } from '#/shared';
import { Alert, Button, Card, CardBody, Toast } from '#/ui';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartLine, CartService } from '../cart.service';
import { StoreApiService } from '../store-api.service';
import { Storefront } from '../storefront.service';

@Component({
  selector: 'app-cart-page',
  imports: [Alert, Card, CardBody, Button, RouterLink],
  template: `
    <h2 class="text-xl font-semibold mb-4">Carrito</h2>
    @if (!school.currentSchoolId()) {
      <div uiAlert tone="warning">Selecciona una escuela.</div>
    } @else if (!lines().length) {
      <p class="text-ink-muted mb-4">Tu carrito está vacío.</p>
      <a uiButton variant="primary" [routerLink]="['..']">Seguir comprando</a>
    } @else {
      <div class="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <ul uiCard class="divide-y divide-line" data-testid="cart-lines">
          @for (line of lines(); track line.id) {
            <li class="flex flex-wrap items-center justify-between gap-3 p-4" data-testid="cart-line">
              <div class="min-w-0 flex-1">
                <p class="font-medium text-ink-strong">{{ line.product?.name }}</p>
                @if (line.variant?.label) {
                  <p class="text-sm text-ink-muted">Talla: {{ line.variant?.label }}</p>
                }
                <p class="text-sm text-ink-muted">{{ formatPrice(line.product?.price) }} c/u</p>
              </div>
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
  protected readonly school = inject(SchoolContext);
  private readonly cart = inject(CartService);
  private readonly api = inject(StoreApiService);
  private readonly toast = inject(Toast);
  protected readonly paused = inject(Storefront).paused;

  protected lines = () => this.cart.lines();
  protected total = () => this.cart.subtotal();

  protected formatPrice(price: unknown): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: this.school.currencyCode(),
    }).format(Number(price));
  }

  protected lineSubtotal(line: { quantity?: number | null; product?: { price?: unknown } | null }): number {
    return Number(line.product?.price ?? 0) * (line.quantity ?? 0);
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
