import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { deletionDate } from '../core/account-deletion';
import { DELETION_PAGE_STYLES } from './deletion-page';

/**
 * MOB-001-S04 (FR-MOB-001.11): after requesting deletion the guardian is signed out, and sees the
 * request was received, when the account will be deleted and how to keep it (BR-MOB-001.9).
 */
@Component({
  selector: 'mob-deletion-requested',
  imports: [BrandLogo, Button, Icon, RouterLink],
  template: `
    <main class="screen" data-testid="deletion-requested">
      <ui-brand-logo class="brand" />
      <div class="badge" aria-hidden="true"><ui-icon name="mail-check" /></div>
      <h1 class="title">Recibimos tu solicitud</h1>
      @if (date(); as date) {
        <p class="body" data-testid="deletion-date">Tu cuenta se eliminará el <strong>{{ date }}</strong>.</p>
      }
      <p class="body">Cerramos tu sesión en todos tus dispositivos y te enviamos un correo con los detalles.</p>
      <p class="body">¿Cambiaste de opinión? Inicia sesión antes de esa fecha y elige «Conservar mi cuenta».</p>
      <div class="actions">
        <a uiButton variant="primary" size="lg" class="w-full" routerLink="/sign-in" [replaceUrl]="true">Ir a iniciar sesión</a>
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
        color: var(--ui-action);
      }
    `,
  ],
})
export class DeletionRequested {
  /** The date the account will be deleted (`?due=`). */
  readonly due = input<string>();
  protected readonly date = computed(() => {
    const due = this.due();
    return due && !Number.isNaN(Date.parse(due)) ? deletionDate(due) : null;
  });
}
