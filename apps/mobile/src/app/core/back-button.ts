import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { MoreMenu } from './more-menu';

export type BackAction = 'back' | 'home' | 'background';

/**
 * An in-app back arrow: back one screen when the app opened this one, else to `fallback` (a screen
 * opened from a notification or a link has nothing to go back to).
 */
export function goBack(router: Router, fallback = '/home'): void {
  const id = (history.state as { navigationId?: number } | null)?.navigationId ?? 1;
  if (id > 1) history.back();
  else void router.navigateByUrl(fallback);
}

/** Screens where back leaves the app for the background (FR-MOB-001.14, decided 2026-12-04). */
const BACKGROUND_ON = new Set(['/home', '/sign-in', '/schools', '/web-only']);
/** The main screens of the other tabs: back goes to Inicio. */
const TAB_ROOTS = new Set(['/courses', '/messages', '/account']);

/**
 * What Android's back does on a screen (FR-MOB-001.14): Inicio, sign-in, the school picker and the
 * web-only screen send the app to the background; another tab's main screen goes to Inicio;
 * anything else goes back one screen, or to Inicio when there is nothing to go back to (a screen
 * opened from a notification).
 */
export function backAction(url: string, canGoBack: boolean): BackAction {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (BACKGROUND_ON.has(path) || path === '/') return 'background';
  if (TAB_ROOTS.has(path)) return 'home';
  return canGoBack ? 'back' : 'home';
}

/** MOB-001-S06: Android's back button and back gesture. iOS's swipe back is `SwipeBack` (MOB-001-S07). */
@Injectable({ providedIn: 'root' })
export class BackButton {
  readonly #router = inject(Router);
  readonly #more = inject(MoreMenu);
  #started = false;

  start(): void {
    if (this.#started || Capacitor.getPlatform() !== 'android') return;
    this.#started = true;
    void App.addListener('backButton', ({ canGoBack }) => void this.handle(canGoBack));
  }

  async handle(canGoBack: boolean): Promise<void> {
    // FR-MOB-003.23: an open Más grid is what back closes, and nothing else.
    if (this.#more.open()) {
      this.#more.close();
      return;
    }
    switch (backAction(this.#router.url, canGoBack)) {
      case 'background':
        await App.minimizeApp();
        return;
      case 'home':
        await this.#router.navigateByUrl('/home');
        return;
      case 'back':
        history.back();
    }
  }
}
