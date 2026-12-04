import { AppNotificationList } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session } from './session';

/**
 * FR-MOB-003.10: the unread count on the top bar's bell, across all schools. Refreshed when the
 * family app opens and whenever Notificaciones loads or marks something read; live updates arrive
 * with MOB-002-S05.
 */
@Injectable({ providedIn: 'root' })
export class NotificationCount {
  readonly #http = inject(HttpClient);
  readonly #unread = signal(0);
  readonly unread = this.#unread.asReadonly();
  readonly #known = signal(false);
  /** The count has been loaded at least once (before that, 0 means "not known yet"). */
  readonly known = this.#known.asReadonly();

  constructor() {
    inject(Session).signedOut.subscribe(() => {
      this.#unread.set(0);
      this.#known.set(false);
    });
  }

  set(unread: number): void {
    this.#unread.set(Math.max(0, unread));
    this.#known.set(true);
  }

  async refresh(): Promise<void> {
    try {
      const list = await firstValueFrom(
        this.#http.get<AppNotificationList>('/api/v1/notifications', { params: { take: 1 } }),
      );
      this.#unread.set(list.unread);
      this.#known.set(true);
    } catch {
      // Keep the last known count; the next refresh tries again.
    }
  }
}
