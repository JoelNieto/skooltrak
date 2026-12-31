import { AppDatePipe, Button, EmptyState, Icon, Loader, Formats } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { StoreApiService, StoreOrderDetail } from '../store-api.service';
import { adminDeliveryText, itemLineText, labelForText } from '../store-format';
import { loadStorePrintHeader } from './store-print-header';

/**
 * `/store/manage/:schoolId/pedidos/:orderId/etiqueta` (STO-001-S18, FR .10, BR .16): one half-Letter slip for an
 * order, in the top half of the page, to cut and staple to the bag. Any status prints. Only a pickup order shows
 * its code: a classroom order has none to show.
 */
@Component({
  selector: 'app-store-order-label-page',
  imports: [AppDatePipe, Button, EmptyState, Icon, Loader, RouterLink],
  template: `
    <div class="layout-padding pb-10">
      <nav class="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden" aria-label="Acciones">
        <a uiButton variant="ghost" size="sm" data-testid="print-back" [routerLink]="['/store/manage', schoolId(), 'pedidos']">
          Volver a pedidos
        </a>
        <button
          uiButton
          variant="primary"
          size="sm"
          type="button"
          data-testid="print-now"
          [disabled]="!page.hasValue()"
          (click)="print()"
        >
          <ui-icon name="printer" /> Imprimir
        </button>
      </nav>

      @if (denied()) {
        <lib-empty-state
          data-testid="print-denied"
          icon="store"
          color="neutral"
          title="No tienes acceso a esta tienda."
          description="Vuelve a Tiendas y elige uno de tus colegios."
        />
      } @else if (page.isLoading() && !page.hasValue()) {
        <div class="flex justify-center py-12"><lib-loader /></div>
      } @else if (page.error()) {
        <lib-empty-state icon="printer" color="neutral" title="No pudimos abrir el pedido." />
      } @else if (page.hasValue() && page.value(); as p) {
        <!-- The top half of a Letter page (5.5in): cut it across the middle. -->
        <article
          class="mx-auto box-border flex h-[5.5in] max-w-3xl flex-col gap-3 overflow-hidden border-2 border-dashed border-line p-6 print:max-w-none"
          data-testid="label"
        >
          <header class="flex items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              @if (p.header.logoUrl) {
                <img [src]="p.header.logoUrl" alt="" class="h-10 w-10 object-contain" />
              }
              <span class="font-semibold text-ink-strong" data-testid="label-store">{{ p.header.storeName }}</span>
            </div>
            <span class="text-sm text-ink-muted" data-testid="label-date">{{ p.order.createdAt | appDate }}</span>
          </header>
          <div class="font-mono text-6xl font-bold text-ink-strong" data-testid="label-number">{{ p.order.numberLabel }}</div>
          <div class="text-2xl font-semibold text-ink-strong" data-testid="label-for">{{ forLine(p.order) }}</div>
          <div class="text-lg text-ink" data-testid="label-delivery">{{ deliveryLine(p.order) }}</div>
          <ul class="flex flex-col gap-0.5 text-lg" data-testid="label-items">
            @for (i of p.order.items; track i.id) {
              <li>{{ line(i) }}</li>
            }
          </ul>
          @if (p.order.deliveryMethod === 'PICKUP' && p.order.pickupCode) {
            <div class="mt-auto text-3xl font-bold text-ink-strong" data-testid="label-code">
              Código de retiro: {{ p.order.pickupCode }}
            </div>
          }
        </article>
      }
    </div>
  `,
})
export default class StoreOrderLabelPage {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);

  readonly schoolId = input.required<string>();
  readonly orderId = input.required<string>();

  protected readonly page = rxResource({
    params: () => ({ id: this.schoolId(), orderId: this.orderId() }),
    stream: ({ params }) =>
      forkJoin({
        header: loadStorePrintHeader(this.#api, params.id),
        order: this.#api.storeOrder(params.orderId),
      }),
  });

  protected readonly denied = computed(() => (this.page.error() as { status?: number } | undefined)?.status === 403);

  protected forLine = (o: StoreOrderDetail) => labelForText(o);

  /** "En su salón · 7°A" or "Retiro en la tienda · Biblioteca". */
  protected deliveryLine(o: StoreOrderDetail): string {
    if (o.deliveryMethod === 'CLASSROOM') return adminDeliveryText(o, this.formats.language());
    return [adminDeliveryText(o, this.formats.language()), o.pickup?.location].filter((p): p is string => !!p?.trim()).join(' · ');
  }

  protected line = (i: StoreOrderDetail['items'][number]) =>
    itemLineText({ quantity: i.quantity, productName: i.product?.name, variantLabel: i.variantLabel });

  protected print(): void {
    window.print();
  }
}
