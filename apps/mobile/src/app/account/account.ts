import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { environment } from '../../environments/environment';
import { versionText } from '../core/app-version';
import { displayNameOf } from '../core/mobile-access';
import { MySchools } from '../core/my-schools';
import { Push } from '../core/push';
import { Session } from '../core/session';

/**
 * *Mi cuenta* (FRD §7): name, email, school, notifications, version (with the live update it runs),
 * sign-out (FR-MOB-001.4) and *Eliminar mi cuenta* (FR-MOB-001.11, MOB-001-S04). Opened from the
 * *Más* grid (family/more-grid.ts).
 */
@Component({
  selector: 'mob-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink],
  template: `
    <section class="screen" data-testid="account">
      <h1 class="title">Mi cuenta</h1>
      <dl class="inset-list facts">
        <div class="inset-item">
          <dt>Nombre</dt>
          <dd>{{ name() }}</dd>
        </div>
        <div class="inset-item">
          <dt>Correo</dt>
          <dd>{{ email() }}</dd>
        </div>
        @if (schools.active(); as school) {
          <div class="inset-item">
            <dt>Colegio</dt>
            <dd>
              {{ school.name }}
              @if (schools.canSwitch()) {
                <a routerLink="/schools" class="switch">Cambiar</a>
              }
            </dd>
          </div>
        }
        @if (push.status() !== 'unsupported') {
          <div class="inset-item" data-testid="push-status">
            <dt>Notificaciones</dt>
            <dd>
              @switch (push.status()) {
                @case ('granted') {
                  Activadas
                }
                @case ('denied') {
                  Desactivadas
                  <span class="hint">Actívalas en Ajustes › Skooltrak › Notificaciones.</span>
                }
                @default {
                  <button type="button" class="switch" (click)="enablePush()">Activar</button>
                }
              }
            </dd>
          </div>
        }
        <div class="inset-item">
          <dt>Versión</dt>
          <dd data-testid="app-version">{{ version() }}</dd>
        </div>
      </dl>

      <button
        uiButton
        variant="danger"
        size="lg"
        type="button"
        class="w-full"
        [loading]="signingOut()"
        (click)="signOut()"
      >
        <ui-icon name="log-out" />
        Cerrar sesión
      </button>

      <a routerLink="/account/delete" class="delete" data-testid="delete-account-link">Eliminar mi cuenta</a>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .screen {
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
      padding: 1.25rem 1rem 1.5rem;
    }
    .facts div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.875rem 1rem;
    }
    dt {
      color: var(--ui-ink-muted);
    }
    .hint {
      display: block;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .switch {
      display: block;
      margin-left: auto;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: 0.8125rem;
      color: var(--ui-action);
      text-decoration: none;
    }
    .delete {
      align-self: center;
      padding: 0.75rem 1rem;
      font-size: 0.875rem;
      color: var(--color-error);
      text-decoration: none;
    }
    dd {
      margin: 0;
      text-align: right;
      overflow-wrap: anywhere;
    }
  `,
})
export class Account {
  readonly #session = inject(Session);
  protected readonly schools = inject(MySchools);
  protected readonly push = inject(Push);

  protected readonly name = computed(() => {
    const user = this.#session.user();
    return user ? displayNameOf(user) : '';
  });
  protected readonly email = computed(() => this.#session.user()?.email ?? '');
  protected readonly version = signal(environment.name === 'production' ? '—' : `— (${environment.name})`);
  protected readonly signingOut = signal(false);

  constructor() {
    if (Capacitor.isNativePlatform()) {
      // MOB-001-S03: with the live update the phone runs, if any (the store version doesn't change).
      void Promise.all([App.getInfo(), CapacitorUpdater.current().catch(() => null)]).then(([info, current]) =>
        this.version.set(versionText(info, current?.bundle ?? null, environment.name)),
      );
    }
  }

  /** FR-MOB-002.1: turn notifications on later, from Mi cuenta. */
  protected enablePush(): void {
    void this.push.enable();
  }

  protected async signOut(): Promise<void> {
    this.signingOut.set(true);
    try {
      await this.#session.signOut();
    } finally {
      this.signingOut.set(false);
    }
  }
}
