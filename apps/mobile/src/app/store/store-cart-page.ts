import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { UiField, UiInput, UiRadio, UiSelect } from '#/ui/field';
import { Icon } from '#/ui/icon';
import {
  deliveryGroups,
  digitalGroups,
  formatMoney,
  groupByChild,
  isEventEnded,
  noMethodsText,
  PAYMENT_METHOD_HINT,
  PAYMENT_METHOD_LABEL,
  STORE_NOTE_MAX,
  StoreCartLine,
  StoreDeliveryMethodValue,
  StorePaymentMethodValue,
} from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { ListSkeleton } from '../core/list-skeleton';
import { refreshable } from '../core/screen-refresh';
import { StoreApi } from './store-api';
import { StoreBar } from './store-bar';
import { StoreCart } from './store-cart';
import { noAnswer, storeErrorText } from './store-errors';
import { Quantity, StoreActions, StoreConfirm } from './store-parts';
import { StorePhoto } from './store-photo';

const CHECKOUT_FAILED = 'No se pudo confirmar el pedido. Intenta de nuevo.';

/**
 * STO-001-S12, FR-STO-001.17 / .18 / .23: the cart and the checkout on one full screen: the lines by child, how each
 * child receives theirs, a note, how it is paid, and one button. Card is the store's mock payment (BR .14).
 *
 * One cart never becomes two orders: the button is off until the answer, and a checkout is never sent again on its
 * own. When no answer comes, the cart tells: empty means the order went through (checkout empties it).
 */
