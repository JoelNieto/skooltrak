import { AppDatePipe, Badge, Button, EmptyState, Icon, Loader, PageHeader, Toast } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { NotificationsBadge } from './notifications-badge';

/** `GET /api/v1/notifications` (ASM-001-S08). */
interface NotificationList {
  notifications: {
    id: string;
    type: string;
    title: string;
    message: string;
    read: boolean;
    createdAt: string;
  }[];
  unread: number;
}

/**
 * The caller's notifications, newest first (ASM-001-S08): homeroom alerts, unpublished-grade
 * reminders, join requests. Opening one marks it read; "Marcar todo como leído" clears the badge.
 * The API writes each text in the language on screen (LOC-001-S06).
 */
@Component({
  selector: 'app-notifications-page',
  imports: [AppDatePipe, Badge, Button, EmptyState, Icon, Loader, PageHeader],
  template: `
    <lib-page-header
      [title]="t('notifications.title')"
      [subtitle]="subtitle()"
      [breadcrumbs]="[{ label: t('notifications.home'), link: '/' }, { label: t('notifications.title') }]"
    />
    @if (unread()) {
      <div class="mb-4 flex justify-end">
        <button uiButton variant="ghost" size="sm" type="button" (click)="markAllRead()">
          <ui-icon name="check-check" />
          {{ t('notifications.markAllRead') }}
        </button>
      </div>
    }
    @if (list.isLoading() && !list.hasValue()) {
      <lib-loader />
    } @else if (list.error()) {
      <lib-empty-state [title]="t('notifications.loadFailedTitle')" [description]="t('notifications.loadFailed')" icon="circle-alert" />
    } @else if (!items().length) {
      <lib-empty-state [title]="t('notifications.emptyTitle')" [description]="t('notifications.empty')" icon="bell" />
    } @else {
      <ul class="flex flex-col gap-2" [attr.aria-label]="t('notifications.title')">
        @for (item of items(); track item.id) {
          <li>
            <button
              type="button"
              class="flex w-full items-start gap-3 rounded-box border border-line p-4 text-start hover:bg-surface-2"
              [class.bg-surface-1]="item.read"
              [class.bg-action-subtle]="!item.read"
              [attr.aria-label]="item.read ? item.title : t('notifications.unreadItem', { title: item.title })"
              (click)="markRead(item.id, item.read)"
            >
              <ui-icon [name]="item.read ? 'bell' : 'bell-ring'" class="mt-0.5 text-xl text-ink-muted" />
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-ink-strong">{{ item.title }}</span>
                  @if (!item.read) {
                    <span uiBadge tone="new" size="sm">{{ t('notifications.new') }}</span>
                  }
                </span>
                <span class="mt-1 block text-sm text-ink">{{ item.message }}</span>
                <span class="mt-1 block text-xs text-ink-muted">{{ item.createdAt | appDate: 'dateTime' }}</span>
              </span>
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export default class NotificationsPage {
  #http = inject(HttpClient);
  #toast = inject(Toast);
  #badge = inject(NotificationsBadge);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.t;

  public readonly list = httpResource<NotificationList>(() => {
    // Read so that a language switch asks again: the interceptor doesn't re-send on its own.
    this.#i18n.language();
    return { url: '/api/v1/notifications' };
  });
  protected readonly items = computed(() => (this.list.hasValue() ? this.list.value().notifications : []));
  protected readonly unread = computed(() => (this.list.hasValue() ? this.list.value().unread : 0));
  protected readonly subtitle = computed(() => {
    // A list that didn't load says nothing about what is unread.
    if (this.list.error()) return '';
    const count = this.unread();
    if (!count) return this.t('notifications.upToDate');
    return count === 1 ? this.t('notifications.oneUnread') : this.t('notifications.manyUnread', { count });
  });

  protected async markRead(id: string, read: boolean): Promise<void> {
    if (read) return;
    try {
      await firstValueFrom(this.#http.patch(`/api/v1/notifications/${id}/read`, {}));
      this.list.reload();
      this.#badge.refresh();
    } catch {
      this.#toast.showError(this.t('notifications.markReadFailed'));
    }
  }

  protected async markAllRead(): Promise<void> {
    try {
      await firstValueFrom(this.#http.patch('/api/v1/notifications/read', {}));
      this.list.reload();
      this.#badge.refresh();
    } catch {
      this.#toast.showError(this.t('notifications.markAllReadFailed'));
    }
  }
}
