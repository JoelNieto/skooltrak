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
} from '#/ui';
import { Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { StoreStatus } from '../../core/store';
import { StoreApiService, StoreSchoolRow } from '../store-api.service';

const STATUS_LABEL: Record<StoreStatus, string> = {
  OFF: 'Apagada',
  DRAFT: 'Borrador',
  OPEN: 'Abierta',
  PAUSED: 'En pausa',
};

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
              <th uiNum>Pedidos · {{ month }}</th>
              <th>Encendida</th>
              <th><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          @if (schools.isLoading() && !schools.hasValue()) {
            <tbody uiTableSkeleton [columns]="5"></tbody>
          } @else if (schools.error()) {
            <tbody>
              <tr uiTableError [columns]="5" (retry)="schools.reload()"></tr>
            </tbody>
          } @else {
            <tbody>
              @for (row of schools.value(); track row.schoolId) {
                <tr data-testid="store-row">
                  <td>
                    <div class="flex flex-col">
                      <span class="font-medium text-ink-strong">{{ row.name }}</span>
                      @if (row.slug && row.status !== 'OFF') {
                        <span class="text-sm text-ink-muted">skooltrak.com/store/{{ row.slug }}</span>
                      } @else {
                        <span class="text-sm text-ink-muted">Sin tienda</span>
                      }
                    </div>
                  </td>
                  <td>
                    <span uiBadge [tone]="tone(row.status)" data-testid="store-status">{{ label(row.status) }}</span>
                  </td>
                  <td uiNum>{{ row.ordersThisMonth }}</td>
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
                  <td class="text-end">
                    @if (row.status === 'DRAFT') {
                      <button uiButton size="sm" variant="primary" type="button" (click)="open(row)">Abrir</button>
                    } @else if ((row.status === 'OPEN' || row.status === 'PAUSED') && row.slug) {
                      <a uiButton size="sm" variant="secondary" [routerLink]="['/store', row.slug, 'admin']"
                        >Administrar</a
                      >
                    }
                  </td>
                </tr>
              } @empty {
                <tr uiTableEmpty [columns]="5" title="Aún no hay colegios" icon="school"></tr>
              }
            </tbody>
          }
        </table>
      </div>
    </div>
  `,
})
export default class StoresPage {
  readonly #api = inject(StoreApiService);
  readonly #confirmation = inject(Confirmation);
  readonly #toast = inject(Toast);

  protected readonly month = new Intl.DateTimeFormat('es', { month: 'long' }).format(new Date());

  protected readonly schools = rxResource({ stream: () => this.#api.manageStoreSchools() });

  protected label(status: StoreStatus): string {
    return STATUS_LABEL[status];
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

  protected open(row: StoreSchoolRow): void {
    this.#api.changeStoreStatus(row.schoolId, 'OPEN').subscribe({
      next: () => {
        this.#toast.showSuccess(`La tienda de ${row.name} está abierta.`);
        this.schools.reload();
      },
      error: () => {
        this.#toast.showError('No pudimos abrir la tienda.');
        this.schools.reload();
      },
    });
  }

  private setEnabled(row: StoreSchoolRow, enabled: boolean): void {
    this.#api.setStoreEnabled(row.schoolId, enabled).subscribe({
      next: () => {
        this.#toast.showSuccess(enabled ? `Tienda de ${row.name} encendida.` : `Tienda de ${row.name} apagada.`);
        this.schools.reload();
      },
      error: () => {
        this.#toast.showError('No pudimos cambiar la tienda.');
        this.schools.reload();
      },
    });
  }
}
