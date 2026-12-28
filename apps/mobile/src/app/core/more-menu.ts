import { Injectable, signal } from '@angular/core';

/**
 * MOB-003-S16: whether the *Más* grid of the floating bar is open. A root service because the frame
 * is not the only one that asks: Android's back closes the grid first (core/back-button.ts) and
 * iOS's swipe back is off meanwhile (core/swipe-back.ts).
 */
@Injectable({ providedIn: 'root' })
export class MoreMenu {
  readonly #open = signal(false);
  readonly open = this.#open.asReadonly();

  toggle(): void {
    this.#open.update((open) => !open);
  }

  close(): void {
    this.#open.set(false);
  }
}
