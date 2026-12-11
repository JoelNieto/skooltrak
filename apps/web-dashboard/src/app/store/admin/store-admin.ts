import { SchoolContext } from '#/shared';
import { EmptyState } from '#/ui';
import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { of } from 'rxjs';
import { StoreApiService } from '../store-api.service';

@Component({
  selector: 'app-store-admin',
  imports: [EmptyState, RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (denied()) {
      <!-- STO-001-S03 BR .8 / FRD §7: the caller doesn't manage this school. -->
      <lib-empty-state
        data-testid="store-denied"
        icon="store"
        color="neutral"
        title="No tienes acceso a esta tienda."
        description="Vuelve a Tiendas y elige uno de tus colegios."
      />
    } @else {
      <div class="border-b border-line mb-4">
        <ul class="menu menu-horizontal flex-wrap gap-1">
          <li>
            <a routerLink="products" routerLinkActive="bg-primary text-primary-content">Productos</a>
          </li>
          <li>
            <a routerLink="categories" routerLinkActive="bg-primary text-primary-content">Categorías</a>
          </li>
          <li>
            <a [routerLink]="['/store/manage', schoolId(), 'pedidos']">Pedidos</a>
          </li>
          <li>
            <a [routerLink]="['/store/manage', schoolId(), 'configuracion']">Configuración</a>
          </li>
        </ul>
      </div>
      <router-outlet />
    }
  `,
})
export default class StoreAdmin {
  readonly #api = inject(StoreApiService);
  readonly #school = inject(SchoolContext);

  /** The managers list answers 403 to anyone who doesn't administer or manage this school. */
  private readonly access = rxResource({
    params: () => ({ id: this.#school.currentSchoolId() }),
    stream: ({ params }) => (params.id ? this.#api.storeManagers(params.id) : of(null)),
  });

  protected readonly schoolId = computed(() => this.#school.currentSchoolId() ?? '');

  protected readonly denied = computed(() => (this.access.error() as { status?: number } | undefined)?.status === 403);
}
