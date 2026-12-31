import { SchoolContext } from '#/shared';
import { Button, Card, CardBody, Icon, UiTable, UiTableError, Formats } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { lastLoaded } from '../../communication/last-loaded';
import { I18n } from '../../core/i18n/i18n';
import { loadErrorText } from '../../core/load-error-text';
import { STORE_TEXTS } from '../i18n/store.texts';
import { StoreApiService, StoreOrderDetail } from '../store-api.service';
import { StoreTickets } from '../store-tickets';
import { deliveryText, FAMILY_ACCOUNT_STATEMENT_LINK, nextSteps, orderForText, paymentMethodLabel } from '../store-format';

@Component({
  selector: 'app-order-confirmation',
  imports: [Button, Card, CardBody, RouterLink, Icon, StoreTickets, UiTable, UiTableError],
  template: `
    <section uiCard class="mx-auto my-4 max-w-lg">
      <div uiCardBody class="items-stretch gap-4 p-6 text-center sm:p-8">
        @if (!orders() && refused()) {
          <p role="alert">{{ t('order.notFound') }}</p>
        } @else {
          <ui-icon name="circle-check" class="self-center text-6xl text-success" />
          <h1 class="text-2xl font-bold">{{ t('confirmation.title') }}</h1>
          @if (orders(); as list) {
            @if (list.length) {
              <ul class="space-y-1" data-testid="order-rows">
                @for (o of list; track o.id) {
                  <li class="text-ink" data-testid="order-row">
                    <strong data-testid="order-number">{{ o.numberLabel }}</strong>
                    · {{ forLabel(o) }} · {{ deliveryLabel(o) }} · {{ formatPrice(o.total) }}
                    <app-store-tickets translated [items]="o.items" />
                  </li>
                }
              </ul>
              <p class="text-lg font-semibold" data-testid="order-total">
                {{ t('confirmation.total', { total: formatPrice(total()) }) }}
              </p>
              <p class="text-sm text-ink-muted" data-testid="order-method">
                {{ t('confirmation.method', { method: methodLabel(list[0].paymentMethod) }) }}
              </p>
              <div class="space-y-1" data-testid="next-steps">
                @for (step of steps(); track step) {
                  <p>{{ step }}</p>
                }
              </div>
              <div class="flex flex-col items-center gap-2">
                @if (charged()) {
                  <a uiButton variant="primary" [routerLink]="statementLink" data-testid="view-statement">{{
                    t('confirmation.viewStatement')
                  }}</a>
                }
                <a uiButton [variant]="charged() ? 'ghost' : 'primary'" [routerLink]="['..', 'orders']">{{
                  t('confirmation.viewOrders')
                }}</a>
                <a uiButton variant="ghost" size="sm" [routerLink]="['..']">{{ t('cart.keepShopping') }}</a>
              </div>
            }
          } @else if (loading.error()) {
            <table uiTable>
              <tbody><tr uiTableError [columns]="1" [title]="loadError()" (retry)="loading.reload()"></tr></tbody>
            </table>
          } @else {
            <p>{{ t('loading') }}</p>
          }
        }
      </div>
    </section>
  `,
})
export default class OrderConfirmation {
  protected readonly formats = inject(Formats);
  /** `?ids=o1,o2`: the orders of the checkout (STO-001-S08: one per child). */
  readonly ids = input<string | undefined>();
  private readonly api = inject(StoreApiService);
  private readonly school = inject(SchoolContext);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(STORE_TEXTS);

  protected loading = rxResource({
    params: () => ({ ids: (this.ids() ?? '').split(',').filter(Boolean) }),
    stream: ({ params }) =>
      params.ids.length ? forkJoin(params.ids.map((id) => this.api.storeOrder(id))) : of([] as StoreOrderDetail[]),
  });

  protected readonly orders = lastLoaded(() => this.ids() ?? '', this.loading);
  protected readonly refused = computed(() => isRefusal(this.loading.error()));
  protected readonly loadError = loadErrorText(
    () => this.loading.error(),
    this.i18n.language,
    () => this.t('confirmation.loadFailed'),
  );
  protected readonly total = computed(() => (this.orders() ?? []).reduce((sum, o) => sum + Number(o.total), 0));

  /** The steps of every order, without repeating the same sentence. */
  protected readonly steps = computed(() => [...new Set((this.orders() ?? []).flatMap((o) => nextSteps(o, this.i18n.language())))]);

  protected readonly statementLink = FAMILY_ACCOUNT_STATEMENT_LINK;
  protected readonly charged = computed(() => (this.orders() ?? []).some((o) => o.paymentMethod === 'FAMILY_ACCOUNT'));

  protected methodLabel = (m: StoreOrderDetail['paymentMethod']) => paymentMethodLabel(m, this.i18n.language()) ?? m;
  protected forLabel = (o: StoreOrderDetail) => orderForText(o, this.i18n.language());
  protected deliveryLabel = (o: StoreOrderDetail) => deliveryText(o, this.formats.language());

  protected formatPrice(price: number | string): string {
    return this.formats.current().money(price, this.school.currencyCode());
  }
}
