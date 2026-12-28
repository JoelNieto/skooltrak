import { inject } from '@angular/core';
import { Navigation, Router, ViewTransitionInfo } from '@angular/router';

/** What started a navigation: a link or call, or a history back or forward. */
type NavigationTrigger = Navigation['trigger'];

/** The `info` of a navigation started from a *Más* tile (family/more-grid.ts). */
export const FROM_MORE = 'more-menu';

/** How a screen change moves (FR-MOB-001.17). */
export type NavKind = 'forward' | 'back' | 'tab' | 'none';

/** The tabs' main screens. */
const TAB_ROOTS = new Set(['/home', '/courses', '/messages', '/account']);
/** Screens outside the app's frame: no movement to or from them. */
const OUTSIDE = new Set(['/', '/sign-in', '/schools', '/web-only', '/notifications-intro', '/keep-account']);
/** Which tab a screen belongs to, when its first segment isn't the tab's. */
const SECTION: Record<string, string> = { tareas: 'courses', schedule: 'home', notifications: 'home', store: 'home' };

const pathOf = (url: string) => url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
const sectionOf = (path: string) => {
  const first = path.split('/')[1] ?? '';
  return SECTION[first] ?? first;
};
/** A tab's main screen is the top (0); deeper screens count their segments. */
const depthOf = (path: string) => (TAB_ROOTS.has(path) ? 0 : path.split('/').length - 1);

/**
 * FR-MOB-001.17, BR-MOB-001.12: the kind of move for a navigation.
 * - **none**: the first screen, a screen outside the frame (sign-in, the school picker…), or the
 *   same screen with other query parameters (a child, a week, a day);
 * - **back**: a history back, or an in-app link to a shallower screen of the same tab;
 * - **tab**: to a tab's main screen from another tab;
 * - **forward**: anything deeper.
 *
 * A *Más* tile (`fromMore`) opens its screen whatever is underneath, so it never moves back: a tab's
 * main screen cross-fades and any other slides in.
 */
export function navKind(fromUrl: string | null, toUrl: string, trigger: NavigationTrigger, fromMore = false): NavKind {
  if (fromUrl === null) return 'none';
  const from = pathOf(fromUrl);
  const to = pathOf(toUrl);
  if (from === to || OUTSIDE.has(from) || OUTSIDE.has(to)) return 'none';
  if (trigger === 'popstate') return 'back';
  if (fromMore) return TAB_ROOTS.has(to) ? 'tab' : 'forward';
  if (TAB_ROOTS.has(to)) return TAB_ROOTS.has(from) || sectionOf(from) !== sectionOf(to) ? 'tab' : 'back';
  return depthOf(to) < depthOf(from) ? 'back' : 'forward';
}

/**
 * MOB-001-S08: the router's `onViewTransitionCreated` (runs in an injection context). Marks the
 * kind on `<html data-nav>` for styles.css; **none** and reduce motion get no animation, so the
 * transition ends at once. A back the phone already animated (iOS swipe back, BR-MOB-001.12) gets
 * no transition at all: the router skips it (`hasUAVisualTransition`).
 */
export function onScreenTransition(_: Pick<ViewTransitionInfo, 'transition'>): void {
  const router = inject(Router);
  const nav = router.currentNavigation();
  const previous = nav?.previousNavigation?.finalUrl;
  const target = nav?.finalUrl ?? nav?.extractedUrl;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.dataset['nav'] =
    reduced || !nav || !target
      ? 'none'
      : navKind(
          previous ? router.serializeUrl(previous) : null,
          router.serializeUrl(target),
          nav.trigger,
          nav.extras.info === FROM_MORE,
        );
}
