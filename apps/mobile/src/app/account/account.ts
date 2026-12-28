import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { catchError, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { versionText } from '../core/app-version';
import { displayNameOf } from '../core/mobile-access';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { refreshable } from '../core/screen-refresh';
import { ALL_CHILDREN } from '../home/home-selection';
import { Push } from '../core/push';
import { Session } from '../core/session';
import { BadgePop } from '../family/badge-pop';
import { StoreApi } from '../store/store-api';
import { storeRows } from '../store/store-views';

/**
 * Account screen (FRD §7): name, email, version (with the live update it runs) and sign-out (FR-MOB-001.4),
 * and *Eliminar mi cuenta* (FR-MOB-001.11, MOB-001-S04). Más is also the family's menu (FR-MOB-003.21):
 * Tareas, Horario de clases and Notificaciones above the account, with a *Tienda* row per store of a
 * child's school (STO-001-S11).
 */
@Component({
  selector: 'mob-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BadgePop, Button, Icon, RouterLink],
  template: `
    <section class="screen" data-testid="account">
      <h1 class="title">Más</h1>
      <!-- FR-MOB-003.21: the family's screens that aren't tabs, on Inicio's remembered child. -->
      <nav class="inset-list screens" aria-label="Pantallas">
        <a class="inset-item shortcut" routerLink="/tareas" [queryParams]="childParams()" data-testid="tareas-link">
          <ui-icon name="calendar-check" />
          <span>Tareas</span>
          <ui-icon name="chevron-right" class="chev" />
        </a>
        <a class="inset-item shortcut" routerLink="/schedule" [queryParams]="childParams()" data-testid="schedule-link">
          <ui-icon name="calendar-clock" />
          <span>Horario de clases</span>
          <ui-icon name="chevron-right" class="chev" />
        </a>
        <!-- FR-STO-001.23: one row per store of a child's school. -->
        @for (row of storeRows(); track row.slug) {
          <a class="inset-item shortcut" [routerLink]="['/store', row.slug]" data-testid="store-link">
            <ui-icon name="store" />
            <span>{{ row.label }}</span>
            <ui-icon name="chevron-right" class="chev" />
          </a>
        }
        <a
          class="inset-item shortcut"
          routerLink="/notifications"
          data-testid="notifications-link"
          [attr.aria-label]="notifications.unread() ? 'Notificaciones, ' + notifications.unread() + ' sin leer' : null"
        >
          <ui-icon name="bell" />
          <span>Notificaciones</span>
          @if (notifications.unread()) {
            <span class="count" aria-hidden="true" data-testid="menu-unread" [mobBadgePop]="'notifications'">{{ notifications.unread() > 99 ? '99+' : notifications.unread() }}</span>
          }
          <ui-icon name="chevron-right" class="chev" />
        </a>
      </nav>

      <h2 class="h inset-head">Mi cuenta</h2>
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
    .shortcut {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.25rem;
      padding: 0.75rem 1rem;
      color: inherit;
      font-weight: 600;
      text-decoration: none;
    }
    .shortcut > span:not(.count) {
      flex: 1;
    }
    .screens {
      display: flex;
      flex-direction: column;
      /* The icon (1rem) after the row's padding and gap. */
      --inset-divider-start: 2.75rem;
    }
    .count {
      min-width: 1.5rem;
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
      background: var(--color-error);
      color: white;
      font-size: 0.75rem;
      font-weight: 700;
      text-align: center;
    }
    .h {
      margin: 0 0 -1rem;
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .shortcut .chev {
      color: var(--ui-ink-muted);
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
  readonly #store = inject(StoreApi);
  protected readonly schools = inject(MySchools);
  protected readonly push = inject(Push);
  protected readonly notifications = inject(NotificationCount);

  /**
   * FR-MOB-003.21: Tareas and Horario open on the child last chosen on Inicio; without one (or on
   * Todos) they pick their own (remembered, default, first). The screens ignore an unlinked id.
   */
  protected readonly childParams = computed(() => {
    const child = homeChild(this.#session.user()?.id);
    return child ? { child } : {};
  });

  /** The organization's stores; a failed read only means no row. */
  protected readonly stores = rxResource({
    params: () => this.schools.active()?.organizationId,
    stream: () => this.#store.schools().pipe(catchError(() => of([]))),
  });
  protected readonly storeRows = computed(() =>
    storeRows(this.stores.value() ?? [], this.schools.schools(), this.schools.active()?.organizationId),
  );

  protected readonly name = computed(() => {
    const user = this.#session.user();
    return user ? displayNameOf(user) : '';
  });
  protected readonly email = computed(() => this.#session.user()?.email ?? '');
  protected readonly version = signal(environment.name === 'production' ? '—' : `— (${environment.name})`);
  protected readonly signingOut = signal(false);

  constructor() {
    refreshable(this.stores);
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

/** Inicio's remembered child (FR-MOB-003.3), or null on *Todos* / nothing stored. */
export function homeChild(userId: string | undefined): string | null {
  if (!userId) return null;
  try {
    const value = localStorage.getItem(`skooltrak.home.selection.${userId}`);
    return value && value !== ALL_CHILDREN ? value : null;
  } catch {
    return null;
  }
}
