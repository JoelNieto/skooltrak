import { Injectable, signal } from '@angular/core';

/**
 * FR-MOB-003.11: whether the phone can reach the API, and how old what it shows is. Offline when
 * the system says so or a request fails without an answer; online again when the system says so or
 * a request succeeds. Uses the web view's own online state: no native plugin, so it ships as a live
 * update (MOB-001-S03).
 */
@Injectable({ providedIn: 'root' })
export class Connectivity {
  readonly #offline = signal(typeof navigator !== 'undefined' && navigator.onLine === false);
  readonly #savedAt = signal<string | null>(null);

  readonly offline = this.#offline.asReadonly();
  /** The oldest saved copy shown since the connection dropped, for "actualizado hace…". */
  readonly savedAt = this.#savedAt.asReadonly();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', () => this.markOffline());
      window.addEventListener('online', () => this.markOnline());
    }
  }

  markOffline(): void {
    this.#offline.set(true);
  }

  markOnline(): void {
    this.#offline.set(false);
    this.#savedAt.set(null);
  }

  /** A saved copy from `savedAt` was shown instead of a fresh answer. */
  servedFromCache(savedAt: string): void {
    this.#offline.set(true);
    const current = this.#savedAt();
    if (!current || savedAt < current) this.#savedAt.set(savedAt);
  }
}

/** FR-MOB-003.11: why an action is off while offline. */
export const OFFLINE_ACTION = 'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.';
