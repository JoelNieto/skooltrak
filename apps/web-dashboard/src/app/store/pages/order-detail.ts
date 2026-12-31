import { SchoolContext } from '#/shared';
import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { filter, map, switchMap } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { lastLoaded } from '../../communication/last-loaded';
import { apiErrorMessage } from '../../core/api-error-message';
import { I18n } from '../../core/i18n/i18n';
import { loadErrorText } from '../../core/load-error-text';
import { TranslatedTitleStrategy } from '../../core/title.strategy';
import { STORE_TEXTS } from '../i18n/store.texts';
import { StoreApiService } from '../store-api.service';
import {
  buyerPaymentText,
  buyerStatusText,
  canPayOrder,
  FAMILY_ACCOUNT_STATEMENT_LINK,
  isChargedToAccount,
  deliveryText,
  orderForText,
  isNewOrder,
  ORDER_STATUS_TONE,
  orderTicketCodes,
  paymentFailedText,
  paymentMethodLabel,
  StorePaymentMethodValue,
  StoreOrderStatusValue,
} from '../store-format';
import { StoreTickets } from '../store-tickets';
import {
  AppDatePipe,
  Alert,
  Button,
  Card,
  CardBody,
  Confirmation,
  Toast,
  UiNum,
  UiStatus,
  UiTable,
  UiTableError,
  Formats,
} from '#/ui';

