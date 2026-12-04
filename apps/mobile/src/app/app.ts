import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { landingPath } from './core/guards';
import { BackButton } from './core/back-button';
import { SwipeBack } from './core/swipe-back';
import { Push } from './core/push';
import { ReturnRefresh } from './core/return-refresh';
import { ScrollMemory } from './core/scroll-memory';
import { Session } from './core/session';

/**
 * Root: the splash while the stored session is checked, a "no connection" screen when a stored
 * session can't be checked, and the routed screens otherwise.
 */
@Component({
  selector: 'mob-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandLogo, Button, Icon, RouterOutlet],
  template: `
    @switch (session.status()) {
      @case ('restoring') {
        <div class="splash" data-testid="splash" aria-busy="true">
          <ui-brand-logo class="brand" />
        </div>
      }
      @case ('unreachable') {
        <main class="splash" data-testid="unreachable">
          <ui-brand-logo class="brand" />
          <p class="msg">No pudimos conectar con Skooltrak. Revisa tu conexión a internet.</p>
          <button uiButton variant="primary" type="button" (click)="retry()">
            <ui-icon name="refresh-cw" />
            Reintentar
          </button>
        </main>
      }
      @default {
        <router-outlet />
      }
    }
  `,
  styles: `
    .splash {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1.25rem;
      padding: 1.5rem;
      text-align: center;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
    }
    .brand {
      height: 2.5rem;
    }
    .msg {
      margin: 0;
      max-width: 20rem;
      color: var(--ui-ink-muted);
    }
  `,
})
export class App {
  protected readonly session = inject(Session);
  readonly #router = inject(Router);

  constructor() {
    void this.session.ready();
    // Listen before anything else, so a tap that launched the app still opens its item (FR-MOB-002.6).
    void inject(Push).listen();
    // MOB-001-S06: fresh data on return (FR .12), Android back (FR .14), scroll position (FR .15).
    inject(ReturnRefresh).start();
    inject(BackButton).start();
    inject(SwipeBack).start();
    inject(ScrollMemory).start();
  }

  protected async retry(): Promise<void> {
    await this.session.retry();
    if (this.session.status() !== 'unreachable') {
      await this.#router.navigateByUrl(landingPath(this.session), { replaceUrl: true });
    }
  }
}