@Component({
  selector: 'mob-store-cart-page',
  imports: [
    Alert,
    Badge,
    Button,
    EmptyState,
    Icon,
    ListSkeleton,
    Quantity,
    RouterLink,
    StoreActions,
    StoreBar,
    StoreConfirm,
    StorePhoto,
    UiField,
    UiInput,
    UiRadio,
    UiSelect,
  ],
  template: `
    <div class="page" data-testid="store-cart">
      <mob-store-bar title="Carrito" [fallback]="'/store/' + slug()">
        @if (lines().length) {
          <button uiButton variant="ghost" size="sm" type="button" data-testid="cart-clear" [disabled]="locked()" (click)="clearing.set(true)">
            Vaciar carrito
          </button>
        }
      </mob-store-bar>

      @if (unavailable()) {
        <div class="mx">
          <lib-empty-state data-testid="store-unavailable" icon="store" color="neutral" title="Esta tienda no está disponible." />
        </div>
      } @else if (failed()) {
        <div uiAlert tone="danger" class="mx" data-testid="cart-failed">
          <ui-icon [name]="connectivity.offline() ? 'wifi-off' : 'circle-alert'" />
          <span>{{ connectivity.offline() ? 'Sin conexión' : 'No se pudo cargar el carrito.' }}</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="reload()">Reintentar</button>
        </div>
      } @else if (!cart.cart.hasValue()) {
        <mob-list-skeleton class="mx" label="Cargando carrito" />
      } @else if (!lines().length) {
        <div class="mx empty" data-testid="cart-empty">
          <lib-empty-state icon="shopping-cart" color="neutral" title="No hay artículos en el carrito." />
          <a uiButton variant="primary" [routerLink]="['/store', slug()]">Seguir comprando</a>
        </div>
      } @else {
        @if (paused()) {
          <div uiAlert tone="warning" class="mx" data-testid="store-paused">
            <ui-icon name="hourglass" />
            <span>La tienda está en pausa. Puedes quitar artículos, pero no comprar hasta que abra.</span>
          </div>
        }

        @for (group of groups(); track group.key) {
          <section class="mx" [attr.aria-label]="group.title" data-testid="cart-group">
            <h2 class="h">{{ group.title }}</h2>
            <ul class="inset-list">
              @for (line of group.lines; track line.id) {
                <li class="line" data-testid="cart-line">
                  <span class="photo"><mob-store-photo [src]="line.variant.product.imageUrl" [alt]="line.variant.product.name" /></span>
                  <div class="body">
                    <p class="between strong">
                      <span class="name">{{ line.variant.product.name }}</span>
                      <span class="type-num" data-testid="line-total">{{ money(price(line) * line.quantity) }}</span>
                    </p>
                    <p class="sub">
                      {{ line.variant.product.fulfillment === 'DIGITAL' ? '' : 'Talla ' + line.variant.label + ' · ' }}{{ money(price(line)) }} c/u
                    </p>
                    @if (ended(line)) {
                      <span uiBadge tone="neutral" size="sm" data-testid="badge-event-ended">Evento finalizado</span>
                    }
                    @if (moveChoices(line); as choices) {
                      <label class="move">
                        <span class="sub">Para</span>
                        <select #to uiSelect data-testid="cart-move" [disabled]="frozen()" (change)="move(line, to)">
                          @for (c of choices; track c.id) {
                            <option [value]="c.id" [selected]="c.id === line.studentId">{{ c.firstName }}</option>
                          }
                        </select>
                      </label>
                    }
                    <div class="between">
                      <mob-quantity
                        [label]="'Cantidad de ' + line.variant.product.name"
                        [value]="line.quantity"
                        [max]="line.variant.stock"
                        [disabled]="frozen()"
                        (changed)="change(cart.setQuantity(line.id, $event))"
                      />
                      <button
                        uiButton
                        variant="ghost"
                        size="sm"
                        type="button"
                        class="min-h-11"
                        data-testid="cart-remove"
                        [attr.aria-label]="'Quitar ' + line.variant.product.name"
                        [disabled]="locked()"
                        (click)="change(cart.remove(line.id))"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                </li>
              }
            </ul>
          </section>
        }

        @if (cart.offered(); as options) {
          @for (g of deliveries(); track g.key) {
            <fieldset class="mx" data-testid="delivery">
              <legend class="h">Entrega · {{ g.title }}</legend>
              @for (m of g.methods; track m) {
                <label class="choice" [attr.data-testid]="'delivery-' + m">
                  <input
                    uiRadio
                    type="radio"
                    [name]="'delivery-' + g.key"
                    [value]="m"
                    [checked]="g.method === m"
                    [disabled]="frozen()"
                    (change)="pickDelivery(g.key, m)"
                  />
                  <span class="strong">{{ g.labels[m] }}</span>
                </label>
              } @empty {
                <div uiAlert tone="warning" data-testid="delivery-blocked"><ui-icon name="circle-alert" />{{ g.blocked }}</div>
              }
            </fieldset>
          }
          @for (g of tickets(); track g.key) {
            <div class="mx" data-testid="delivery-digital">
              <p class="h">Entradas · {{ g.title }}</p>
              <p class="sub">Entrega digital: verás los códigos al confirmar.</p>
            </div>
          }

          <ui-field class="mx" label="Nota para la tienda" [optional]="true" [hint]="note().length + ' / ' + noteMax">
            <textarea
              uiInput
              rows="2"
              data-testid="cart-note"
              [attr.maxlength]="noteMax"
              [disabled]="frozen()"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
            ></textarea>
          </ui-field>

          <fieldset class="mx">
            <legend class="h">Cómo pagas</legend>
            @if (options.familyAccountUnavailable; as why) {
              <p class="sub" data-testid="family-unavailable">{{ why }}</p>
            }
            @for (m of options.methods; track m) {
              <label class="choice" [attr.data-testid]="'method-' + m">
                <input
                  uiRadio
                  type="radio"
                  name="payment-method"
                  [value]="m"
                  [checked]="method() === m"
                  [disabled]="frozen()"
                  (change)="chosen.set(m)"
                />
                <span>
                  <span class="block strong">{{ methodLabel(m) }}</span>
                  <span class="block sub">{{ hints[m] }}</span>
                </span>
              </label>
            } @empty {
              <div uiAlert tone="warning" data-testid="no-methods"><ui-icon name="circle-alert" />{{ noMethods(options.hasDigital) }}</div>
            }
          </fieldset>
        } @else if (cart.options.error()) {
          <div uiAlert tone="danger" class="mx" data-testid="options-failed">
            <ui-icon name="circle-alert" />
            <span>No se pudieron cargar la entrega y el pago.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="reload()">Reintentar</button>
          </div>
        }

        <mob-store-actions>
          @switch (outcome()) {
            @case ('unknown') {
              <div uiAlert tone="warning" role="alert" data-testid="checkout-unknown">
                <ui-icon name="wifi-off" />
                <span>Se perdió la conexión y no sabemos si tu pedido llegó. Lo comprobamos antes de volver a enviarlo.</span>
                <button uiButton variant="ghost" size="sm" type="button" data-testid="check-again" [disabled]="busy()" (click)="findOut()">
                  Reintentar
                </button>
              </div>
            }
            @case ('unsent') {
              <div uiAlert tone="warning" role="alert" data-testid="checkout-unsent">
                <ui-icon name="circle-alert" />
                <span>Tu pedido no se envió. Tu carrito sigue igual.</span>
                <button uiButton variant="ghost" size="sm" type="button" data-testid="send-again" [disabled]="!ready()" (click)="submit()">
                  Reintentar
                </button>
              </div>
            }
          }
          @if (error(); as text) {
            <div uiAlert tone="danger" role="alert" data-testid="cart-error"><ui-icon name="circle-alert" />{{ text }}</div>
          }
          <p class="between strong">
            <span>Total</span>
            <span class="total type-num" data-testid="cart-total">{{ money(cart.total()) }}</span>
          </p>
          <button
            uiButton
            variant="primary"
            size="lg"
            type="button"
            class="w-full"
            data-testid="checkout-submit"
            [loading]="busy()"
            [disabled]="!ready()"
            (click)="submit()"
          >
            {{ submitLabel() }}
          </button>
        </mob-store-actions>
      }
    </div>

    <mob-store-confirm
      title="Vaciar carrito"
      text="¿Quitar todos los artículos del carrito?"
      action="Vaciar carrito"
      [(open)]="clearing"
      (confirmed)="clear()"
    />
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      min-height: calc(100dvh - env(safe-area-inset-top));
      padding-top: 0.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    p {
      margin: 0;
    }
    fieldset {
      display: grid;
      gap: 0.5rem;
      min-width: 0;
      padding: 0;
      border: 0;
    }
    .h {
      margin: 0 0 0.5rem;
      padding: 0;
      font-size: 0.875rem;
      font-weight: 600;
    }
    .empty {
      display: grid;
      justify-items: center;
      gap: 1rem;
    }
    .line {
      display: flex;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
    }
    .photo {
      flex: none;
      width: 4rem;
      height: 4rem;
      overflow: hidden;
      border-radius: var(--radius-field);
    }
    .body {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.375rem;
      justify-items: start;
    }
    .between {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .name {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .strong {
      font-weight: 600;
    }
    .sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .total {
      font-size: 1.25rem;
    }
    .move {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .choice {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3rem;
      padding: 0.625rem 1rem;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
      overflow-wrap: anywhere;
    }
    .choice:has(:checked) {
      border-color: var(--ui-action);
    }
  `,
})
export class StoreCartPage {
  /** Route parameter (`store/:slug/cart`). */
  readonly slug = input.required<string>();

