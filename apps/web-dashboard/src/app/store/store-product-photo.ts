import { Icon } from '#/ui';
import { Component, input, linkedSignal } from '@angular/core';

/**
 * STO-001-S15: a product's photo, or a `shopping-bag` tile on a neutral surface when it has none or the link fails
 * to load (for example one that expired after an hour on a page left open). Fills its parent.
 */
@Component({
  selector: 'app-store-product-photo',
  imports: [Icon],
  host: { class: 'block size-full' },
  template: `
    @if (src() && !failed()) {
      <img
        class="size-full object-cover"
        data-testid="product-photo"
        [src]="src()"
        [alt]="alt()"
        (error)="failed.set(true)"
      />
    } @else {
      <div
        class="flex size-full items-center justify-center bg-surface-2 text-ink-muted"
        data-testid="photo-placeholder"
        role="img"
        [attr.aria-label]="alt() ? 'Sin foto: ' + alt() : null"
        [attr.aria-hidden]="alt() ? null : 'true'"
      >
        <ui-icon name="shopping-bag" [class]="iconClass()" />
      </div>
    }
  `,
})
export class StoreProductPhoto {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly iconClass = input('text-4xl');

  /** A new link gets a new chance to load. */
  protected readonly failed = linkedSignal<string | null | undefined, boolean>({
    source: this.src,
    computation: () => false,
  });
}
