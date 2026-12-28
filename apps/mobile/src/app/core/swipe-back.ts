import { DestroyRef, effect, inject, Injectable, Injector, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { filter } from 'rxjs';
import { backAction } from './back-button';
import { MoreMenu } from './more-menu';

/** The iOS app's own plugin (`SwipeBackPlugin` in `ios/App/App/SceneDelegate.swift`). */
export interface SwipeBackPlugin {
  setEnabled(options: { enabled: boolean }): Promise<void>;
}

export const SwipeBackNative = registerPlugin<SwipeBackPlugin>('SwipeBack');

/**
 * BR-MOB-001.11: swiping back is on where Android's back goes back one screen (FR .14), and off on
 * Inicio, the other tabs' main screens, sign-in and the school picker. The swipe can only go back
 * to an entry the web view has, so a screen opened with nothing behind it has nothing to swipe to.
 */
export function swipeBackEnabled(url: string): boolean {
  return backAction(url, true) === 'back';
}

/**
 * MOB-001-S07, FR-MOB-001.16: iOS's own back swipe (WebKit's gesture: the previous screen follows
 * the finger), turned on or off after each navigation, and off while the *Más* grid is open
 * (FR-MOB-003.23). Off a phone or on Android it does nothing; an install built before the plugin
 * keeps working without the swipe.
 */
@Injectable({ providedIn: 'root' })
export class SwipeBack {
  readonly #router = inject(Router);
  readonly #destroyRef = inject(DestroyRef);
  readonly #injector = inject(Injector);
  readonly #more = inject(MoreMenu);
  #started = false;

  start(platform: string = Capacitor.getPlatform(), plugin: SwipeBackPlugin = SwipeBackNative): void {
    if (this.#started || platform !== 'ios') return;
    this.#started = true;
    let current: boolean | null = null;
    let url: string | null = null;
    const apply = (open: boolean) => {
      if (url === null) return;
      const enabled = !open && swipeBackEnabled(url);
      if (enabled === current) return;
      current = enabled;
      void plugin.setEnabled({ enabled }).catch(() => {
        // Built before the plugin: no swipe, as before.
        current = null;
      });
    };
    const sub = this.#router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      url = e.urlAfterRedirects;
      apply(this.#more.open());
    });
    effect(
      () => {
        const open = this.#more.open();
        untracked(() => apply(open));
      },
      { injector: this.#injector },
    );
    this.#destroyRef.onDestroy(() => sub.unsubscribe());
  }
}
