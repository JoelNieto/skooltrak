import { Icon } from '#/ui/icon';
import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { goBack } from '../core/back-button';

/** The store screens' title bar: back, the title, and what the screen projects on the right. */
@Component({
  selector: 'mob-store-bar',
  imports: [Icon],
  template: `
    <button type="button" class="back" aria-label="Volver" data-testid="store-back" (click)="back()">
      <ui-icon name="chevron-left" />
    </button>
    <h1 class="title">{{ title() }}</h1>
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      margin: 0 1rem 0 0.25rem;
    }
    .back {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: inherit;
      font-size: 1.375rem;
    }
    .title {
      flex: 1;
      min-width: 0;
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
      overflow-wrap: anywhere;
    }
  `,
})
export class StoreBar {
  readonly title = input.required<string>();
  /** Where back goes when the screen was opened from a notification or a link. */
  readonly fallback = input('/home');
  /** Where back always goes, whatever is behind the screen (the confirmation never returns to the cart). */
  readonly backTo = input<string | null>(null);
  readonly #router = inject(Router);

  protected back(): void {
    const to = this.backTo();
    if (to) void this.#router.navigateByUrl(to, { replaceUrl: true });
    else goBack(this.#router, this.fallback());
  }
}
