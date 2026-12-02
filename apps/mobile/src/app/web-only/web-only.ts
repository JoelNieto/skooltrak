import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { openExternal, webAppLink } from '../core/external-link';
import { displayNameOf } from '../core/mobile-access';
import { Session } from '../core/session';

/**
 * FR-MOB-001.8: anyone without a mobile experience in this release (every role but a guardian, or an
 * account that hasn't finished onboarding) sees this screen and never any school data.
 */
@Component({
  selector: 'mob-web-only',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandLogo, Button, Icon],
  template: `
    <main class="screen" data-testid="web-only">
      <ui-brand-logo class="brand" />
      <div class="badge" aria-hidden="true"><ui-icon name="globe" /></div>

      @if (finishSetup()) {
        <h1 class="title">Termina de configurar tu cuenta en la web</h1>
        <p class="body">
          Tu cuenta todavía no está lista. Entra a Skooltrak desde un navegador para completar la
          configuración y luego vuelve a la app.
        </p>
      } @else {
        <h1 class="title">Disponible en la web</h1>
        <p class="body">
          Por ahora la app es para madres, padres y acudientes. Puedes usar todas las funciones de tu
          cuenta en la web.
        </p>
      }

      <p class="who">Sesión iniciada como <strong>{{ name() }}</strong></p>

      <div class="actions">
        <button uiButton variant="primary" size="lg" type="button" class="w-full" (click)="openWeb()">
          <ui-icon name="external-link" />
          Abrir Skooltrak en la web
        </button>
        <button uiButton variant="ghost" size="lg" type="button" class="w-full" (click)="signOut()">
          <ui-icon name="log-out" />
          Cerrar sesión
        </button>
      </div>
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
    }
    .screen {
      box-sizing: border-box;
      max-width: 28rem;
      margin: 0 auto;
      padding: calc(env(safe-area-inset-top) + 3rem) 1.5rem calc(env(safe-area-inset-bottom) + 2rem);
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .brand {
      height: 2.25rem;
      align-self: flex-start;
    }
    .badge {
      margin-top: 2rem;
      width: 3rem;
      height: 3rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      border: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: var(--ui-action);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
      line-height: 1.2;
    }
    .body,
    .who {
      margin: 0;
      color: var(--ui-ink-muted);
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-top: 1rem;
    }
  `,
})
export class WebOnly {
  readonly #session = inject(Session);

  protected readonly finishSetup = computed(() => this.#session.access() === 'finish-setup');
  protected readonly name = computed(() => {
    const user = this.#session.user();
    return user ? displayNameOf(user) : '';
  });

  protected openWeb(): void {
    void openExternal(webAppLink('/'));
  }

  protected signOut(): void {
    void this.#session.signOut();
  }
}
