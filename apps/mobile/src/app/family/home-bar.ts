import { Icon } from '#/ui/icon';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { SchoolCrest } from '../schools/school-crest';
import { BadgePop } from './badge-pop';

/**
 * Inicio's top bar, as in the design: the active school (FR-MOB-001.7) with *Cambiar colegio*, and
 * the bell that opens Notificaciones with its count (MOB-003-S05). Only Inicio has it; the other
 * screens start with their own title.
 */
@Component({
  selector: 'mob-home-bar',
  imports: [BadgePop, Icon, RouterLink, SchoolCrest],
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
          <span class="bell-badge" data-testid="notifications-unread" [mobBadgePop]="'notifications'">{{ notifications.unread() > 99 ? '99+' : notifications.unread() }}</span>
        }
      </a>
    </header>
  `,
  styles: `
    .bar {
      display: flex;
      align-items: center;
      min-height: 3.75rem;
      padding: 1rem 1rem 0.5rem;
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
  `,
})
export class HomeBar {
  protected readonly schools = inject(MySchools);
  protected readonly notifications = inject(NotificationCount);
}
