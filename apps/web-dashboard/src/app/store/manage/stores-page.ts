import {
  Badge,
  BadgeTone,
  Button,
  Confirmation,
  PageHeader,
  Toast,
  UiNum,
  UiTable,
  UiTableEmpty,
  UiTableError,
  UiTableSkeleton,
  UiToggle,
  Formats,
} from '#/ui';
import { Component, computed, effect, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import Auth from '../../auth/auth';
import type { StoreStatus } from '../../core/store';
import { StoreApiService, StoreSchoolRow } from '../store-api.service';
import { reopenDay, STORE_STATUS_LABEL } from '../store-format';

const STATUS_TONE: Record<StoreStatus, BadgeTone> = {
  OFF: 'neutral',
  DRAFT: 'warning',
  OPEN: 'success',
  PAUSED: 'info',
};

/**
 * Tiendas (STO-001-S01, FR .1 and .2): every school of the organization with the state of its
 * store and an on/off switch. A store that is off has no row of its own, so it reads "Apagada".
 */
@Component({
  selector: 'app-stores-page',
  imports: [
    Badge,
    Button,
    PageHeader,
    RouterLink,
    UiNum,
    UiTable,
    UiTableEmpty,
    UiTableError,
    UiTableSkeleton,
    UiToggle,
  ],
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        title="Tiendas"
        subtitle="Cada colegio puede tener su tienda de uniformes, útiles y entradas. Enciéndela donde la necesites; una tienda apagada no aparece para las familias."
        [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Tiendas' }]"
      />
      <div class="overflow-x-auto rounded-lg border border-line bg-surface-1">
        <table uiTable [attr.aria-busy]="schools.isLoading()">
          <thead>
            <tr>
              <th>Colegio</th>
              <th>Estado</th>
              <th>Encargados</th>
              <th uiNum>Pedidos · {{ month() }}</th>
              @if (isAdmin()) {
                <th>Encendida</th>
              }
              <th><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          @if (schools.isLoading() && !schools.hasValue()) {
            <tbody uiTableSkeleton [columns]="columns()"></tbody>
          } @else if (schools.error()) {
            <tbody>
              <tr uiTableError [columns]="columns()" (retry)="schools.reload()"></tr>
            </tbody>
          } @else {
            <tbody>
              @for (row of schools.value(); track row.schoolId) {
                <tr data-testid="store-row">
                  <td>
                    <div class="flex flex-col">
                      <a
                        class="font-medium text-ink-strong hover:underline"
                        [routerLink]="['/store/manage', row.schoolId]"
                        >{{ row.name }}</a
                      >
                      @if (row.slug && row.status !== 'OFF') {
                        <span class="text-sm text-ink-muted">skooltrak.com/store/{{ row.slug }}</span>
                      } @else {
                        <span class="text-sm text-ink-muted">Sin tienda</span>
                      }
                    </div>
                  </td>
                  <td>
                    <span uiBadge [tone]="tone(row.status)" data-testid="store-status">{{ label(row) }}</span>
                  </td>
                  <td data-testid="store-managers-cell">
                    {{ row.managers.length ? row.managers.join(', ') : '—' }}
                  </td>
                  <td uiNum>{{ row.ordersThisMonth }}</td>
                  @if (isAdmin()) {
                    <td>
                      <input
                        type="checkbox"
                        uiToggle
                        role="switch"
                        [checked]="row.status !== 'OFF'"
                        [attr.aria-label]="'Encendida: ' + row.name"
                        (change)="toggle(row, $event)"
                      />
                    </td>
                  }
                  <td class="text-end">
                    @if ((row.status === 'OPEN' || row.status === 'PAUSED') && row.slug) {
                      <a uiButton size="sm" variant="secondary" [routerLink]="['/store', row.slug, 'admin']"
                        >Administrar</a
                      >
                    }
                  </td>
                </tr>
              } @empty {
                <tr uiTableEmpty [columns]="columns()" title="Aún no hay colegios" icon="school"></tr>
              }
            </tbody>
          }
        </table>
      </div>
    </div>
  `,
})
export default class StoresPage {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);
  readonly #confirmation = inject(Confirmation);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #auth = inject(Auth);

  /** Managers have no on/off switch (BR-STO-001.1); the page title stays *Tiendas*. */
  protected readonly isAdmin = computed(() => this.#auth.hasPermission('MANAGE_STORE'));
  protected readonly columns = computed(() => (this.isAdmin() ? 6 : 5));

  protected readonly month = computed(() => this.formats.current().monthName(new Date()));

  protected readonly schools = rxResource({ stream: () => this.#api.manageStoreSchools() });

  constructor() {
    // STO-001-S03: a manager of exactly one store goes through the entry, which lands on its Resumen (STO-001-S13).
    effect(() => {
      const rows = this.schools.hasValue() ? this.schools.value() : null;
      if (!this.isAdmin() && rows?.length === 1) {
        void this.#router.navigate(['/store/manage', rows[0].schoolId], { replaceUrl: true });
      }
    });
  }

  protected label(row: StoreSchoolRow): string {
    const label = STORE_STATUS_LABEL[row.status];
    return row.status === 'PAUSED' && row.reopensAt
      ? `${label} · hasta ${reopenDay(row.reopensAt, this.formats.language())}`
      : label;
  }

  protected tone(status: StoreStatus): BadgeTone {
    return STATUS_TONE[status];
  }

  /** Off with open orders asks first (FR-STO-001.2); the switch snaps back until the admin confirms. */
  protected toggle(row: StoreSchoolRow, event: Event): void {
    const input = event.target as HTMLInputElement;
    const enabled = input.checked;
    if (!enabled && row.openOrders > 0) {
      input.checked = true;
      this.#confirmation
        .confirm({
          title: `¿Apagar la tienda de ${row.name}?`,
          message: `Las familias dejarán de verla en la web y en la app. Los ${row.openOrders} pedidos abiertos siguen en el back office para entregarlos.`,
          cancelText: 'Cancelar',
          confirmText: 'Apagar tienda',
        })
        .subscribe((confirmed) => {
          if (confirmed) this.setEnabled(row, false);
        });
      return;
    }
    this.setEnabled(row, enabled);
  }

  private setEnabled(row: StoreSchoolRow, enabled: boolean): void {
    this.#api.setStoreEnabled(row.schoolId, enabled).subscribe({
      next: () => {
        if (enabled) {
          // FR-STO-001.5: switching a store on goes straight to the assistant.
          void this.#router.navigate(['/store/manage', row.schoolId, 'activar']);
          return;
        }
        this.#toast.showSuccess(`Tienda de ${row.name} apagada.`);
        this.schools.reload();
      },
      error: () => {
        this.#toast.showError('No pudimos cambiar la tienda.');
        this.schools.reload();
      },
    });
  }
}
