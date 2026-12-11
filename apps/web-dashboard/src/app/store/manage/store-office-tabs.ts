import { UiTab, UiTabList, UiTabs } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

export type StoreOfficeTab = 'pedidos' | 'productos' | 'configuracion';

/**
 * The tab bar of one store's back office (STO-001-S04, FRD §7): Pedidos, Productos and Configuración.
 * *Productos* still opens the products of `/store/:slug/admin` until S05, so it needs the store's link.
 */
@Component({
  selector: 'app-store-office-tabs',
  imports: [UiTab, UiTabList, UiTabs],
  template: `
    <div uiTabs class="mb-4">
      <div uiTabList variant="line" aria-label="Secciones de la tienda" [selectedTab]="current()" (selectedTabChange)="go($event)">
        <button uiTab value="pedidos" data-testid="tab-pedidos">Pedidos</button>
        <button uiTab value="productos" data-testid="tab-productos" [disabled]="!slug()">Productos</button>
        <button uiTab value="configuracion" data-testid="tab-configuracion">Configuración</button>
      </div>
    </div>
  `,
})
export class StoreOfficeTabs {
  readonly #router = inject(Router);

  readonly schoolId = input.required<string>();
  /** The store's link; *Productos* waits for it. */
  readonly slug = input<string | null | undefined>(null);
  readonly current = input.required<StoreOfficeTab>();

  private readonly targets = computed<Record<StoreOfficeTab, string[]>>(() => ({
    pedidos: ['/store/manage', this.schoolId(), 'pedidos'],
    productos: ['/store', this.slug() ?? '', 'admin', 'products'],
    configuracion: ['/store/manage', this.schoolId(), 'configuracion'],
  }));

  protected go(tab: string | undefined): void {
    if (!tab || tab === this.current()) return;
    void this.#router.navigate(this.targets()[tab as StoreOfficeTab]);
  }
}
