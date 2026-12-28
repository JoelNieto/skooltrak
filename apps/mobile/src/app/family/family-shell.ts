import { Icon } from '#/ui/icon';
import { agoText } from '@/shared';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, interval, map } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { NotificationCount } from '../core/notification-count';
import { Push } from '../core/push';
import { ScreenRefresh } from '../core/screen-refresh';
import { Unread } from '../core/unread';
import { PullToRefresh } from './pull-to-refresh';
import { BadgePop, BadgePulse } from './badge-pop';

/** A direct conversation or a channel opened from Mensajes (not a course's Canal), or a store product (STO-001-S11). */
export function isFullScreen(url: string): boolean {
  return /^\/(messages\/(direct|channels)|store\/[^/?#]+\/products)\/[^/?#]+/.test(url);
}

/**
 * The guardian's app frame (MOB-003 §7): the bottom tabs, as in the design: Inicio (MOB-003-S01),
 * Cursos (S04), Mensajes with the unread total (S02) and Más (account, school picker); Pagos arrives
 * with FIN-001. Each screen starts with its own title; only Inicio has the school and the bell
 * (\`HomeBar\`).
 * Offline, a banner says so and how old what is shown is (S06, FR-MOB-003.11).
 */
@Component({
  selector: 'mob-family-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BadgePop, Icon, PullToRefresh, RouterLink, RouterLinkActive, RouterOutlet],
  host: { '[class.tabs-hidden]': 'fullScreen()' },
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

    <!-- FR-MOB-001.20: a conversation slides the tabs away (out of reach and of the accessibility tree). -->
    <nav class="tabs" aria-label="Secciones" [attr.inert]="fullScreen() || null">
      <a routerLink="/home" routerLinkActive="tab-active" ariaCurrentWhenActive="page" class="tab">
        <ui-icon name="house" />
        <span>Inicio</span>
      </a>
      <a routerLink="/courses" routerLinkActive="tab-active" ariaCurrentWhenActive="page" class="tab" data-testid="courses-tab">
        <ui-icon name="book-open" />
        <span>Cursos</span>
      </a>
      <a routerLink="/messages" routerLinkActive="tab-active" ariaCurrentWhenActive="page" class="tab" data-testid="messages-tab">
        <span class="tab-icon">
          <ui-icon name="messages-square" />
          @if (unread.total() > 0) {
            <span class="tab-badge" data-testid="messages-unread" [mobBadgePop]="'messages'">{{ unread.total() > 99 ? '99+' : unread.total() }}</span>
          }
        </span>
        <span>Mensajes</span>
      </a>
      <a
        routerLink="/account"
        routerLinkActive="tab-active"
        ariaCurrentWhenActive="page"
        class="tab"
        data-testid="account-link"
      >
        <ui-icon name="menu" />
        <span>Más</span>
      </a>
    </nav>
  `,
  styles: `
    :host {
      /* Where a pinned message box sits (the Composer): above the tabs, or on the edge without them. */
      --mob-composer-bottom: calc(env(safe-area-inset-bottom) + 3.8125rem);
      --mob-composer-pad: 0px;
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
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
      padding-bottom: calc(env(safe-area-inset-bottom) + 4.5rem);
    }
    /* FR-MOB-001.19: a reload keeps the screen, dimmed, until the new data arrives. */
    .content[aria-busy='true'] {
      opacity: 0.55;
    }
    :host(.tabs-hidden) {
      --mob-composer-bottom: 0px;
      --mob-composer-pad: env(safe-area-inset-bottom);
    }
    :host(.tabs-hidden) .content {
      padding-bottom: env(safe-area-inset-bottom);
    }
    .tabs {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 10;
      /* FR-MOB-001.17: stays still while screens slide (styles.css). */
      view-transition-name: tab-bar;
      display: flex;
      justify-content: space-around;
      padding: 0.375rem 0.5rem calc(env(safe-area-inset-bottom) + 0.375rem);
      border-top: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      transition:
        transform 0.22s var(--ui-ease),
        visibility 0s;
    }
    /* Slides down, then is hidden (so it can't be reached); comes back up at once visible. */
    :host(.tabs-hidden) .tabs {
      transform: translateY(100%);
      visibility: hidden;
      transition:
        transform 0.22s var(--ui-ease),
        visibility 0s linear 0.22s;
    }
    .tab {
      flex: 1;
      min-height: 3rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.125rem;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
      text-decoration: none;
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
    .tab-active {
      color: var(--ui-action);
      font-weight: 600;
    }
  `,
})
export class FamilyShell {
  protected readonly unread = inject(Unread);
  protected readonly refresh = inject(ScreenRefresh);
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
    // MOB-002-S01: register this phone for push, or explain why the first time (FR .1, .2).
    void inject(Push).start();
  }
}
