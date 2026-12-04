import { AccountDeletionRequestView } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session } from './session';

const PATH = '/api/v1/me/account-deletion-request';

/** "2 de enero de 2027": when a pending request will be carried out. */
export function deletionDate(iso: string): string {
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}

/**
 * MOB-001-S04: the guardian's account deletion request (FR-MOB-001.11). Requesting ends every
 * session on the server, so the phone then forgets its own; while a request is pending, signing in
 * again leads to *Conservar mi cuenta* (BR-MOB-001.9). The check runs once per session.
 */
@Injectable({ providedIn: 'root' })
export class AccountDeletion {
  readonly #http = inject(HttpClient);
  readonly #session = inject(Session);
  #pending: Promise<AccountDeletionRequestView | null> | null = null;

  constructor() {
    this.#session.signedOut.subscribe(() => (this.#pending = null));
  }

  /** The pending request, or null. Offline or failing, the app opens as usual: it asks again next time. */
  pending(): Promise<AccountDeletionRequestView | null> {
    this.#pending ??= firstValueFrom(this.#http.get<AccountDeletionRequestView | null>(PATH)).catch(() => {
      this.#pending = null;
      return null;
    });
    return this.#pending;
  }

  /** Records the request; the server has then signed this user out everywhere, so the phone forgets the session. */
  async request(): Promise<AccountDeletionRequestView> {
    const request = await firstValueFrom(this.#http.post<AccountDeletionRequestView>(PATH, {}));
    await this.#session.endedOnServer();
    return request;
  }

  /** *Conservar mi cuenta*: cancels the pending request. */
  async keep(): Promise<void> {
    await firstValueFrom(this.#http.delete(PATH));
    this.#pending = Promise.resolve(null);
  }
}
