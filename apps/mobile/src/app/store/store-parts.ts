import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { Icon } from '#/ui/icon';
import { Sheet, SheetFooter } from '#/ui/sheet';
import { StoreBuyerOrder, StoreBuyerOrderItem } from '@/shared';
import { Component, computed, inject, input, model, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { BuyingFor } from './buying-for';
import { StoreCart } from './store-cart';
import { TRACKER_STEPS, trackerStep } from './store-views';

/** FR-STO-001.16: the *Comprando para* chips. One child reads as a sentence; with none there is nothing. */
@Component({
  selector: 'mob-buying-for',
  imports: [Chip],
  template: `
    @if (buying.children().length > 1) {
      <div class="flex flex-wrap items-center gap-2" data-testid="buying-for">
        <span id="buying-for-label" class="text-sm font-semibold">Comprando para</span>
        <div role="radiogroup" aria-labelledby="buying-for-label" class="flex flex-wrap gap-2">
          @for (c of buying.children(); track c.id) {
            <button
              uiChip
              radio
              type="button"
              class="min-h-11"
              data-testid="buying-for-child"
              [pressed]="buying.studentId() === c.id"
              (click)="choose(c.id)"
            >
              {{ c.firstName }}
            </button>
          }
        </div>
      </div>
    } @else if (buying.child(); as only) {
      <p class="m-0 text-sm font-semibold" data-testid="buying-for">Comprando para {{ only.firstName }}</p>
    }
  `,
})
export class BuyingForChips {
  protected readonly buying = inject(BuyingFor);
  readonly #haptics = inject(Haptics);

  protected choose(studentId: string): void {
    if (studentId === this.buying.studentId()) return;
    this.buying.choose(studentId);
    this.#haptics.selection();
  }
}

/** The cart in the title bar, with its number of units. */
@Component({
  selector: 'mob-cart-link',
  imports: [Icon, RouterLink],
  template: `
    <a
      class="relative grid size-11 place-items-center rounded-full text-xl text-inherit"
      data-testid="cart-link"
      [routerLink]="['/store', slug(), 'cart']"
      [attr.aria-label]="label()"
    >
      <ui-icon name="shopping-cart" />
      @if (cart.count(); as n) {
        <span
          class="type-num absolute end-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-action px-1 text-xs font-bold text-action-content"
          data-testid="cart-count"
          aria-hidden="true"
          >{{ n > 99 ? '99+' : n }}</span
        >
      }
    </a>
  `,
})
export class CartLink {
  readonly slug = input.required<string>();
  protected readonly cart = inject(StoreCart);
  protected readonly label = computed(() => {
    const n = this.cart.count();
    return n ? `Carrito, ${n} ${n === 1 ? 'artículo' : 'artículos'}` : 'Carrito';
  });
}

/** − n +, from 1 to `max`. */
@Component({
  selector: 'mob-quantity',
  imports: [Button, Icon],
  host: { class: 'flex items-center gap-1', role: 'group', '[attr.aria-label]': 'label()' },
  template: `
    <button
      uiButton
      iconOnly
      type="button"
      class="size-11"
      aria-label="Quitar una unidad"
      data-testid="quantity-less"
      [disabled]="disabled() || value() <= 1"
      (click)="changed.emit(value() - 1)"
    >
      <ui-icon name="minus" />
    </button>
    <span class="type-num min-w-8 text-center font-semibold" aria-live="polite" data-testid="quantity">{{ value() }}</span>
    <button
      uiButton
      iconOnly
      type="button"
      class="size-11"
      aria-label="Agregar una unidad"
      data-testid="quantity-more"
      [disabled]="disabled() || value() >= max()"
      (click)="changed.emit(value() + 1)"
    >
      <ui-icon name="plus" />
    </button>
  `,
})
export class Quantity {
  readonly value = input.required<number>();
  readonly max = input.required<number>();
  readonly disabled = input(false);
  readonly label = input('Cantidad');
  readonly changed = output<number>();
}

/**
 * The bar pinned to the bottom of a full-screen store page, above the home indicator. It keeps its place in the
 * page, so nothing ends up behind it however tall it grows. Says why its buttons are off while offline.
 */
@Component({
  selector: 'mob-store-actions',
  host: { class: 'sticky bottom-0 z-9 mt-auto flex flex-col gap-2 border-t border-line bg-surface-1 px-4 pt-3' },
  template: `
    @if (connectivity.offline()) {
      <p class="m-0 text-center text-xs text-ink-muted" data-testid="offline-note">{{ offlineAction }}</p>
    }
    <ng-content />
  `,
  styles: `
    /* The frame leaves the safe area under the page: the bar covers it. */
    :host {
      margin-bottom: calc(-1 * env(safe-area-inset-bottom));
      padding-bottom: calc(env(safe-area-inset-bottom) + 0.75rem);
    }
  `,
})
export class StoreActions {
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;
}

/** Asks before something that can't be undone. */
@Component({
  selector: 'mob-store-confirm',
  imports: [Button, Sheet, SheetFooter],
  host: { class: 'contents' },
  template: `
    <ui-sheet [title]="title()" size="fit" [(open)]="open">
      <p class="m-0 px-4 pb-4 text-ink-muted">{{ text() }}</p>
      <div uiSheetFooter>
        <div class="flex gap-2">
          <button uiButton variant="ghost" type="button" class="min-h-11 flex-1" (click)="open.set(false)">Volver</button>
          <button uiButton variant="danger" type="button" class="min-h-11 flex-1" data-testid="confirm-yes" (click)="yes()">
            {{ action() }}
          </button>
        </div>
      </div>
    </ui-sheet>
  `,
})
export class StoreConfirm {
  readonly title = input.required<string>();
  readonly text = input.required<string>();
  readonly action = input.required<string>();
  readonly open = model(false);
  readonly confirmed = output<void>();

  protected yes(): void {
    this.open.set(false);
    this.confirmed.emit();
  }
}

/** FR-STO-001.19: *Recibido · Preparando · Listo · Entregado*; nothing for a cancelled or digital order. */
@Component({
  selector: 'mob-order-tracker',
  template: `
    @if (step() !== null) {
      <ol class="tracker" aria-label="Seguimiento" data-testid="tracker">
        @for (label of steps; track label; let i = $index) {
          <li [class.reached]="i <= step()!" [attr.aria-current]="i === step() ? 'step' : null">{{ label }}</li>
        }
      </ol>
    }
  `,
  styles: `
    .tracker {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.25rem;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
      text-align: center;
    }
    li {
      padding-top: 0.5rem;
      border-top: 4px solid var(--ui-line);
    }
    li.reached {
      border-color: var(--ui-action);
      color: var(--ui-ink-strong);
    }
    li[aria-current] {
      font-weight: 700;
    }
  `,
})
export class OrderTracker {
  readonly order = input.required<Pick<StoreBuyerOrder, 'status' | 'deliveryMethod'>>();
  protected readonly step = computed(() => trackerStep(this.order()));
  protected readonly steps = TRACKER_STEPS;
}

/** BR-STO-001.17: the codes of a ticket line, the voided ones as *Anulada*. */
@Component({
  selector: 'mob-order-tickets',
  template: `
    @if (tickets().length) {
      <ul aria-label="Códigos de las entradas">
        @for (t of tickets(); track t.id) {
          <li data-testid="ticket-code">
            <span class="ticket type-num" [class.void]="t.voidedAt">{{ t.code }}</span>
            @if (t.voidedAt) {
              <span class="voided" data-testid="ticket-voided">Anulada</span>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    ul {
      margin: 0.25rem 0 0;
      padding: 0;
      list-style: none;
    }
    .ticket {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 1.25rem;
      font-weight: 700;
      letter-spacing: 0.15em;
    }
    .void {
      text-decoration: line-through;
      opacity: 0.6;
    }
    .voided {
      margin-left: 0.5rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--color-error);
    }
  `,
})
export class OrderTickets {
  readonly items = input.required<Pick<StoreBuyerOrderItem, 'tickets'>[]>();
  protected readonly tickets = computed(() => this.items().flatMap((i) => i.tickets));
}
