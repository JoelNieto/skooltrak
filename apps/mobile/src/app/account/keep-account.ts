import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccountDeletionRequestView } from '@/shared';
import { AccountDeletion, deletionDate } from '../core/account-deletion';
import { landingPath } from '../core/guards';
import { Session } from '../core/session';
import { DELETION_PAGE_STYLES } from './deletion-page';

/**
 * MOB-001-S04 (BR-MOB-001.9): a guardian who asked to delete the account signs in again before the
 * date. Keeping it cancels the request; signing out leaves it pending.
 */
@Component({
  selector: 'mob-keep-account',
  imports: [BrandLogo, Button, Icon],
  template: `
    <main class="screen" data-testid="keep-account">
      <ui-brand-logo class="brand" />
      <div class="badge" aria-hidden="true"><ui-icon name="calendar-x" /></div>
      @if (request(); as request) {
        <h1 class="title">Tu cuenta se eliminará el {{ date(request.dueAt) }}</h1>
        <p class="body">
          Pediste eliminarla el {{ date(request.requestedAt) }}. Si la conservas, cancelamos la solicitud y todo
          sigue como antes.
        </p>
      } @else {
        <h1 class="title">Tu cuenta</h1>
      }
      @if (failed()) {
        <p class="error" role="alert">No pudimos cancelar la solicitud. Revisa tu conexión e inténtalo de nuevo.</p>
      }
      <div class="actions">
        <button uiButton variant="primary" size="lg" type="button" class="w-full" [loading]="keeping()" (click)="keep()">
          <ui-icon name="undo-2" />
          Conservar mi cuenta
        </button>
        <button uiButton variant="ghost" size="lg" type="button" class="w-full" (click)="signOut()">
          <ui-icon name="log-out" />
          Cerrar sesión
        </button>
      </div>
    </main>
  `,
  styles: [
    DELETION_PAGE_STYLES,
    `
      .screen {
        padding-top: calc(env(safe-area-inset-top) + 3rem);
      }
      .brand {
        height: 2.25rem;
        align-self: flex-start;
      }
      .badge {
        color: var(--color-error);
      }
    `,
  ],
})
export class KeepAccount {
  readonly #deletion = inject(AccountDeletion);
  readonly #session = inject(Session);
  readonly #router = inject(Router);

  protected readonly request = signal<AccountDeletionRequestView | null>(null);
  protected readonly keeping = signal(false);
  protected readonly failed = signal(false);
  protected readonly date = deletionDate;

  constructor() {
    void this.#deletion.pending().then((request) => {
      if (request) this.request.set(request);
      // Nothing pending (cancelled elsewhere, or never asked): the app as usual.
      else void this.#router.navigateByUrl(landingPath(this.#session), { replaceUrl: true });
    });
  }

  protected async keep(): Promise<void> {
    this.keeping.set(true);
    this.failed.set(false);
    try {
      await this.#deletion.keep();
      await this.#router.navigateByUrl(landingPath(this.#session), { replaceUrl: true });
    } catch {
      this.failed.set(true);
    } finally {
      this.keeping.set(false);
    }
  }

  protected signOut(): void {
    void this.#session.signOut();
  }
}
