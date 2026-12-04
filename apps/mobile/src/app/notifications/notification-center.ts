import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { UiIconName } from '#/ui/icons';
import { Skeleton } from '#/ui/skeleton';
import { AppNotification, AppNotificationList, whenText } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { resolveAppLink } from '../core/app-links';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { refreshable } from '../core/screen-refresh';
import { byDay } from '../messages/message-rows';

/** FR-MOB-003.19: each kind in its own tone, from the theme. */
export type NotificationTone = 'message' | 'confirm' | 'attendance' | 'grade' | 'other';
const TONES: Record<string, NotificationTone> = {
  DIRECT_MESSAGE: 'message',
  CHANNEL_CONFIRMATION: 'confirm',
  ATTENDANCE_RECORDED: 'attendance',
  GRADE_PUBLISHED: 'grade',
};
export function notificationTone(type: string): NotificationTone {
  return TONES[type] ?? 'other';
}

/** FR-MOB-003.19: newest first, under *Hoy*, *Ayer* or the date. */
export function notificationDays<T extends { createdAt: string }>(items: T[], now: Date) {
  return byDay(items, now);
}

const ICONS: Record<string, UiIconName> = {
  DIRECT_MESSAGE: 'message-circle',
  CHANNEL_CONFIRMATION: 'clipboard-check',
  ATTENDANCE_RECORDED: 'clipboard-clock',
  GRADE_PUBLISHED: 'graduation-cap',
};

/**
 * MOB-003-S05, FR-MOB-003.10: the guardian's notifications from every school, newest first, each
 * with its child and school (BR-MOB-003.6) and when. Unread ones stand out. Opening one marks it
 * read and goes where it is about, in its school (a conversation, a channel, a course's Notas or
 * Asistencia); *Marcar todas como leídas* clears them all. Read marks live on the server only
 * (BR-MOB-003.5). Opens from the bell on the top bar.
 */
