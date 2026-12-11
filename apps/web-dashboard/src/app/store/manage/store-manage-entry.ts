import { Button, EmptyState, Toast } from '#/ui';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import Auth from '../../auth/auth';
import { StoreApiService } from '../store-api.service';

/**
 * `/store/manage/:schoolId` (STO-001-S02, FR .4): a store that is off shows the empty state with
 * *Activar tienda*; any other store goes straight to its Pedidos (until S13 adds Resumen).
 */
@Component({
  selector: 'app-store-manage-entry',
  imports: [Button, EmptyState],
  template: `
    <div class="layout-padding pb-10">
      @if (denied()) {
        <!-- STO-001-S03 BR .8 / FRD §7: a manager of another school. -->
        <lib-empty-state
          data-testid="store-denied"
          icon="store"
          color="neutral"
          title="No tienes acceso a esta tienda."
          description="Vuelve a Tiendas y elige uno de tus colegios."
        />
      } @else if (settings.error()) {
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
          @if (isAdmin()) {
            <div class="mt-4 flex justify-center">
              <button uiButton variant="primary" type="button" [loading]="busy()" (click)="activate()">
                Activar tienda
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export default class StoreManageEntry {
  readonly #api = inject(StoreApiService);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #auth = inject(Auth);

  /** Only the administration switches a store on (BR-STO-001.1). */
  protected readonly isAdmin = computed(() => this.#auth.hasPermission('MANAGE_STORE'));

  readonly schoolId = input.required<string>();
  protected readonly busy = signal(false);

  protected readonly settings = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });

  protected readonly denied = computed(
    () => (this.settings.error() as { status?: number } | undefined)?.status === 403,
  );

  constructor() {
    // A store that is on has no empty state: go to its Pedidos (S13 moves this to Resumen).
    effect(() => {
      const value = this.settings.hasValue() ? this.settings.value() : null;
      if (value && value.status !== 'OFF') {
        void this.#router.navigate(['/store/manage', this.schoolId(), 'pedidos'], { replaceUrl: true });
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
