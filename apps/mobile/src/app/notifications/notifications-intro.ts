import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Push } from '../core/push';

/**
 * FR-MOB-002.1: before the system asks, the app says why it wants to send notifications. Either
 * answer leads to Inicio; refusing changes nothing else in the app.
 */
@Component({
  selector: 'mob-notifications-intro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandLogo, Button, Icon],
  template: `
    <main class="screen" data-testid="notifications-intro">
      <ui-brand-logo class="brand" />
      <div class="badge" aria-hidden="true"><ui-icon name="bell-ring" /></div>
      <h1 class="title">Entérate de lo importante a tiempo</h1>
      <p class="body">
        Te avisaremos cuando la escuela o un docente te escriba. Las emergencias y los avisos importantes
        llegan al momento.
      </p>
      <p class="body">
        Los avisos solo dicen de qué colegio son y quién escribe; el mensaje lo lees dentro de la app.
      </p>
      <div class="actions">
        <button uiButton variant="primary" size="lg" type="button" class="w-full" [loading]="asking()" (click)="enable()">
          Activar notificaciones
        </button>
        <button uiButton variant="ghost" size="lg" type="button" class="w-full" (click)="later()">Ahora no</button>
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
    .body {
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
export class NotificationsIntro {
  readonly #push = inject(Push);
  readonly #router = inject(Router);
  protected readonly asking = signal(false);

  protected async enable(): Promise<void> {
    this.asking.set(true);
    try {
      await this.#push.enable();
    } finally {
      this.asking.set(false);
      await this.#router.navigateByUrl('/home', { replaceUrl: true });
    }
  }

  protected later(): void {
    this.#push.later();
    void this.#router.navigateByUrl('/home', { replaceUrl: true });
  }
}
