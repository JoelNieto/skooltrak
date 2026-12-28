import { Icon } from '#/ui/icon';
import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { MoreMenu } from '../core/more-menu';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { refreshable } from '../core/screen-refresh';
import { FROM_MORE } from '../core/screen-transitions';
import { Session } from '../core/session';
import { ALL_CHILDREN } from '../home/home-selection';
import { StoreApi } from '../store/store-api';
import { storeRows } from '../store/store-views';
import { BadgePop } from './badge-pop';

interface Tile {
  id: string;
  testid: string;
  icon: 'calendar-check' | 'calendar-clock' | 'store' | 'bell' | 'school' | 'user-round';
  label: string;
  link: string | string[];
  params?: Record<string, string>;
  unread?: number;
}

/**
 * The family's screens that aren't tabs (FR-MOB-003.21, .23): the grid the floating bar grows into
 * when *Más* opens it, with a *Tienda* tile per store of a child's school (STO-001-S11). It lives as
 * long as the frame, so the stores are already there when it opens.
 */
@Component({
  selector: 'mob-more-grid',
  imports: [BadgePop, Icon, RouterLink],
  host: {
    id: 'more-grid',
    'data-testid': 'more-grid',
    '[class.open]': 'menu.open()',
    '[attr.inert]': 'menu.open() ? null : true',
  },
  template: `
    <div class="clip">
      <ul class="grid" [class.two]="tiles().length === 4" aria-label="Más opciones">
        @for (tile of tiles(); track tile.id) {
          <li>
            <a
              class="tile"
              [routerLink]="tile.link"
              [queryParams]="tile.params"
              [info]="fromMore"
              [attr.data-testid]="tile.testid"
              [attr.aria-label]="tile.unread ? tile.label + ', ' + tile.unread + ' sin leer' : null"
              (click)="menu.close()"
            >
              <span class="icon">
                <ui-icon [name]="tile.icon" />
                @if (tile.unread) {
                  <span class="count" aria-hidden="true" data-testid="menu-unread" [mobBadgePop]="'notifications'">{{
                    tile.unread > 99 ? '99+' : tile.unread
                  }}</span>
                }
              </span>
              <span class="tile-label">{{ tile.label }}</span>
            </a>
          </li>
        }
      </ul>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: 0fr;
      visibility: hidden;
      transition:
        grid-template-rows 0.32s var(--ui-ease),
        visibility 0s linear 0.32s;
    }
    :host(.open) {
      grid-template-rows: 1fr;
      visibility: visible;
      transition: grid-template-rows 0.32s var(--ui-ease);
    }
    .clip {
      min-height: 0;
      overflow: hidden;
    }
    .grid {
      /* On a very short screen the grid scrolls instead of leaving it. */
      max-height: calc(100dvh - env(safe-area-inset-top) - var(--mob-bar-space, 6rem) - 1rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: pan-y;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.5rem;
      margin: 0;
      padding: 0.75rem 0.75rem 0.25rem;
      list-style: none;
    }
    .grid.two {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    li {
      display: grid;
    }
    .tile {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      min-width: 0;
      min-height: 5.75rem;
      padding: 0.75rem 0.25rem;
      border-radius: 1.25rem;
      background: var(--mob-tile);
      color: var(--ui-ink-strong);
      font-size: 0.8125rem;
      font-weight: 500;
      line-height: 1.2;
      text-align: center;
      text-decoration: none;
    }
    .icon {
      position: relative;
      display: inline-flex;
      color: var(--ui-action);
    }
    .icon > ui-icon {
      font-size: 1.625rem;
    }
    /* Not "label": DaisyUI's .label greys its text. */
    .tile-label {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      max-width: 100%;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    .count {
      position: absolute;
      top: -0.4375rem;
      left: 1rem;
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
    /* A 320 px phone: smaller gaps and labels, so "Notificaciones" stays whole. */
    @media (max-width: 22.4375rem) {
      .grid {
        gap: 0.375rem;
        padding-inline: 0.5rem;
      }
      .tile {
        padding-inline: 0.125rem;
        font-size: 0.75rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host,
      :host(.open) {
        transition: none;
      }
    }
  `,
})
export class MoreGrid {
  readonly #session = inject(Session);
  readonly #store = inject(StoreApi);
  readonly #schools = inject(MySchools);
  readonly #notifications = inject(NotificationCount);
  protected readonly menu = inject(MoreMenu);
  protected readonly fromMore = FROM_MORE;

  /**
   * FR-MOB-003.21: Tareas and Horario open on the child last chosen on Inicio; without one (or on
   * Todos) they pick their own (remembered, default, first). Read again each time the grid opens:
   * the choice is in the phone's storage, which signals don't see.
   */
  readonly #childParams = computed((): Record<string, string> => {
    this.menu.open();
    const child = homeChild(this.#session.user()?.id);
    return child ? { child } : {};
  });

  /** The organization's stores; a failed read only means no tile. */
  protected readonly stores = rxResource({
    params: () => this.#schools.active()?.organizationId,
    stream: () => this.#store.schools().pipe(catchError(() => of([]))),
  });

  protected readonly tiles = computed((): Tile[] => {
    const params = this.#childParams();
    const stores = storeRows(
      this.stores.value() ?? [],
      this.#schools.schools(),
      this.#schools.active()?.organizationId,
    );
    return [
      { id: 'tareas', testid: 'more-tareas', icon: 'calendar-check', label: 'Tareas', link: '/tareas', params },
      { id: 'schedule', testid: 'more-schedule', icon: 'calendar-clock', label: 'Horario', link: '/schedule', params },
      ...stores.map(
        (row): Tile => ({
          id: `store-${row.slug}`,
          testid: 'more-store',
          icon: 'store',
          label: row.label,
          link: ['/store', row.slug],
        }),
      ),
      {
        id: 'notifications',
        testid: 'more-notifications',
        icon: 'bell',
        label: 'Notificaciones',
        link: '/notifications',
        unread: this.#notifications.unread(),
      },
      ...(this.#schools.canSwitch()
        ? [
            {
              id: 'schools',
              testid: 'more-schools',
              icon: 'school',
              label: 'Cambiar colegio',
              link: '/schools',
            } satisfies Tile,
          ]
        : []),
      { id: 'account', testid: 'more-account', icon: 'user-round', label: 'Mi cuenta', link: '/account' },
    ];
  });

  constructor() {
    refreshable(this.stores);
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
