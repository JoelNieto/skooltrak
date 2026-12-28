import { Button, Card, CardBody, UiStatus, Formats } from '#/ui';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { StoreApiService, StoreBoardOrder, StoreBoardPage, StoreOrderStage } from '../store-api.service';
import {
  articlesText,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
} from '../store-format';

/** One column of the orders board (STO-001-S04): its cards, newest first, 50 at a time with *Ver más*. */
@Component({
  selector: 'app-store-orders-column',
  imports: [Button, Card, CardBody, UiStatus],
  template: `
    <section class="flex min-w-0 flex-col gap-3" [attr.data-testid]="'column-' + stage()" [attr.aria-label]="title()">
      <header class="flex items-baseline justify-between gap-2">
        <h2 class="text-sm font-semibold text-ink-strong">{{ title() }}</h2>
        <span class="type-num text-sm text-ink-muted" data-testid="column-count">{{ total() }}</span>
      </header>
      @if (page.error()) {
        <p class="text-sm text-danger" role="alert">No pudimos cargar esta columna.</p>
      } @else if (!first()) {
        <p class="text-sm text-ink-muted">Cargando…</p>
      } @else {
        @for (o of items(); track o.id) {
          <button
            uiCard
            interactive
            type="button"
            class="w-full text-left"
            [attr.data-testid]="'order-card'"
            [attr.data-number]="o.numberLabel"
            [attr.aria-label]="'Pedido ' + o.numberLabel + ', ' + o.buyer.name"
            (click)="selected.emit(o.id)"
          >
            <div uiCardBody class="gap-1 p-3">
              <div class="flex items-center justify-between gap-2">
                <span class="type-num font-semibold text-ink-strong">{{ o.numberLabel }}</span>
                <span uiStatus [tone]="paymentTone(o)">{{ paymentText(o) }}</span>
              </div>
              <span class="truncate text-sm text-ink-strong">{{ o.buyer.name }}</span>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="card-for">
                @if (o.child) {
                  <span class="text-ink-strong" data-testid="card-child">{{ o.child.firstName }} {{ o.child.lastName }}</span>
                  @if (o.classGroupName) {
                    <span class="text-ink-muted" data-testid="card-group">{{ o.classGroupName }}</span>
                  }
                  <span uiStatus [tone]="o.deliveryMethod === 'CLASSROOM' ? 'info' : 'neutral'" data-testid="card-delivery">{{
                    deliveryTag(o)
                  }}</span>
                } @else {
                  <span class="text-ink-muted" data-testid="card-child">{{ o.forSelf ? 'Para sí' : '—' }}</span>
                }
              </div>
              <span class="text-sm text-ink-muted">{{ articles(o) }} · {{ money(o) }}</span>
              <span class="text-xs text-ink-muted">{{ since(o) }}</span>
            </div>
          </button>
        } @empty {
          <p class="text-sm text-ink-muted" data-testid="column-empty">{{ emptyText() }}</p>
        }
        @if (items().length < total()) {
          <button uiButton variant="ghost" size="sm" type="button" [loading]="loadingMore()" (click)="more()">
            Ver más
          </button>
        }
      }
    </section>
  `,
})
export class StoreOrdersColumn {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);

  readonly schoolId = input.required<string>();
  readonly stage = input.required<StoreOrderStage>();
  readonly title = input.required<string>();
  readonly emptyText = input('Sin pedidos');
  /** The search text; the board debounces it. */
  readonly q = input('');
  /** The board's filters (STO-001-S17); empty is no filter. */
  readonly delivery = input('');
  readonly group = input('');
  /** Bumped by the board after an action or when the page regains focus. */
  readonly refresh = input(0);
  readonly selected = output<string>();

  protected readonly loadingMore = signal(false);

  protected readonly page = rxResource({
    params: () => ({
      schoolId: this.schoolId(),
      stage: this.stage(),
      q: this.q(),
      delivery: this.delivery(),
      group: this.group(),
      t: this.refresh(),
    }),
    stream: ({ params }) =>
      this.#api.storeOrdersBoard(params.schoolId, params.stage, params.q, 0, {
        delivery: params.delivery,
        group: params.group,
      }),
  });

  /** The first page, kept on screen while a reload is in flight so the column doesn't flash. */
  private readonly first = linkedSignal<StoreBoardPage | undefined, StoreBoardPage | undefined>({
    source: () => (this.page.hasValue() ? this.page.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });

  /** The pages after the first, which reset whenever the first page reloads. */
  private readonly extra = linkedSignal<StoreBoardPage | undefined, StoreBoardOrder[]>({
    source: () => (this.page.hasValue() ? this.page.value() : undefined),
    computation: () => [],
  });

  protected readonly items = computed(() => [...(this.first()?.items ?? []), ...this.extra()]);
  protected readonly total = computed(() => this.first()?.total ?? 0);

  protected articles = (o: StoreBoardOrder) => articlesText(o.itemCount);
  protected money = (o: StoreBoardOrder) => this.formats.current().money(o.total, this.first()?.currencyCode);
  protected since = (o: StoreBoardOrder) => this.formats.current().ago(o.createdAt);
  protected deliveryTag = (o: StoreBoardOrder) =>
    o.deliveryMethod === 'CLASSROOM' ? 'En su salón' : o.deliveryMethod === 'DIGITAL' ? 'Digital' : 'Retiro';
  protected paymentText = (o: StoreBoardOrder) => PAYMENT_STATUS_LABEL[o.paymentStatus];
  protected paymentTone = (o: StoreBoardOrder) => PAYMENT_STATUS_TONE[o.paymentStatus];

  protected more(): void {
    if (this.loadingMore()) return;
    this.loadingMore.set(true);
    this.#api
      .storeOrdersBoard(this.schoolId(), this.stage(), this.q(), this.items().length, {
        delivery: this.delivery(),
        group: this.group(),
      })
      .subscribe({
      next: (next) => {
        this.extra.update((rows) => [...rows, ...next.items]);
        this.loadingMore.set(false);
      },
      error: () => this.loadingMore.set(false),
    });
  }
}
