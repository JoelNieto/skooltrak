import { UiTab, UiTabList, UiTabs } from '#/ui';
import { afterNextRender, Component, computed, ElementRef, inject, input } from '@angular/core';
import { Router } from '@angular/router';

export type StoreOfficeTab = 'resumen' | 'pedidos' | 'productos' | 'configuracion';

/**
 * The tab bar of one store's back office (STO-001-S04, FRD §7): Resumen, Pedidos, Productos and Configuración.
 */
@Component({
  selector: 'app-store-office-tabs',
  imports: [UiTab, UiTabList, UiTabs],
  template: `
    <div uiTabs class="mb-4">
      <div uiTabList variant="line" aria-label="Secciones de la tienda" [selectedTab]="current()" (selectedTabChange)="go($event)">
        <button uiTab class="shrink-0" value="resumen" data-testid="tab-resumen">Resumen</button>
        <button uiTab class="shrink-0" value="pedidos" data-testid="tab-pedidos">Pedidos</button>
        <button uiTab class="shrink-0" value="productos" data-testid="tab-productos">Productos</button>
        <button uiTab class="shrink-0" value="configuracion" data-testid="tab-configuracion">Configuración</button>
      </div>
    </div>
  `,
})
export class StoreOfficeTabs {
  readonly #router = inject(Router);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // On a phone the strip scrolls; bring the current tab (Configuración is last) into view.
    afterNextRender(() =>
      this.#host.nativeElement.querySelector<HTMLElement>('.tab-active')?.scrollIntoView?.({ inline: 'center', block: 'nearest' }),
    );
  }

  readonly schoolId = input.required<string>();
  readonly current = input.required<StoreOfficeTab>();

  private readonly targets = computed<Record<StoreOfficeTab, string[]>>(() => ({
    resumen: ['/store/manage', this.schoolId(), 'resumen'],
    pedidos: ['/store/manage', this.schoolId(), 'pedidos'],
    productos: ['/store/manage', this.schoolId(), 'productos'],
    configuracion: ['/store/manage', this.schoolId(), 'configuracion'],
  }));

  protected go(tab: string | undefined): void {
    if (!tab || tab === this.current()) return;
    void this.#router.navigate(this.targets()[tab as StoreOfficeTab]);
  }
}
