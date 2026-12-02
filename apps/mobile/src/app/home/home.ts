import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { displayNameOf } from '../core/mobile-access';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { SchoolCrest } from '../schools/school-crest';

/**
 * The guardian's landing screen. MOB-001-S01 only proves the session works; the school picker
 * (MOB-001-S02) and the family experience (MOB-003) fill it in.
 */
@Component({
  selector: 'mob-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink, SchoolCrest],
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
      <a uiButton variant="ghost" iconOnly routerLink="/account" aria-label="Mi cuenta" data-testid="account-link">
        <ui-icon name="user" />
      </a>
    </header>
    <main class="screen" data-testid="family-home">
      <h1 class="title">Hola, {{ firstName() }}</h1>
      <p class="body">Muy pronto verás aquí a tus acudidos, sus tareas, notas y mensajes de la escuela.</p>
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: calc(env(safe-area-inset-top) + 0.75rem) 1rem 0.75rem;
      border-bottom: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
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
    .screen {
      padding: 1.5rem 1.5rem calc(env(safe-area-inset-bottom) + 2rem);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .body {
      color: var(--ui-ink-muted);
    }
  `,
})
export class Home {
  readonly #session = inject(Session);
  protected readonly schools = inject(MySchools);

  protected readonly firstName = computed(() => {
    const user = this.#session.user();
    return user ? (user.firstName ?? displayNameOf(user)) : '';
  });
}