  readonly #api = inject(StoreApi);
  readonly #router = inject(Router);
  readonly #haptics = inject(Haptics);
  protected readonly connectivity = inject(Connectivity);
  protected readonly cart = inject(StoreCart);

  protected readonly school = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.#api.school(params),
  });
  readonly #school = computed(() => (this.school.hasValue() ? this.school.value() : null));
  protected readonly paused = computed(() => this.#school()?.store.status === 'PAUSED');
  protected readonly unavailable = computed(
    () => refused(this.school.error()) || refused(this.cart.cart.error()) || this.#school()?.canBuy === false,
  );
  protected readonly failed = computed(() => !!this.school.error() || !!this.cart.cart.error());

  /** Only this store's: the service may still hold the one opened before. */
  protected readonly lines = computed(() => (this.cart.schoolId() === this.#school()?.id ? this.cart.lines() : []));
  protected readonly groups = computed(() => groupByChild(this.lines()));
  protected readonly tickets = computed(() => digitalGroups(this.lines()));

  readonly #picked = signal<Record<string, StoreDeliveryMethodValue>>({});
  protected readonly deliveries = computed(() => deliveryGroups(this.lines(), this.cart.offered(), this.#picked()));
  protected readonly note = signal('');
  protected readonly noteMax = STORE_NOTE_MAX;

  protected readonly chosen = signal<StorePaymentMethodValue | null>(null);
  /** The method picked while it is offered, else the first one. */
  protected readonly method = computed(() => {
    const methods = this.cart.offered()?.methods ?? [];
    return methods.find((m) => m === this.chosen()) ?? methods[0] ?? null;
  });

  protected readonly clearing = signal(false);
  protected readonly error = signal<string | null>(null);
  /** From the first tap to the last answer. */
  protected readonly busy = signal(false);
  /** After a checkout nobody answered: not known yet, or known not to have gone through. */
  protected readonly outcome = signal<'unknown' | 'unsent' | null>(null);

  /** Nothing can change: offline, a change or a checkout on its way, or one whose result isn't known. */
  protected readonly locked = computed(
    () => this.connectivity.offline() || this.busy() || this.cart.writing() || this.outcome() === 'unknown',
  );
  /** FR .20: while paused, lines can only go. */
  protected readonly frozen = computed(() => this.locked() || this.paused());
  protected readonly ready = computed(
    () =>
      !this.frozen() &&
      this.cart.settled() &&
      !!this.method() &&
      this.deliveries().every((g) => !!g.method) &&
      !this.lines().some((l) => this.ended(l)),
  );
  protected readonly submitLabel = computed(() => {
    if (this.busy()) return 'Procesando…';
    const total = this.money(this.cart.total());
    return this.method() === 'CARD' ? `Pagar ${total}` : `Confirmar pedido · ${total}`;
  });

  protected readonly hints = PAYMENT_METHOD_HINT;
  protected readonly noMethods = noMethodsText;
  protected readonly methodLabel = (m: StorePaymentMethodValue) =>
    m === 'FAMILY_ACCOUNT' ? 'Cargar a mi cuenta familiar' : PAYMENT_METHOD_LABEL[m];
  protected readonly ended = (line: StoreCartLine) => isEventEnded(line.variant.product);
  protected readonly price = (line: StoreCartLine) => Number(line.variant.product.price);

  #left = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.#left = true));
    refreshable(this.school, this.cart.cart, this.cart.options);
    effect(() => {
      const school = this.#school();
      if (school?.canBuy) untracked(() => this.cart.open(school.id));
    });
    // Back online with a checkout nobody answered: find out what became of it.
    effect(() => {
      if (this.connectivity.offline() || this.outcome() !== 'unknown') return;
      untracked(() => void this.findOut());
    });
  }

  protected money(amount: unknown): string {
    return formatMoney(amount, this.#school()?.currencyCode);
  }

  /** The children a line can move to, when there is a choice; a child who can't buy any more is still shown as its owner. */
  protected moveChoices(line: StoreCartLine): { id: string; firstName: string }[] | null {
    const children: { id: string; firstName: string }[] = this.cart.offered()?.children ?? [];
    const owner = line.student;
    const all = owner && !children.some((c) => c.id === owner.id) ? [owner, ...children] : children;
    return all.length > 1 ? all : null;
  }

  protected reload(): void {
    this.school.reload();
    this.cart.reload();
  }

  protected pickDelivery(key: string, method: StoreDeliveryMethodValue): void {
    this.#picked.update((p) => ({ ...p, [key]: method }));
  }

  protected async move(line: StoreCartLine, to: HTMLSelectElement): Promise<void> {
    if (to.value === line.studentId) return;
    this.#haptics.selection();
    // Refused: the line stays with its child, and so must the control.
    if (!(await this.change(this.cart.move(line.id, to.value)))) to.value = line.studentId ?? '';
  }

  protected clear(): void {
    const schoolId = this.#school()?.id;
    if (schoolId) void this.change(this.cart.clear(schoolId));
  }

  /** Whether the change was made. */
  protected async change(write: Promise<unknown>): Promise<boolean> {
    this.error.set(null);
    this.outcome.set(null);
    try {
      await write;
      return true;
    } catch (error) {
      this.#fail(error, 'No se pudo cambiar el carrito. Intenta de nuevo.');
      return false;
    }
  }

  protected async submit(): Promise<void> {
    const schoolId = this.#school()?.id;
    const paymentMethod = this.method();
    if (!schoolId || !paymentMethod || !this.ready()) return;
    // Read before `busy`, which freezes the form.
    const deliveries = this.deliveries().flatMap((g) => (g.method ? [{ studentId: g.studentId, method: g.method }] : []));
    const resending = this.outcome() === 'unsent';
    this.busy.set(true);
    this.error.set(null);
    this.outcome.set(null);
    try {
      const { orders } = await firstValueFrom(
        this.#api.checkout({ schoolId, paymentMethod, notes: this.note().trim(), deliveries }),
      );
      await this.#placed(
        orders.map((o) => o.id),
        paymentMethod,
      );
    } catch (error) {
      if (noAnswer(error)) {
        this.outcome.set('unknown');
        this.busy.set(false);
        await this.findOut();
        return;
      }
      // The first try may have arrived late, after the cart was read: then this one finds the cart empty.
      if (resending && (await this.#cartIsEmpty())) return this.#go(['/store', this.slug(), 'orders']);
      this.#fail(error, CHECKOUT_FAILED);
      // The refusal may be about the store (paused, a method turned off) or the lines.
      this.reload();
    } finally {
      this.busy.set(false);
    }
  }

  /** Reads the cart to learn what became of a checkout without an answer; never sends it again. */
  protected async findOut(): Promise<void> {
    if (this.busy() || this.outcome() !== 'unknown') return;
    this.busy.set(true);
    try {
      const empty = await this.#cartIsEmpty();
      if (empty) {
        await this.#go(['/store', this.slug(), 'orders']);
      } else if (empty === false) {
        this.outcome.set('unsent');
        this.#haptics.error();
        this.cart.reload();
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Null when the cart can't be read either. */
  async #cartIsEmpty(): Promise<boolean | null> {
    const schoolId = this.#school()?.id;
    if (!schoolId) return null;
    try {
      return (await firstValueFrom(this.#api.cart(schoolId))).length === 0;
    } catch {
      return null;
    }
  }

  /** The orders exist from here on: whatever happens to the payment, they are finished from *Mis pedidos*. */
  async #placed(ids: string[], method: StorePaymentMethodValue): Promise<void> {
    if (method === 'CARD' && !(await this.#paid(ids))) {
      this.#haptics.error();
      if (ids.length === 1) await this.#go(['/store', this.slug(), 'orders', ids[0]], { pago: 'fallido' });
      else await this.#go(['/store', this.slug(), 'orders']);
      return;
    }
    this.#haptics.success();
    await this.#go(['/store', this.slug(), 'confirmation'], { ids: ids.join(',') });
  }

  async #paid(ids: string[]): Promise<boolean> {
    try {
      const { orders } = await firstValueFrom(this.#api.pay(ids));
      return orders.every((o) => o.paymentStatus === 'PAID');
    } catch {
      return false;
    }
  }

  /** In place of the cart, so back never returns to it. Someone who already left the screen stays where they are. */
  async #go(commands: string[], queryParams?: Record<string, string>): Promise<void> {
    if (!this.#left) await this.#router.navigate(commands, { queryParams, replaceUrl: true });
    this.cart.reload();
  }

  #fail(error: unknown, fallback: string): void {
    this.error.set(storeErrorText(error, fallback));
    this.#haptics.error();
  }
}

/** Off, or another organization's store. */
function refused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
}
