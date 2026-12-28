import { Icon } from '#/ui/icon';
import { Component, computed, input, linkedSignal } from '@angular/core';
import { environment } from '../../environments/environment';

/**
 * A product's photo, or a placeholder when it has none or it can't load (offline, or a link that
 * expired). Fills its parent.
 */
@Component({
  selector: 'mob-store-photo',
  imports: [Icon],
  host: { class: 'block size-full' },
  template: `
    @if (url() && !failed()) {
      <img class="size-full object-cover" data-testid="product-photo" [src]="url()" [alt]="alt()" (error)="failed.set(true)" />
    } @else {
      <div class="flex size-full items-center justify-center bg-surface-2 text-4xl text-ink-muted" data-testid="photo-placeholder" aria-hidden="true">
        <ui-icon name="shopping-bag" />
      </div>
    }
  `,
})
export class StorePhoto {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');

  /** A photo the API serves itself comes as a path, which the phone must ask the API's address for. */
  protected readonly url = computed(() => {
    const src = this.src();
    return src?.startsWith('/api/') ? `${environment.apiBaseUrl}${src}` : src;
  });
  protected readonly failed = linkedSignal<string | null | undefined, boolean>({
    source: this.src,
    computation: () => false,
  });
}
