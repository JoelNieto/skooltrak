import { Button, EmptyState, Toast } from '#/ui';
import { Component, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { StoreApiService } from '../store-api.service';

/**
 * `/store/manage/:schoolId` (STO-001-S02, FR .4): a store that is off shows the empty state with
 * *Activar tienda*; any other store goes straight to its Configuración (until S04 adds Resumen).
 */
@Component({
  selector: 'app-store-manage-entry',
  imports: [Button, EmptyState],
  template: `
    <div class="layout-padding pb-10">
      @if (settings.error()) {
        <lib-empty-state
          icon="store"
          color="neutral"
          title="No encontramos esta tienda."
          description="Vuelve a Tiendas y elige un colegio."
        />
      } @else if (settings.hasValue() && settings.value().status === 'OFF') {
        <div data-testid="store-activate-empty">
          <lib-empty-state
            icon="store"
            color="primary"
            [title]="'Abre la tienda de ' + settings.value().schoolName"
            description="Un asistente corto te guía con el nombre, el enlace y el retiro. Puedes guardarla como borrador o abrirla."
          />
          <div class="mt-4 flex justify-center">
            <button uiButton variant="primary" type="button" [loading]="busy()" (click)="activate()">
              Activar tienda
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export default class StoreManageEntry {
  readonly #api = inject(StoreApiService);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();
  protected readonly busy = signal(false);

  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });

  constructor() {
    // A store that is on has no empty state: go to its Configuración.
    effect(() => {
      const value = this.settings.hasValue() ? this.settings.value() : null;
      if (value && value.status !== 'OFF') {
        void this.#router.navigate(['/store/manage', this.schoolId(), 'configuracion'], { replaceUrl: true });
      }
    });
  }

  protected activate(): void {
    this.busy.set(true);
    this.#api.setStoreEnabled(this.schoolId(), true).subscribe({
      next: () => void this.#router.navigate(['/store/manage', this.schoolId(), 'activar']),
      error: () => {
        this.busy.set(false);
        this.#toast.showError('No pudimos activar la tienda.');
      },
    });
  }
}