@Component({
  selector: 'mob-notification-center',
  imports: [Alert, Button, EmptyState, Icon, Skeleton],
  template: `
    <div class="page" data-testid="notification-center">
      <div class="head">
        <button type="button" class="back" aria-label="Volver" data-testid="notifications-back" (click)="back()">
          <ui-icon name="chevron-left" />
        </button>
        <h1 class="title">Notificaciones</h1>
        @if (unread() > 0) {
          <button
            uiButton
            variant="ghost"
            size="sm"
            type="button"
            [loading]="markingAll()"
            [disabled]="connectivity.offline()"
            (click)="markAll()"
          >
            Marcar todas como leídas
          </button>
        }
      </div>
      @if (connectivity.offline() && unread() > 0) {
        <p class="mx offline-note" data-testid="offline-note">{{ offlineAction }}</p>
      }

      @if (failed()) {
        <div uiAlert tone="danger" class="mx" role="alert">
          <ui-icon name="circle-alert" />
          <span>{{ failed() }}</span>
        </div>
      }

      @if (list.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudieron cargar tus notificaciones.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="list.reload()">Reintentar</button>
        </div>
      } @else if (list.value()) {
        @if (items().length) {
          <div role="list" aria-label="Notificaciones" class="days">
          @for (day of days(); track day.key) {
            <h2 class="day" data-testid="notification-day">{{ day.label }}</h2>
          <ul class="rows" role="presentation">
            @for (n of day.items; track n.id) {
              <li role="listitem">
                <button
                  type="button"
                  class="row"
                  [class.unread]="!n.read"
                  [attr.data-type]="n.type"
                  [attr.aria-label]="label(n)"
                  (click)="open(n)"
                >
                  <span class="icon" aria-hidden="true" [attr.data-tone]="tone(n.type)"><ui-icon [name]="icon(n)" /></span>
                  <span class="main">
                    <span class="row-title">{{ n.title }}</span>
                    <span class="row-message">{{ n.message }}</span>
                    <span class="meta">{{ meta(n) }}</span>
                  </span>
                  @if (!n.read) {
                    <span class="dot" aria-hidden="true"></span>
                  }
                </button>
              </li>
            }
          </ul>
          }
          </div>
        } @else {
          <div class="mx">
            <lib-empty-state
              title="Sin notificaciones"
              description="Aquí verás los mensajes, las lecturas por confirmar, las ausencias y las calificaciones de tus hijos."
              icon="bell"
            />
          </div>
        }
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando notificaciones">
          <div uiSkeleton class="block h-16 w-full"></div>
          <div uiSkeleton class="block h-16 w-full"></div>
          <div uiSkeleton class="block h-16 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding-top: 1.25rem;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      margin: 0 1rem 0 0.25rem;
    }
    .back {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: inherit;
      font-size: 1.375rem;
    }
    .title {
      flex: 1;
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .offline-note {
      margin: 0;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .days {
      display: flex;
      flex-direction: column;
    }
    .day {
      margin: 0.75rem 1rem 0.375rem;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      overflow: hidden;
    }
    .rows > li + li {
      border-top: 1px solid var(--ui-line);
    }
    .row {
      width: 100%;
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      min-height: 4rem;
      padding: 0.875rem 1rem;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
    }
    .row.unread {
      background: var(--ui-surface-2);
    }
    .icon {
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-surface-0);
      color: var(--ui-ink-muted);
      font-size: 1.125rem;
    }
    .icon[data-tone='message'] {
      color: var(--ui-action);
      background: var(--ui-action-subtle);
    }
    .icon[data-tone='confirm'] {
      color: var(--color-info);
      background: color-mix(in oklab, var(--color-info) 14%, transparent);
    }
    .icon[data-tone='attendance'] {
      color: var(--color-warning);
      background: color-mix(in oklab, var(--color-warning) 16%, transparent);
    }
    .icon[data-tone='grade'] {
      color: var(--color-success);
      background: color-mix(in oklab, var(--color-success) 14%, transparent);
    }
    .main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .row-title {
      font-size: 0.9375rem;
    }
    .row.unread .row-title {
      font-weight: 700;
    }
    .row-message {
      font-size: 0.875rem;
      color: var(--ui-ink-strong);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .meta {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .dot {
      flex: none;
      width: 0.625rem;
      height: 0.625rem;
      margin-top: 0.375rem;
      border-radius: 9999px;
      background: var(--ui-action);
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class NotificationCenter {
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #schools = inject(MySchools);
  readonly #count = inject(NotificationCount);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  protected readonly list = rxResource({
    stream: () => this.#http.get<AppNotificationList>('/api/v1/notifications'),
  });
  /** The loaded list, with what was marked read here since. */
  protected readonly items = linkedSignal<AppNotification[]>(() => this.list.value()?.notifications ?? []);
  protected readonly unread = linkedSignal(() => this.list.value()?.unread ?? 0);
  protected readonly markingAll = signal(false);
  protected readonly failed = signal<string | null>(null);
  readonly #now = computed(() => (this.list.value(), new Date()));

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.list);
    // The bell follows what this screen knows.
    effect(() => this.#count.set(this.unread()));
  }

  protected readonly days = computed(() => notificationDays(this.items(), this.#now()));

  protected tone(type: string): NotificationTone {
    return notificationTone(type);
  }

  /** Back one screen; opened from a push with nothing behind it, to Inicio (as Android's back, FR-MOB-001.14). */
  protected back(): void {
    const id = (history.state as { navigationId?: number } | null)?.navigationId ?? 1;
    if (id > 1) history.back();
    else void this.#router.navigateByUrl('/home');
  }

  protected icon(n: AppNotification): UiIconName {
    return ICONS[n.type] ?? 'bell';
  }

  /** BR-MOB-003.6: the child and the school, then when. */
  protected meta(n: AppNotification): string {
    return [n.student?.name, n.school?.name, whenText(n.createdAt, this.#now())].filter(Boolean).join(' · ');
  }

  protected label(n: AppNotification): string {
    return `${n.read ? '' : 'Sin leer. '}${n.title}. ${n.message}. ${this.meta(n)}`;
  }

  /** Marks it read (if it wasn't) and opens what it is about in its school; a failed mark still opens it. */
  protected async open(n: AppNotification): Promise<void> {
    this.failed.set(null);
    // Offline, it opens what the phone kept and stays unread (read marks live on the server, BR-MOB-003.5).
    if (!n.read && !this.connectivity.offline()) {
      try {
        await firstValueFrom(this.#http.patch(`/api/v1/notifications/${n.id}/read`, {}));
        this.items.update((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
        this.unread.update((u) => Math.max(0, u - 1));
      } catch {
        // Stays unread; opening it still helps.
      }
    }
    const target = n.link ? resolveAppLink(n.link) : null;
    if (!target) return;
    const organizationId = target.organizationId ?? n.school?.organizationId ?? null;
    if (organizationId) {
      const ok = await this.#schools.chooseOrganization(organizationId).catch(() => false);
      if (!ok) {
        this.failed.set('No se pudo abrir: ya no tienes acceso a ese colegio.');
        return;
      }
    }
    await this.#router.navigate(target.route, { queryParams: target.queryParams });
  }

  protected async markAll(): Promise<void> {
    this.failed.set(null);
    this.markingAll.set(true);
    try {
      await firstValueFrom(this.#http.patch('/api/v1/notifications/read', {}));
      this.items.update((list) => list.map((x) => ({ ...x, read: true })));
      this.unread.set(0);
    } catch {
      this.failed.set('No se pudieron marcar como leídas. Intenta de nuevo.');
    } finally {
      this.markingAll.set(false);
    }
  }
}
