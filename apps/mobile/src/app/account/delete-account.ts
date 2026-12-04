import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccountDeletion } from '../core/account-deletion';
import { Session } from '../core/session';
import { DELETION_PAGE_STYLES } from './deletion-page';

/**
 * MOB-001-S04 (FR-MOB-001.11): what deleting the account means, and the confirmation. The account is
 * deleted 30 days later (BR-MOB-001.7); until then signing in can keep it (BR-MOB-001.9).
 */
@Component({
  selector: 'mob-delete-account',
  imports: [Button, Icon, RouterLink],
  template: `
    <main class="screen" data-testid="delete-account">
      <a routerLink="/account" class="back" aria-label="Volver a Mi cuenta"><ui-icon name="chevron-left" /></a>
      <div class="badge danger" aria-hidden="true"><ui-icon name="trash-2" /></div>
      <h1 class="title">Eliminar mi cuenta</h1>
      <p class="body">
        Tu cuenta se eliminará dentro de 30 días. Hasta entonces puedes cambiar de opinión: inicia sesión y elige
        «Conservar mi cuenta».
      </p>

      <ul class="what" aria-label="Qué pasa al eliminarla">
        <li>
          <ui-icon name="log-out" />
          <span>Cerramos tu sesión en todos tus dispositivos y dejas de recibir notificaciones.</span>
        </li>
        <li>
          <ui-icon name="calendar-x" />
          <span>A los 30 días borramos tu acceso y tus datos personales: nombre, correo y foto.</span>
        </li>
        <li>
          <ui-icon name="messages-square" />
          <span>Tus mensajes quedan en el historial del colegio como «Usuario eliminado».</span>
        </li>
        <li>
          <ui-icon name="graduation-cap" />
          <span>Los registros del colegio sobre tus hijos no cambian. Para eso, habla con el colegio.</span>
        </li>
      </ul>

      @if (email()) {
        <p class="body">Te enviaremos la confirmación a <strong>{{ email() }}</strong>.</p>
      }
      @if (failed()) {
        <p class="error" role="alert">No pudimos enviar tu solicitud. Revisa tu conexión e inténtalo de nuevo.</p>
      }

      <div class="actions">
        <button uiButton variant="danger" size="lg" type="button" class="w-full" [loading]="sending()" (click)="confirm()">
          <ui-icon name="trash-2" />
          Eliminar mi cuenta
        </button>
        <a uiButton variant="ghost" size="lg" class="w-full" routerLink="/account">Cancelar</a>
      </div>
    </main>
  `,
  styles: [
    DELETION_PAGE_STYLES,
    `
      .back {
        align-self: flex-start;
        margin-left: -0.75rem;
        width: 2.75rem;
        height: 2.75rem;
        display: grid;
        place-items: center;
        border-radius: 9999px;
        color: var(--ui-ink-strong);
        font-size: 1.5rem;
      }
      .badge {
        margin-top: 0.5rem;
      }
      .danger {
        color: var(--color-error);
      }
      .what {
        margin: 0;
        padding: 0;
        list-style: none;
        display: flex;
        flex-direction: column;
        gap: 0.875rem;
      }
      .what li {
        display: flex;
        gap: 0.75rem;
        align-items: flex-start;
        line-height: 1.4;
      }
      .what ui-icon {
        flex: none;
        margin-top: 0.125rem;
        color: var(--ui-ink-muted);
      }
    `,
  ],
})
export class DeleteAccount {
  readonly #deletion = inject(AccountDeletion);
  readonly #router = inject(Router);
  readonly #session = inject(Session);

  protected readonly email = computed(() => this.#session.user()?.email ?? '');
  protected readonly sending = signal(false);
  protected readonly failed = signal(false);

  protected async confirm(): Promise<void> {
    this.sending.set(true);
    this.failed.set(false);
    try {
      const request = await this.#deletion.request();
      await this.#router.navigate(['/account/deletion-requested'], { queryParams: { due: request.dueAt }, replaceUrl: true });
    } catch {
      this.failed.set(true);
    } finally {
      this.sending.set(false);
    }
  }
}
