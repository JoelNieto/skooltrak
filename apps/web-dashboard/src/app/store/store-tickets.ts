import { booleanAttribute, Component, computed, input } from '@angular/core';

/** An order line with its ticket codes (STO-001-S10). */
type TicketItem = { id: string; product?: { name: string } | null; tickets?: { id: string; code: string; voidedAt?: string | null }[] | null };

/**
 * STO-001-S10 BR .17: the ticket codes of a digital order, each under its item: "Entrada · Festival de Navidad — K7P2X9QM".
 * Text only, with no QR. Renders nothing for an order without codes. STO-001-S20: a voided code is struck through and
 * tagged *Anulada*.
 */
@Component({
  selector: 'app-store-tickets',
  template: `
    @if (codes().length) {
      <ul class="space-y-1 text-sm" [class.space-y-2]="large()" data-testid="ticket-codes" aria-label="Códigos de las entradas">
        @for (c of codes(); track c.id) {
          @if (large()) {
            <li
              class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-box bg-surface-2 px-3 py-2"
              data-testid="ticket-code"
            >
              <span class="text-ink-muted">{{ c.name }}</span>
              <span class="flex items-baseline gap-2">
                @if (c.voided) {
                  <span class="text-xs font-semibold text-danger" data-testid="ticket-voided">Anulada</span>
                }
                <span
                  class="type-num font-mono text-xl font-bold tracking-widest text-ink-strong"
                  [class.line-through]="c.voided"
                  [class.opacity-60]="c.voided"
                  data-testid="ticket-code-value"
                  >{{ c.code }}</span
                >
              </span>
            </li>
          } @else {
            <li data-testid="ticket-code">
              {{ c.name }} —
              <span
                class="type-num font-semibold tracking-widest"
                [class.line-through]="c.voided"
                [class.opacity-60]="c.voided"
                data-testid="ticket-code-value"
                >{{ c.code }}</span
              >
              @if (c.voided) {
                <span class="text-xs font-semibold text-danger" data-testid="ticket-voided">Anulada</span>
              }
            </li>
          }
        }
      </ul>
    }
  `,
})
export class StoreTickets {
  /** Bigger codes on a surface of their own, for the order page where they are read out loud. */
  readonly large = input(false, { transform: booleanAttribute });
  readonly items = input<readonly TicketItem[] | null | undefined>([]);

  protected readonly codes = computed(() =>
    (this.items() ?? []).flatMap((i) =>
      (i.tickets ?? []).map((t) => ({ id: t.id, code: t.code, voided: !!t.voidedAt, name: i.product?.name ?? 'Entrada' })),
    ),
  );
}
