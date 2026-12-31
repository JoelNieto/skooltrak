import {
  AppDatePipe,
  Alert,
  Button,
  Icon,
  Modal,
  Sheet,
  SheetFooter,
  Toast,
  UiNum,
  UiStatus,
  UiTable,
  Formats,
} from '#/ui';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { StoreApiService, StoreOrderDetail } from '../store-api.service';
import {
  adminDeliveryText,
  forwardLabelFor,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  managerPaymentText,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_TONE,
  StoreOrderStatusValue,
  ticketRefundText,
} from '../store-format';
import { StoreTickets } from '../store-tickets';
import { orderTicketCodes } from '../store-format';
import { CancelOrderData, CancelOrderDialog } from './cancel-order-dialog';

/**
 * The side panel of one order on the board (STO-001-S04, FR .10): the lines, delivery, payment, note, pickup
 * code and history, with the one forward step, *Deshacer* and *Cancelar pedido*.
 */
@Component({
  selector: 'app-store-order-panel',
  imports: [AppDatePipe, Alert, Button, Icon, Sheet, SheetFooter, StoreTickets, UiNum, UiStatus, UiTable],
  template: `
    <ui-sheet [title]="title()" size="expandable" width="wide" [(open)]="open" (closed)="closed.emit()">
      @if (detail.error()) {
        <div uiAlert tone="danger" class="mx-4 mb-4" data-testid="panel-error">No pudimos abrir el pedido.</div>
      } @else if (detail.hasValue() && detail.value(); as o) {
        <div class="flex flex-col gap-4 px-4 pb-4" data-testid="order-panel">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span uiStatus [tone]="statusTone(o)" data-testid="panel-status">{{ statusText(o) }}</span>
            <span uiStatus [tone]="paymentTone(o)" data-testid="panel-payment">{{ paymentText(o) }}</span>
            @if (schoolId()) {
              <button
                uiButton
                variant="secondary"
                size="sm"
                type="button"
                class="ml-auto"
                data-testid="action-label"
                (click)="printLabel(o)"
              >
                <ui-icon name="printer" /> Imprimir etiqueta
              </button>
            }
          </div>

          <dl
            class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-box border border-line bg-surface-0 p-3 text-sm sm:gap-x-6"
          >
            <dt class="text-ink-muted">Comprador</dt>
            <dd class="text-ink-strong" data-testid="panel-buyer">{{ o.buyer?.name ?? '—' }}</dd>
            <dt class="text-ink-muted">Pedido</dt>
            <dd>{{ o.createdAt | appDate: 'dateTime' }}</dd>
            <dt class="text-ink-muted">Para</dt>
            <dd data-testid="panel-for">{{ forText(o) }}</dd>
            <dt class="text-ink-muted">Entrega</dt>
            <dd data-testid="panel-delivery">{{ deliveryLabel(o) }}</dd>
            <dt class="text-ink-muted">Pago</dt>
            <dd data-testid="panel-method">{{ methodText(o) }} · {{ paymentText(o) }}</dd>
            @if (o.notes) {
              <dt class="text-ink-muted">Nota de la familia</dt>
              <dd data-testid="panel-notes">{{ o.notes }}</dd>
            }
            @if (o.deliveryMethod !== 'DIGITAL') {
              <dt class="text-ink-muted">Código de retiro</dt>
              <dd class="type-num font-semibold tracking-widest text-ink-strong" data-testid="panel-code">
                {{ o.pickupCode ?? '—' }}
              </dd>
            }
          </dl>
          @if (hasCodes(o)) {
            <section aria-labelledby="order-tickets" class="rounded-box border border-line bg-surface-0 p-3">
              <h3 id="order-tickets" class="mb-2 text-sm font-semibold text-ink-strong">Códigos de las entradas</h3>
              <app-store-tickets [items]="o.items" />
            </section>
          }

          <section aria-labelledby="order-items" class="overflow-hidden rounded-box border border-line">
            <h3 id="order-items" class="sr-only">Artículos</h3>
            <div class="overflow-x-auto">
              <table uiTable>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Talla</th>
                    <th uiNum>Cant.</th>
                    <th uiNum>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  @for (it of o.items; track it.id) {
                    <tr>
                      <td class="text-sm font-medium whitespace-normal text-ink-strong">{{ it.product?.name }}</td>
                      <td class="text-sm">{{ it.variantLabel || '—' }}</td>
                      <td uiNum class="text-sm">{{ it.quantity }}</td>
                      <td uiNum class="text-sm">{{ money(o, lineTotal(it)) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p
              class="flex items-center justify-between border-t border-line bg-surface-0 px-3 py-2 text-base font-semibold text-ink-strong"
            >
              <span>Total</span>
              <span class="type-num">{{ money(o, o.total) }}</span>
            </p>
          </section>

          <section aria-labelledby="order-history">
            <h3 id="order-history" class="mb-2 text-sm font-semibold text-ink-strong">Historial</h3>
            <ol class="ms-1.5 flex flex-col gap-3 border-s border-line text-sm" data-testid="panel-history">
              <li
                class="relative ps-4 before:absolute before:top-1.5 before:-start-[3.5px] before:size-1.5 before:rounded-full before:bg-ink-muted"
              >
                Recibido · {{ o.createdAt | appDate: 'dateTime' }}
              </li>
              @if (o.readyAt) {
                <li
                  class="relative ps-4 before:absolute before:top-1.5 before:-start-[3.5px] before:size-1.5 before:rounded-full before:bg-ink-muted"
                >
                  Listo · {{ o.readyAt | appDate: 'dateTime' }}
                </li>
              }
              @if (o.deliveredAt) {
                <li
                  class="relative ps-4 before:absolute before:top-1.5 before:-start-[3.5px] before:size-1.5 before:rounded-full before:bg-ink-muted"
                >
                  Entregado · {{ o.deliveredAt | appDate: 'dateTime' }}
                  @if (o.deliveredByName) {
                    · {{ o.deliveredByName }}
                  }
                </li>
              }
              @if (o.cancelledAt) {
                <li
                  class="relative ps-4 before:absolute before:top-1.5 before:-start-[3.5px] before:size-1.5 before:rounded-full before:bg-ink-muted"
                >
                  Cancelado · {{ o.cancelledAt | appDate: 'dateTime' }}
                  @if (o.cancelledByName) {
                    · {{ o.cancelledByName }}
                  }
                  @if (o.cancelReason) {
                    · Motivo: {{ o.cancelReason }}
                  }
                </li>
              }
            </ol>
          </section>
        </div>
        @if (o.actions; as a) {
          @if (a.forward || a.undo || a.cancel) {
            <div uiSheetFooter class="flex flex-wrap justify-end gap-2">
              @if (a.cancel) {
                <button
                  uiButton
                  variant="ghost"
                  type="button"
                  data-testid="action-cancel"
                  [disabled]="busy()"
                  (click)="cancel(o)"
                >
                  Cancelar pedido
                </button>
              }
              @if (a.undo) {
                <button
                  uiButton
                  variant="secondary"
                  type="button"
                  data-testid="action-undo"
                  [disabled]="busy()"
                  (click)="move(a.undo)"
                >
                  Deshacer
                </button>
              }
              @if (a.forward; as next) {
                <button
                  uiButton
                  variant="primary"
                  type="button"
                  data-testid="action-forward"
                  [loading]="busy()"
                  (click)="move(next)"
                >
                  {{ forwardLabel(next, o) }}
                </button>
              }
            </div>
          }
        }
      } @else {
        <p class="px-4 pb-4 text-sm text-ink-muted">Cargando…</p>
      }
    </ui-sheet>
  `,
})
export class StoreOrderPanel {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);
  readonly #modal = inject(Modal);
  readonly #toast = inject(Toast);
  readonly #router = inject(Router);

  /** The order shown; null keeps the panel shut. */
  readonly orderId = input<string | null>(null);
  /** The store's school, for the label's address (STO-001-S18); without it the panel has no print button. */
  readonly schoolId = input<string | null>(null);
  readonly closed = output<void>();
  /** Fires after a status change, so the board reloads its columns. */
  readonly changed = output<void>();

  protected readonly open = linkedSignal(() => !!this.orderId());
  protected readonly busy = signal(false);
  /** STO-001-S16: how the buyer pays this order (an order from before the choice reads as card). */
  protected methodText = (o: StoreOrderDetail) => PAYMENT_METHOD_LABEL[o.paymentMethod] ?? PAYMENT_METHOD_LABEL.CARD;

  protected readonly detail = rxResource({
    params: () => ({ id: this.orderId() }),
    stream: ({ params }) => (params.id ? this.#api.storeOrder(params.id) : of(null)),
  });

  protected readonly title = computed(() => {
    const o = this.detail.hasValue() ? this.detail.value() : null;
    return o ? `Pedido ${o.numberLabel}` : 'Pedido';
  });

  protected statusText = (o: StoreOrderDetail) => ORDER_STATUS_LABEL[o.status];
  protected statusTone = (o: StoreOrderDetail) => ORDER_STATUS_TONE[o.status];
  protected paymentText = managerPaymentText;
  protected paymentTone = (o: StoreOrderDetail) => PAYMENT_STATUS_TONE[o.paymentStatus];
  protected forwardLabel = (status: StoreOrderStatusValue, o: StoreOrderDetail) =>
    forwardLabelFor(status, o.deliveryMethod);
  protected hasCodes = (o: StoreOrderDetail) => orderTicketCodes(o).length > 0;
  protected money = (o: StoreOrderDetail, amount: number | string) =>
    this.formats.current().money(amount, o.currencyCode);
  protected lineTotal = (it: { quantity: number; unitPrice: string | number }) => Number(it.unitPrice) * it.quantity;

  /** The shared delivery text; a pickup order adds the place and hours (STO-001-S17). */
  protected deliveryLabel(o: StoreOrderDetail): string {
    if (o.deliveryMethod === 'CLASSROOM' || o.deliveryMethod === 'DIGITAL')
      return adminDeliveryText(o, this.formats.language());
    const place = [o.pickup?.location, o.pickup?.hours].filter((p): p is string => !!p?.trim());
    return [adminDeliveryText(o, this.formats.language()), ...place].join(' · ');
  }

  /** The child and their group; "Para sí" for a teacher's or staff member's own order, "—" for a pre-S08 one. */
  protected forText(o: StoreOrderDetail): string {
    if (o.studentName) {
      const name = [o.studentName, o.studentLastName].filter(Boolean).join(' ');
      return o.classGroupName ? `${name} · ${o.classGroupName}` : name;
    }
    return o.forSelf ? 'Para sí' : '—';
  }

  /** STO-001-S18: opens the half-page slip of this order. */
  protected printLabel(o: StoreOrderDetail): void {
    const schoolId = this.schoolId();
    if (schoolId) void this.#router.navigate(['/store/manage', schoolId, 'pedidos', o.id, 'etiqueta']);
  }

  protected move(status: StoreOrderStatusValue, reason?: string): void {
    const id = this.orderId();
    if (!id || this.busy()) return;
    this.busy.set(true);
    this.#api.updateStoreOrderStatus({ orderId: id, status, ...(reason ? { reason } : {}) }).subscribe({
      next: () => {
        this.busy.set(false);
        this.detail.reload();
        this.changed.emit();
      },
      error: (e: { error?: { message?: string } }) => {
        this.busy.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos cambiar el pedido.');
        // Someone else may have moved it first: show what it is now.
        this.detail.reload();
        this.changed.emit();
      },
    });
  }

  protected cancel(o: StoreOrderDetail): void {
    const data: CancelOrderData = { numberLabel: o.numberLabel, buyer: o.buyer?.name ?? 'el comprador' };
    // STO-001-S20: a delivered ticket order voids its codes and refunds by how it was paid.
    if (o.deliveryMethod === 'DIGITAL' && o.status === 'DELIVERED') {
      data.tickets = true;
      data.refund = ticketRefundText(o, this.formats.current());
    }
    const ref = this.#modal.open<string | undefined, CancelOrderDialog>(CancelOrderDialog, {
      title: 'Cancelar pedido',
      size: 'small',
      data: data as unknown as Record<string, unknown>,
    });
    ref.closed.subscribe((reason) => {
      if (reason) this.move('CANCELLED', reason);
    });
  }
}
