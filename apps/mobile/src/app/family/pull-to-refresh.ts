import { Icon } from '#/ui/icon';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ScreenRefresh } from '../core/screen-refresh';
import { Haptics } from '../core/haptics';
import { MoreMenu } from '../core/more-menu';

/** How far (px, after resistance) the pull must go to refresh on release. */
export const PULL_THRESHOLD = 64;
const PULL_MAX = 96;
/** Finger travel is halved, so the pull feels like it resists. */
const RESISTANCE = 0.5;

/**
 * MOB-001-S06, FR-MOB-001.13: pull down from the top of any screen to reload it. Plain touch events
 * on the page (no native plugin, so it ships as a live update). A pull only starts with the page
 * scrolled to the top and a downward, mostly vertical move, so horizontal chip rows and scrolling
 * still work. Pulls inside an open sheet or dialog are ignored. Offline (the system says so), the pull ends at once and the offline banner stays.
 */
@Component({
  selector: 'mob-pull-to-refresh',
  imports: [Icon],
  template: `
    <div
      class="pull"
      [class.active]="distance() > 0 || refreshing()"
      [class.ready]="ready()"
      [class.spinning]="refreshing()"
      [class.dragging]="dragging()"
      [style.transform]="transform()"
      aria-hidden="true"
      data-testid="pull-indicator"
    >
      <ui-icon name="refresh-cw" />
    </div>
    <span class="sr-only" role="status">{{ refreshing() ? 'Actualizando…' : '' }}</span>
  `,
  styles: `
    .pull {
      position: fixed;
      top: calc(env(safe-area-inset-top) - 2.5rem);
      left: 50%;
      z-index: 20;
      width: 2.5rem;
      height: 2.5rem;
      margin-left: -1.25rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-surface-1);
      color: var(--ui-ink-muted);
      box-shadow: 0 1px 4px color-mix(in oklab, var(--ui-ink-strong) 18%, transparent);
      opacity: 0;
      pointer-events: none;
      font-size: 1.25rem;
    }
    .pull.active {
      opacity: 1;
    }
    .pull.ready,
    .pull.spinning {
      color: var(--ui-action);
    }
    .pull.spinning :is(ui-icon, svg) {
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: no-preference) {
      .pull:not(.dragging) {
        transition:
          transform 0.2s ease,
          opacity 0.2s ease;
      }
    }
  `,
})
export class PullToRefresh {
  readonly #refresh = inject(ScreenRefresh);
  readonly #haptics = inject(Haptics);
  readonly #more = inject(MoreMenu);
  protected readonly distance = signal(0);
  protected readonly refreshing = signal(false);
  protected readonly dragging = signal(false);
  protected readonly ready = computed(() => this.distance() >= PULL_THRESHOLD);
  protected readonly transform = computed(() => {
    const y = this.refreshing() ? PULL_THRESHOLD : this.distance();
    return `translateY(${y + 40}px) rotate(${this.distance() * 3}deg)`;
  });

  #start: { x: number; y: number } | null = null;
  #vertical = false;

  constructor() {
    if (typeof document === 'undefined') return;
    const opts = { passive: true } as const;
    const down = (e: TouchEvent) => this.touchStart(e);
    const move = (e: TouchEvent) => this.touchMove(e);
    const up = () => void this.touchEnd();
    document.addEventListener('touchstart', down, opts);
    document.addEventListener('touchmove', move, opts);
    document.addEventListener('touchend', up, opts);
    document.addEventListener('touchcancel', up, opts);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('touchstart', down);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', up);
      document.removeEventListener('touchcancel', up);
    });
  }

  touchStart(e: TouchEvent): void {
    const inDialog = e.target instanceof Element && e.target.closest('dialog[open]') !== null;
    // Nor while the Más grid is open: the page behind it stays put (FR-MOB-003.23).
    if (this.refreshing() || e.touches.length !== 1 || window.scrollY > 0 || inDialog || this.#more.open()) {
      this.#start = null;
      return;
    }
    this.#start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    this.#vertical = false;
  }

  touchMove(e: TouchEvent): void {
    if (!this.#start) return;
    const dx = e.touches[0].clientX - this.#start.x;
    const dy = e.touches[0].clientY - this.#start.y;
    if (!this.#vertical) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) {
        this.#start = null;
        return;
      }
      this.#vertical = true;
      this.dragging.set(true);
    }
    this.distance.set(Math.min(Math.max(dy, 0) * RESISTANCE, PULL_MAX));
  }

  async touchEnd(): Promise<void> {
    const pulled = this.ready();
    this.#start = null;
    this.dragging.set(false);
    this.distance.set(0);
    if (!pulled) return;
    // Offline by the system's own account: nothing to fetch, the offline banner says so.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    this.refreshing.set(true);
    // FR-MOB-001.21: one light tap as the spinner starts.
    this.#haptics.light();
    try {
      await this.#refresh.refresh();
    } finally {
      this.refreshing.set(false);
    }
  }
}
