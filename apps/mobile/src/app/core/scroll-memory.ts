import { inject, Injectable } from '@angular/core';
import { Router, Scroll } from '@angular/router';

/** How long going back waits for the screen to grow tall enough to scroll back to where it was. */
const RESTORE_TIMEOUT_MS = 2_000;

/**
 * MOB-001-S06, FR-MOB-001.15: going back returns to where the guardian had scrolled; a new screen
 * starts at its top. The router records positions (`withInMemoryScrolling`, restoration off); this
 * restores them once the screen's data has rendered, since screens load after they open.
 */
@Injectable({ providedIn: 'root' })
export class ScrollMemory {
  readonly #router = inject(Router);
  #started = false;
  #attempt = 0;

  start(): void {
    if (this.#started || typeof window === 'undefined') return;
    this.#started = true;
    // Lives as long as the app (a root service started once).
    this.#router.events.subscribe((e) => {
      if (!(e instanceof Scroll)) return;
      const attempt = ++this.#attempt;
      if (e.position) this.#restore(e.position[1], attempt);
      else window.scrollTo(0, 0);
    });
  }

  #restore(y: number, attempt: number): void {
    const started = performance.now();
    const step = () => {
      if (attempt !== this.#attempt) return; // another navigation took over
      const reachable = document.documentElement.scrollHeight - window.innerHeight >= y;
      if (reachable || performance.now() - started > RESTORE_TIMEOUT_MS) {
        window.scrollTo(0, y);
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
