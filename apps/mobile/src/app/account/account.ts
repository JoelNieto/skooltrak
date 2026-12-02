import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';
import { displayNameOf } from '../core/mobile-access';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';

/**
 * Account screen (FRD §7): name, email, version and sign-out (FR-MOB-001.4).
 * "Eliminar mi cuenta" arrives with MOB-001-S04.
 */
@Component({
  selector: 'mob-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink],
  template: `
    <section class="screen" data-testid="account">
      <h1 class="title">Mi cuenta</h1>
      <dl class="facts">
        <div>
          <dt>Nombre</dt>
          <dd>{{ name() }}</dd>
        </div>
        <div>
          <dt>Correo</dt>
          <dd>{{ email() }}</dd>
        </div>
        @if (schools.active(); as school) {
          <div>
            <dt>Colegio</dt>
            <dd>
              {{ school.name }}
              @if (schools.canSwitch()) {
                <a routerLink="/schools" class="switch">Cambiar</a>
              }
            </dd>
          </div>
        }
        <div>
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
    .facts {
      margin: 0;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .facts div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.875rem 1rem;
    }
    .facts div + div {
      border-top: 1px solid var(--ui-line);
    }
    dt {
      color: var(--ui-ink-muted);
    }
    .switch {
      display: block;
      font-size: 0.8125rem;
      color: var(--ui-action);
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

  protected readonly name = computed(() => {
    const user = this.#session.user();
    return user ? displayNameOf(user) : '';
  });
  protected readonly email = computed(() => this.#session.user()?.email ?? '');
  protected readonly version = signal(environment.name === 'production' ? '—' : `— (${environment.name})`);
  protected readonly signingOut = signal(false);

  constructor() {
    if (Capacitor.isNativePlatform()) {
      void App.getInfo().then((info) => {
        const suffix = environment.name === 'production' ? '' : ` · ${environment.name}`;
        this.version.set(`${info.version} (${info.build})${suffix}`);
      });
    }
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
