import { Button, EmptyState, Icon, Loader, UiTable } from '#/ui';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { StoreApiService } from '../store-api.service';
import { itemLineText } from '../store-format';
import { loadStorePrintHeader } from './store-print-header';

/**
 * `/store/manage/:schoolId/pedidos/imprimir?grupo=&q=` (STO-001-S18, FR .10): the classroom delivery list, one
 * Letter page per group, for the teacher to tick *Recibido*. It carries the board's group filter and search.
 * Printing changes nothing; the chrome is hidden by the global print CSS (`print:hidden`).
 */
@Component({
  selector: 'app-store-classroom-print-page',
  imports: [Button, DatePipe, EmptyState, Icon, Loader, RouterLink, UiTable],
  template: `
    <div class="layout-padding pb-10">
      <nav class="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden" aria-label="Acciones">
        <a
          uiButton
          variant="ghost"
          size="sm"
          data-testid="print-back"
          [routerLink]="['/store/manage', schoolId(), 'pedidos']"
          [queryParams]="boardParams()"
        >
          Volver a pedidos
        </a>
        <button
          uiButton
          variant="primary"
          size="sm"
          type="button"
          data-testid="print-now"
          [disabled]="!hasOrders()"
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
        <lib-empty-state icon="printer" color="neutral" title="No pudimos preparar la lista." />
      } @else if (page.hasValue() && page.value(); as p) {
        @if (p.list.groups.length === 0) {
          <lib-empty-state
            data-testid="print-empty"
            icon="printer"
            color="neutral"
            title="No hay pedidos listos para entregar en salones."
          />
        } @else {
          @for (g of p.list.groups; track g.name; let first = $first) {
            <section
              class="mx-auto mb-8 max-w-3xl print:mb-0 print:max-w-none"
              [class.print:break-before-page]="!first"
              data-testid="print-group"
            >
              <header class="mb-4 flex items-start justify-between gap-4 border-b border-line pb-3">
                <div class="flex items-center gap-3">
                  @if (p.header.logoUrl) {
                    <img [src]="p.header.logoUrl" alt="" class="h-12 w-12 object-contain" data-testid="print-logo" />
                  }
                  <div>
                    <div class="font-semibold text-ink-strong" data-testid="print-store">{{ p.header.storeName }}</div>
                    <h1 class="type-heading-md text-ink-strong" data-testid="print-title">
                      Entregas en el salón · {{ g.name }}
                    </h1>
                  </div>
                </div>
                <div class="text-right text-sm text-ink-muted">
                  <div>{{ now | date: 'medium' }}</div>
                  <div data-testid="print-count">
                    {{ g.orders.length }} {{ g.orders.length === 1 ? 'pedido' : 'pedidos' }}
                  </div>
                </div>
              </header>
              <table uiTable density="compact">
                <thead>
                  <tr>
                    <th>Estudiante</th>
                    <th>Artículos</th>
                    <th>Pedido</th>
                    <th>Recibido</th>
                  </tr>
                </thead>
                <tbody>
                  @for (o of g.orders; track o.id) {
                    <tr data-testid="print-row" class="break-inside-avoid">
                      <td class="font-medium text-ink-strong">{{ o.childLastName }}, {{ o.childFirstName }}</td>
                      <td>
                        @for (i of o.items; track $index) {
                          <div>{{ line(i) }}</div>
                        }
                        @if (o.notes) {
                          <div class="mt-1 text-xs text-ink-muted" data-testid="print-note">Nota: {{ o.notes }}</div>
                        }
                      </td>
                      <td class="font-mono">{{ o.numberLabel }}</td>
                      <td>
                        <span
                          class="inline-block h-6 w-6 border-2 border-ink-strong align-middle"
                          data-testid="print-received"
                          aria-label="Recibido"
                        ></span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </section>
          }
        }
      }
    </div>
  `,
})
export default class StoreClassroomPrintPage {
  readonly #api = inject(StoreApiService);

  readonly schoolId = input.required<string>();
  /** The board's group filter and search, from the URL. */
  readonly grupo = input<string>('');
  readonly q = input<string>('');

  protected readonly now = new Date();
  protected readonly line = itemLineText;

  protected readonly page = rxResource({
    params: () => ({ id: this.schoolId(), grupo: this.grupo() ?? '', q: this.q() ?? '' }),
    stream: ({ params }) =>
      forkJoin({
        header: loadStorePrintHeader(this.#api, params.id),
        list: this.#api.storeClassroomList(params.id, params.grupo, params.q),
      }),
  });

  protected readonly denied = computed(() => (this.page.error() as { status?: number } | undefined)?.status === 403);
  protected readonly hasOrders = computed(() => this.page.hasValue() && this.page.value().list.total > 0);
  /** Back on the board with the same group and search. */
  protected readonly boardParams = computed(() => ({
    ...(this.grupo() ? { grupo: this.grupo() } : {}),
    ...(this.q() ? { q: this.q() } : {}),
  }));

  protected print(): void {
    window.print();
  }
}