@Component({
  selector: 'app-order-detail',
  imports: [AppDatePipe, Alert, Button, Card, CardBody, RouterLink, StoreTickets, UiNum, UiStatus, UiTable, UiTableError],
  template: `
    <a uiButton variant="ghost" size="sm" [routerLink]="['..']" class="mb-4">{{ t('order.back') }}</a>
    @if (!loaded() && refused()) {
      <div uiAlert tone="danger">{{ t('order.notFound') }}</div>
    } @else if (!loaded() && order.error()) {
      <div uiCard class="max-w-3xl">
        <table uiTable>
          <tbody><tr uiTableError [columns]="1" [title]="loadError()" (retry)="order.reload()"></tr></tbody>
        </table>
      </div>
    } @else if (!loaded() && order.isLoading()) {
      <p>{{ t('loading') }}</p>
    } @else if (!loaded()) {
      <div uiAlert tone="danger">{{ t('order.notFound') }}</div>
    } @else {
      @let o = loaded()!;
      @if (order.error()) {
        <div uiCard class="mb-4 max-w-3xl">
          <table uiTable>
            <tbody><tr uiTableError [columns]="1" [title]="loadError()" (retry)="order.reload()"></tr></tbody>
          </table>
        </div>
      }
      <div class="flex max-w-3xl flex-col gap-4">
        <section uiCard aria-labelledby="order-summary">
          <div uiCardBody class="gap-4 p-4 sm:p-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="order-summary" class="text-xl font-semibold text-ink-strong" data-testid="order-number">
                  {{ t('order.number', { number: o.numberLabel }) }}
                </h2>
                <p class="text-sm text-ink-muted">
                  {{ o.createdAt | appDate: 'dateTime' }} · <span data-testid="order-for">{{ forLabel(o) }}</span>
                </p>
              </div>
              <span uiStatus [tone]="statusTone(o.status)" data-testid="order-status">{{ statusText(o) }}</span>
            </div>
            @if (failedNotice() && canPay(o)) {
              <div uiAlert tone="warning" data-testid="payment-failed">{{ failedText() }}</div>
            }
            @if (o.status === 'CANCELLED' && o.cancelReason) {
              <div uiAlert tone="danger" data-testid="cancel-reason">
                {{ t('order.cancelReason', { reason: o.cancelReason }) }}
              </div>
            }
            <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt class="text-ink-muted">{{ t('orders.delivery') }}</dt>
              <dd data-testid="order-delivery">{{ deliveryLabel(o) }}</dd>
              <dt class="text-ink-muted">{{ t('order.method') }}</dt>
              <dd data-testid="order-method">{{ methodText(o.paymentMethod) }}</dd>
              <dt class="text-ink-muted">{{ t('orders.payment') }}</dt>
              <dd data-testid="order-payment">{{ paymentText(o) }}</dd>
              @if (o.notes) {
                <dt class="text-ink-muted">{{ t('order.note') }}</dt>
                <dd data-testid="order-notes">{{ o.notes }}</dd>
              }
            </dl>
            @if (canPay(o) || charged(o) || canCancel(o)) {
              <div class="flex flex-wrap gap-2 border-t border-line pt-4">
                @if (charged(o)) {
                  <a uiButton variant="primary" [routerLink]="statementLink" data-testid="view-statement">{{
                    t('confirmation.viewStatement')
                  }}</a>
                }
                @if (canPay(o)) {
                  <button
                    uiButton
                    variant="primary"
                    type="button"
                    data-testid="pay-order"
                    [loading]="busy() === 'pay'"
                    [disabled]="busy() !== null || order.isLoading()"
                    (click)="pay(o.id)"
                  >
                    {{ t('orders.pay') }}
                  </button>
                }
                @if (canCancel(o)) {
                  <button
                    uiButton
                    variant="ghost"
                    type="button"
                    data-testid="cancel-order"
                    [loading]="busy() === 'cancel'"
                    [disabled]="busy() !== null || order.isLoading()"
                    (click)="cancel(o.id, o.numberLabel)"
                  >
                    {{ t('order.cancel') }}
                  </button>
                }
              </div>
            }
          </div>
        </section>

        @if (hasTickets(o)) {
          <section uiCard aria-labelledby="order-tickets">
            <div uiCardBody class="gap-3 p-4 sm:p-5">
              <h3 id="order-tickets" class="text-base font-semibold text-ink-strong">{{ t('order.yourTickets') }}</h3>
              @if (o.status === 'CANCELLED') {
                <p class="text-sm text-ink-muted" data-testid="tickets-void-note">{{ t('order.voidCodes') }}</p>
              } @else {
                <p class="text-sm text-ink-muted">{{ t('order.useCodes') }}</p>
              }
              <app-store-tickets translated [items]="o.items" large />
            </div>
          </section>
        }

        @if (o.status === 'READY' && o.pickupCode && o.deliveryMethod !== 'CLASSROOM') {
          <section uiCard class="border-success" data-testid="pickup-code">
            <div uiCardBody class="gap-1 p-4 sm:p-5">
              <p class="text-sm text-ink-muted">{{ t('orders.showCode') }}</p>
              <p class="type-num text-3xl font-bold tracking-widest text-ink-strong">{{ o.pickupCode }}</p>
            </div>
          </section>
        }

        <section uiCard aria-labelledby="order-items">
          <h3 id="order-items" class="px-4 pt-4 text-base font-semibold text-ink-strong sm:px-5 sm:pt-5">{{ t('order.items') }}</h3>
          @if (compact()) {
            <ul class="divide-y divide-line px-4 pt-2">
              @for (it of o.items; track it.id) {
                <li class="flex items-start justify-between gap-3 py-3 text-sm">
                  <div class="min-w-0">
                    <p class="font-medium text-ink-strong">{{ it.product?.name }}</p>
                    <p class="text-ink-muted">
                      @if (it.variantLabel) {
                        {{ t('order.sizeOf', { size: it.variantLabel }) }} ·
                      }
                      {{ it.quantity }} × {{ formatPrice(it.unitPrice) }}
                    </p>
                  </div>
                  <p class="type-num shrink-0 font-semibold text-ink-strong">{{ formatPrice(itemLineTotal(it)) }}</p>
                </li>
              }
            </ul>
          } @else {
            <div class="overflow-x-auto">
              <table uiTable>
                <thead>
                  <tr>
                    <th>{{ t('order.product') }}</th>
                    <th>{{ t('order.size') }}</th>
                    <th uiNum>{{ t('order.quantity') }}</th>
                    <th uiNum>{{ t('order.unitPrice') }}</th>
                    <th uiNum>{{ t('order.subtotal') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (it of o.items; track it.id) {
                    <tr>
                      <td>{{ it.product?.name }}</td>
                      <td>{{ it.variantLabel || '—' }}</td>
                      <td uiNum>{{ it.quantity }}</td>
                      <td uiNum>{{ formatPrice(it.unitPrice) }}</td>
                      <td uiNum>{{ formatPrice(itemLineTotal(it)) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          <div class="flex items-center justify-between border-t border-line px-4 py-3 sm:px-5">
            <span class="font-medium text-ink-muted">{{ t('cart.total') }}</span>
            <span class="type-num text-lg font-bold text-ink-strong" data-testid="order-total">{{
              formatPrice(o.total)
            }}</span>
          </div>
        </section>
      </div>
    }
  `,
})
export default class OrderDetail {
  protected readonly formats = inject(Formats);
  readonly id = input.required<string>();
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);
  private readonly toast = inject(Toast);
  private readonly confirmation = inject(Confirmation);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(STORE_TEXTS);

  /** The checkout sends a buyer here with `?pago=fallido` when the card payment didn't go through. */
  protected readonly failedNotice = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('pago') === 'fallido');
  protected readonly failedText = computed(() => paymentFailedText(this.i18n.language()));
  protected readonly busy = signal<'pay' | 'cancel' | null>(null);

  /** Phones read the items as a list, wider screens as a table (the `sm` breakpoint); only one is rendered. */
  protected readonly compact = (() => {
    const mq = typeof window !== 'undefined' ? window.matchMedia?.('(max-width: 639px)') : undefined;
    const matches = signal(mq?.matches ?? false);
    if (mq) {
      const onChange = (e: MediaQueryListEvent) => matches.set(e.matches);
      mq.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
    }
    return matches.asReadonly();
  })();

  protected order = rxResource({
    params: () => ({ id: this.id() }),
    stream: ({ params }) => this.api.storeOrder(params.id).pipe(map((o) => o ?? null)),
  });

  /** Stays on screen while the order is asked for again, and if that fails. */
  protected readonly loaded = lastLoaded(() => this.id(), this.order);
  protected readonly refused = computed(() => isRefusal(this.order.error()));
  protected readonly loadError = loadErrorText(
    () => this.order.error(),
    this.i18n.language,
    () => this.t('order.loadFailed'),
  );

  constructor() {
    inject(TranslatedTitleStrategy).titleScreen(
      computed(() => {
        const number = this.loaded()?.numberLabel;
        return number ? this.t('order.number', { number }) : null;
      }),
    );
  }

  protected statusText = (o: Parameters<typeof buyerStatusText>[0]) => buyerStatusText(o, this.i18n.language());
  protected forLabel = (o: Parameters<typeof orderForText>[0]) => orderForText(o, this.i18n.language());
  protected statusTone = (s: StoreOrderStatusValue) => ORDER_STATUS_TONE[s];
  protected hasTickets = (o: Parameters<typeof orderTicketCodes>[0]) => orderTicketCodes(o).length > 0;
  protected deliveryLabel = (o: Parameters<typeof deliveryText>[0]) => deliveryText(o, this.formats.language());
  protected paymentText = (o: Parameters<typeof buyerPaymentText>[0]) => buyerPaymentText(o, this.i18n.language());
  protected canPay = canPayOrder;
  protected charged = isChargedToAccount;
  protected readonly statementLink = FAMILY_ACCOUNT_STATEMENT_LINK;
  protected canCancel = (o: { status: StoreOrderStatusValue }) => isNewOrder(o.status);
  protected methodText = (m: StorePaymentMethodValue) => paymentMethodLabel(m, this.i18n.language()) ?? m;

  /** The same mock payment as the checkout (BR .19 is enforced by the API). */
  protected pay(id: string) {
    if (this.busy() !== null) return;
    this.busy.set('pay');
    this.api.processStorePayment({ orderIds: [id], simulateSuccess: true }).subscribe({
      next: () => {
        this.busy.set(null);
        this.failedNotice.set(false);
        this.toast.showSuccess(this.t('orders.paid'));
        this.order.reload();
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.showError(apiErrorMessage(e, this.t('orders.payFailed')));
      },
    });
  }

  /** BR .10: asks first, then cancels while the order is *Nuevo*; the API puts the stock back. */
  protected cancel(id: string, numberLabel: string) {
    this.confirmation
      .confirm({
        title: this.t('order.cancel'),
        message: this.t('order.cancelConfirm', { number: numberLabel }),
        confirmText: this.t('order.cancel'),
        cancelText: this.t('order.keep'),
      })
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => {
          this.busy.set('cancel');
          return this.api.cancelMyStoreOrder(id);
        }),
      )
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.toast.showSuccess(this.t('order.canceled'));
          this.order.reload();
        },
        error: (e: unknown) => {
          this.busy.set(null);
          this.toast.showError(apiErrorMessage(e, this.t('order.cancelFailed')));
          this.order.reload();
        },
      });
  }

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.school.currencyCode());
  }

  protected itemLineTotal(it: { quantity?: number | null; unitPrice?: unknown }): number {
    return Number(it.unitPrice ?? 0) * (it.quantity ?? 0);
  }
}
