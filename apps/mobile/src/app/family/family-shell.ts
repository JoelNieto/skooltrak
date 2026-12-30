import { Icon } from '#/ui/icon';
import { agoText } from '@/shared';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { filter, interval, map } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { MoreMenu } from '../core/more-menu';
import { NotificationCount } from '../core/notification-count';
import { Push } from '../core/push';
import { ScreenRefresh } from '../core/screen-refresh';
import { Unread } from '../core/unread';
import { PullToRefresh } from './pull-to-refresh';
import { BadgePop, BadgePulse } from './badge-pop';
import { MoreGrid } from './more-grid';

/**
 * A direct conversation or a channel opened from Mensajes (not a course's Canal), or a store's product
 * (STO-001-S11), cart or confirmation (S12).
 */
export function isFullScreen(url: string): boolean {
  return /^\/(messages\/(direct|channels)\/[^/?#]+|store\/[^/?#]+\/(products\/[^/?#]+|(cart|confirmation)(?=[?#]|$)))/.test(url);
}

/**
 * The guardian's app frame (MOB-003 §7): a floating, see-through bar with the tabs, as in the design:
 * Inicio (MOB-003-S01), Cursos (S04), Mensajes with the unread total (S02) and *Más*, which grows the
 * same bar upwards into the grid of the other screens (S16, `MoreGrid`); Pagos arrives with FIN-001.
 * Each screen starts with its own title; only Inicio has the school and the bell (`HomeBar`).
 * Offline, a banner says so and how old what is shown is (S06, FR-MOB-003.11).
 */
@Component({
  selector: 'mob-family-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BadgePop, Icon, MoreGrid, PullToRefresh, RouterLink, RouterLinkActive, RouterOutlet],
  host: {
    '[class.tabs-hidden]': 'fullScreen()',
    '[class.platform-ios]': 'ios',
    '(document:keydown.escape)': 'escape()',
  },
  template: `
    @if (connectivity.offline()) {
      <div class="offline" role="status" data-testid="offline-banner">
        <ui-icon name="wifi-off" />
        <span>{{ offlineText() }}</span>
      </div>
    }

    <mob-pull-to-refresh />

    <main class="content" [attr.aria-busy]="refresh.refreshing() || null">
      <router-outlet />
    </main>

    <!-- FR-MOB-003.23: behind the open bar, above the page and its message box. -->
    <div class="scrim" [class.open]="menu.open()" aria-hidden="true" data-testid="more-scrim" (click)="menu.close()"></div>

    <!-- FR-MOB-001.20: a conversation slides the tabs away (out of reach and of the accessibility tree). -->
    <nav class="tabs" aria-label="Secciones" [class.open]="menu.open()" [attr.inert]="fullScreen() || null">
      <mob-more-grid />
      <div class="tab-row">
        <a routerLink="/home" routerLinkActive="tab-active" ariaCurrentWhenActive="page" class="tab" (click)="menu.close()">
          <ui-icon name="house" />
          <span>Inicio</span>
        </a>
        <a routerLink="/courses" routerLinkActive="tab-active" ariaCurrentWhenActive="page" class="tab" data-testid="courses-tab" (click)="menu.close()">
          <ui-icon name="book-open" />
          <span>Cursos</span>
        </a>
        <a routerLink="/messages" routerLinkActive="tab-active" ariaCurrentWhenActive="page" class="tab" data-testid="messages-tab" (click)="menu.close()">
          <span class="tab-icon">
            <ui-icon name="messages-square" />
            @if (unread.total() > 0) {
              <span class="tab-badge" data-testid="messages-unread" [mobBadgePop]="'messages'">{{ unread.total() > 99 ? '99+' : unread.total() }}</span>
            }
          </span>
          <span>Mensajes</span>
        </a>
        <button
          #more
          type="button"
          class="tab"
          [class.tab-active]="moreSelected()"
          [attr.aria-current]="onAccount() ? 'page' : null"
          aria-controls="more-grid"
          [attr.aria-expanded]="menu.open()"
          data-testid="more-tab"
          (click)="menu.toggle()"
        >
          <ui-icon [name]="menu.open() ? 'x' : 'layout-grid'" />
          <span>Más</span>
        </button>
      </div>
    </nav>
  `,
  styles: `
    :host {
      /* FR-MOB-003.23: the space the floating bar takes, from the screen's bottom edge to its top.
         Above the whole safe area, so Android's three buttons are never covered. */
      --mob-bar-height: 4.125rem;
      --mob-bar-bottom: calc(env(safe-area-inset-bottom) + 0.75rem);
      --mob-bar-space: calc(var(--mob-bar-bottom) + var(--mob-bar-height));
      /* What a pinned message box (the Composer) leaves under its controls: the bar, or the edge. */
      --mob-composer-pad: var(--mob-bar-space);
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
    }
    /* iOS only has the home indicator down there, which the bar may sit closer to. */
    :host(.platform-ios) {
      --mob-bar-bottom: max(0.75rem, calc(env(safe-area-inset-bottom) - 0.875rem));
    }
    .offline {
      position: sticky;
      top: 0;
      z-index: 9;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: calc(env(safe-area-inset-top) + 0.5rem) 1rem 0.5rem;
      background: var(--ui-surface-2);
      color: var(--ui-ink-strong);
      font-size: 0.8125rem;
      font-weight: 500;
      border-bottom: 1px solid var(--ui-line);
    }
    .content {
      flex: 1;
      transition: opacity 0.2s var(--ui-ease);
      padding-top: env(safe-area-inset-top);
      padding-bottom: calc(var(--mob-bar-space) + 0.75rem);
    }
    /* FR-MOB-001.19: a reload keeps the screen, dimmed, until the new data arrives. */
    .content[aria-busy='true'] {
      opacity: 0.55;
    }
    :host(.tabs-hidden) {
      --mob-composer-pad: env(safe-area-inset-bottom);
    }
    :host(.tabs-hidden) .content {
      padding-bottom: env(safe-area-inset-bottom);
    }
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 10;
      background: var(--mob-scrim);
      touch-action: none;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition:
        opacity 0.22s var(--ui-ease),
        visibility 0s linear 0.22s;
    }
    .scrim.open {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transition: opacity 0.22s var(--ui-ease);
    }
    /* One see-through surface for the tabs and, above them, the Más grid. */
    .tabs {
      --mob-glass-fill: 45%;
      /* DaisyUI has its own .tabs (a wrapping flex row), which would shrink the grid and the row. */
      display: block;
      position: fixed;
      inset: auto 0.75rem var(--mob-bar-bottom) 0.75rem;
      z-index: 11;
      /* FR-MOB-001.17: stays still while screens slide (styles.css). */
      view-transition-name: tab-bar;
      overflow: hidden;
      border: 1px solid var(--mob-edge);
      border-radius: 2.0625rem;
      background: color-mix(in srgb, var(--mob-glass-base) var(--mob-glass-fill), transparent);
      /* Also when open: from about 7px, Chromium leaves a sharp strip of the page along the bottom edge. */
      -webkit-backdrop-filter: blur(5px) saturate(170%);
      backdrop-filter: blur(5px) saturate(170%);
      box-shadow:
        0 0 0 1px var(--mob-ring),
        var(--mob-shadow);
      transition:
        transform 0.22s var(--ui-ease),
        background-color 0.22s var(--ui-ease),
        visibility 0s;
    }
    .tabs.open {
      --mob-glass-fill: 58%;
      /* A swipe on the open bar doesn't reach the page; the grid keeps its own scroll. */
      touch-action: none;
    }
    /* Slides off the screen, shadow and all, then is hidden (so it can't be reached); comes back up at once visible. */
    :host(.tabs-hidden) .tabs {
      transform: translateY(calc(100% + var(--mob-bar-bottom) + 3rem));
      visibility: hidden;
      transition:
        transform 0.22s var(--ui-ease),
        visibility 0s linear 0.22s;
    }
    @media (prefers-reduced-transparency: reduce) {
      .tabs,
      .tabs.open {
        --mob-glass-fill: 97%;
      }
    }
    @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
      .tabs,
      .tabs.open {
        --mob-glass-fill: 97%;
      }
    }
    .tab-row {
      display: flex;
      gap: 2px;
      padding: 0.375rem;
    }
    .tab {
      flex: 1;
      min-width: 0;
      height: 3.25rem;
      display: flex;
      flex-direction: column;
      /* DaisyUI's .tab wraps; a column mustn't. */
      flex-wrap: nowrap;
      align-items: center;
      justify-content: center;
      gap: 0.125rem;
      padding: 0;
      border: 0;
      border-radius: 1.625rem;
      background: transparent;
      font: inherit;
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 1.2;
      color: var(--ui-ink);
      text-decoration: none;
    }
    /* On the icons themselves: ui-icon sets its own size, so Mensajes' wrapped one would be bigger. */
    .tab > ui-icon,
    .tab-icon > ui-icon {
      font-size: 1.375rem;
    }
    .tab-icon {
      position: relative;
      display: inline-flex;
    }
    .tab-badge {
      position: absolute;
      top: -0.375rem;
      left: 0.875rem;
      min-width: 1.125rem;
      height: 1.125rem;
      padding: 0 0.25rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--color-error);
      color: var(--color-error-content);
      font-size: 0.6875rem;
      font-weight: 700;
    }
    /* While the grid is open only Más looks chosen. */
    .tabs:not(.open) a.tab-active,
    button.tab-active {
      background: var(--mob-pill);
      color: var(--ui-action);
      font-weight: 600;
    }
  `,
})
export class FamilyShell {
  protected readonly unread = inject(Unread);
  protected readonly refresh = inject(ScreenRefresh);
  protected readonly menu = inject(MoreMenu);
  protected readonly ios = Capacitor.getPlatform() === 'ios';
  private readonly more = viewChild.required<ElementRef<HTMLButtonElement>>('more');
  readonly #router = inject(Router);
  readonly #url = toSignal(
    this.#router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.#router.url },
  );
  /** FR-MOB-003.18: a conversation or channel (and a store product) fills the screen, without the tabs. */
  protected readonly fullScreen = computed(() => isFullScreen(this.#url()));
  protected readonly onAccount = computed(() => this.#url().split(/[?#]/)[0] === '/account');
  /** *Más* looks chosen while its grid is open, and on *Mi cuenta*. */
  protected readonly moreSelected = computed(() => this.menu.open() || this.onAccount());
  readonly #notifications = inject(NotificationCount);
  protected readonly connectivity = inject(Connectivity);
  /** Ticks every minute so "actualizado hace…" stays true while offline. */
  readonly #minute = toSignal(interval(60_000), { initialValue: 0 });
  /** FR-MOB-003.11: "Sin conexión · actualizado hace 5 min". */
  protected readonly offlineText = computed(() => {
    this.#minute();
    const savedAt = this.connectivity.savedAt();
    return savedAt ? `Sin conexión · actualizado ${agoText(savedAt)}` : 'Sin conexión';
  });

  constructor() {
    // FR-MOB-001.19: watch the counts from the start, so a rise from 0 pops the badge that appears.
    inject(BadgePulse);
    void this.unread.refresh();
    void this.#notifications.refresh();
    // MOB-001-S06: the tab's unread total and the bell refresh with the screen (FR .12, .13).
    this.refresh.register(() => Promise.all([this.unread.refresh(), this.#notifications.refresh()]), inject(DestroyRef));
    // FR-MOB-003.23: any navigation closes the grid (full screen included), and so does leaving the frame.
    this.#router.events
      .pipe(
        filter((e) => e instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menu.close());
    inject(DestroyRef).onDestroy(() => this.menu.close());
    // MOB-002-S01: register this phone for push, or explain why the first time (FR .1, .2).
    void inject(Push).start();
  }

  protected escape(): void {
    if (!this.menu.open()) return;
    this.menu.close();
    this.more().nativeElement.focus();
  }
}
