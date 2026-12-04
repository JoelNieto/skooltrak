import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session } from './session';

interface CommunicationUnread {
  channels: number;
  direct: number;
  inbox: number;
}

/**
 * FR-MOB-003.4: the Mensajes tab's total unread count (channel posts + direct messages). Refreshed
 * when the family app opens, when Mensajes is shown and after reading; live updates arrive with
 * MOB-002-S05.
 */
@Injectable({ providedIn: 'root' })
export class Unread {
  readonly #http = inject(HttpClient);
  readonly #counts = signal<CommunicationUnread | null>(null);

  /** The counts have been loaded at least once. */
  readonly known = computed(() => this.#counts() !== null);

  readonly total = computed(() => {
    const c = this.#counts();
    return c ? c.channels + c.direct : 0;
  });

  constructor() {
    inject(Session).signedOut.subscribe(() => this.#counts.set(null));
  }

  async refresh(): Promise<void> {
    try {
      this.#counts.set(await firstValueFrom(this.#http.get<CommunicationUnread>('/api/v1/communication/unread')));
    } catch {
      // Keep the last known count; the next refresh tries again.
    }
  }
}
