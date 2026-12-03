import { Icon } from '#/ui/icon';
import { agoText } from '@/shared';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { interval } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { Push } from '../core/push';
import { Unread } from '../core/unread';
import { SchoolCrest } from '../schools/school-crest';

/**
 * The guardian's app frame (MOB-003 §7): the active school on top (FR-MOB-001.7) and the bottom
 * tabs, as in the design: Inicio (MOB-003-S01), Cursos (S04), Mensajes with the unread total (S02)
 * and Más (account, school picker); Pagos arrives with FIN-001. The bell opens Notificaciones (S05).
 * Offline, a banner says so and how old what is shown is (S06, FR-MOB-003.11).
 */
@Component({
  selector: 'mob-family-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, RouterLinkActive, RouterOutlet, SchoolCrest],
  template: `
    <header class="bar">
      @if (schools.active(); as school) {
        <div class="school" data-testid="active-school">
          <mob-school-crest [name]="school.name" [logoUrl]="school.logoUrl" [primaryColor]="school.primaryColor" />
          <div class="school-text">
            <span class="school-name">{{ school.name }}</span>
            @if (schools.canSwitch()) {
              <a routerLink="/schools" class="switch" data-testid="switch-school">Cambiar colegio</a>
            }
          </div>
        </div>
      }
      <a
        routerLink="/notifications"
        class="bell"
        data-testid="notifications-link"
        [attr.aria-label]="notifications.unread() ? 'Notificaciones, ' + notifications.unread() + ' sin leer' : 'Notificaciones'"
      >
        <ui-icon name="bell" />
        @if (notifications.unread()) {
          <span class="bell-badge" data-testid="notifications-unread">{{ notifications.unread() > 99 ? '99+' : notifications.unread() }}</span>
        }
      </a>
    </header>
    @if (connectivity.offline()) {
      <div class="offline" role="status" data-testid="offline-banner">
        <ui-icon name="wifi-off" />
        <span>{{ offlineText() }}</span>
      </div>
    }

    <main class="content">
      <router-outlet />
    </main>

    <nav class="tabs" aria-label="Secciones">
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
            <span class="tab-badge" data-testid="messages-unread">{{ unread.total() > 99 ? '99+' : unread.total() }}</span>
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
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
    }
    .bar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      min-height: 3.5rem;
      padding: calc(env(safe-area-inset-top) + 0.5rem) 1rem 0.5rem;
      border-bottom: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .offline {
      position: sticky;
      top: calc(env(safe-area-inset-top) + 3.5rem);
      z-index: 9;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 1rem;
      background: var(--ui-surface-2);
      color: var(--ui-ink-strong);
      font-size: 0.8125rem;
      font-weight: 500;
      border-bottom: 1px solid var(--ui-line);
    }
    .bell {
      position: relative;
      margin-left: auto;
      width: 2.75rem;
      height: 2.75rem;
      flex: none;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      color: var(--ui-ink-strong);
      font-size: 1.375rem;
    }
    .bell-badge {
      position: absolute;
      top: 0.25rem;
      right: 0.125rem;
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
    .school {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
      --crest-size: 2.5rem;
    }
    .school-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .school-name {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .switch {
      font-size: 0.8125rem;
      color: var(--ui-action);
      text-decoration: none;
    }
    .content {
      flex: 1;
      padding-bottom: calc(env(safe-area-inset-bottom) + 4.5rem);
    }
    .tabs {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 10;
      display: flex;
      justify-content: space-around;
      padding: 0.375rem 0.5rem calc(env(safe-area-inset-bottom) + 0.375rem);
      border-top: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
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
  protected readonly schools = inject(MySchools);
  protected readonly unread = inject(Unread);
  protected readonly notifications = inject(NotificationCount);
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
    void this.unread.refresh();
    void this.notifications.refresh();
    // MOB-002-S01: register this phone for push, or explain why the first time (FR .1, .2).
    void inject(Push).start();
  }
}
