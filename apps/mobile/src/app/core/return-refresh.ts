import { inject, Injectable } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { ScreenRefresh } from './screen-refresh';

/** FR-MOB-001.12, decided 2026-12-04: away at least this long reloads the open screen. */
export const RETURN_REFRESH_AFTER_MS = 60_000;

/**
 * MOB-001-S06, FR-MOB-001.12: when the guardian comes back to the app after at least a minute away,
 * the open screen reloads (what it shows stays until the new data arrives). On the phone this
 * follows the app's foreground state (`@capacitor/app`); in a browser, the page's visibility.
 */
@Injectable({ providedIn: 'root' })
export class ReturnRefresh {
  readonly #refresh = inject(ScreenRefresh);
  #awaySince: number | null = null;
  #started = false;

  start(): void {
    if (this.#started) return;
    this.#started = true;
    if (Capacitor.isNativePlatform()) {
      void App.addListener('appStateChange', ({ isActive }) => this.activeChanged(isActive));
    } else if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.activeChanged(document.visibilityState === 'visible'));
    }
  }

  /** The app went to the background (`false`) or came back (`true`). */
  activeChanged(active: boolean, now = Date.now()): void {
    if (!active) {
      this.#awaySince ??= now;
      return;
    }
    const since = this.#awaySince;
    this.#awaySince = null;
    if (since !== null && now - since >= RETURN_REFRESH_AFTER_MS) void this.#refresh.refresh();
  }
}
