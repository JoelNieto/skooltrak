import { Alert } from '#/ui/alert';
import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { openExternal, webAppLink } from '../core/external-link';
import { MySchools, SchoolChoice } from '../core/my-schools';
import { Session } from '../core/session';
import { SchoolCrest } from './school-crest';

/**
 * FR-MOB-001.6: a guardian with children at more than one school chooses the active one. Each row
 * shows the school (logo and name) and the children who study there (BR-MOB-003.6).
 */
@Component({
  selector: 'mob-school-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, BrandLogo, Button, Icon, SchoolCrest, Skeleton],
  template: `
    <main class="screen" data-testid="school-picker">
      <ui-brand-logo class="brand" />
      <h1 class="title">Elige un colegio</h1>
      <p class="sub">Puedes cambiarlo cuando quieras desde Mi cuenta.</p>

      @switch (schools.status()) {
        @case ('error') {
          <div uiAlert tone="danger" data-testid="schools-error">
            <ui-icon name="circle-alert" />
            <span>No pudimos cargar tus colegios.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="reload()">Reintentar</button>
          </div>
        }
        @case ('ready') {
          @if (schools.schools().length) {
            <ul class="list" role="list">
              @for (school of schools.schools(); track school.id) {
                <li>
                  <button
                    type="button"
                    class="row"
                    [class.row-active]="schools.active()?.id === school.id"
                    [attr.aria-current]="schools.active()?.id === school.id ? 'true' : null"
                    [disabled]="choosing() !== null"
                    (click)="choose(school)"
                  >
                    <mob-school-crest [name]="school.name" [logoUrl]="school.logoUrl" [primaryColor]="school.primaryColor" />
                    <span class="row-text">
                      <span class="row-title">{{ school.name }}</span>
                      <span class="row-sub">{{ childrenOf(school) }}</span>
                    </span>
                    @if (choosing() === school.id) {
                      <span class="loading loading-spinner loading-sm" aria-hidden="true"></span>
                    } @else {
                      <ui-icon name="chevron-right" />
                    }
                  </button>
                </li>
              }
            </ul>
            @if (error()) {
              <div uiAlert tone="danger" data-testid="choose-error">
                <ui-icon name="circle-alert" />
                <span>{{ error() }}</span>
              </div>
            }
          } @else {
            <div class="empty" data-testid="no-children">
              <p>Todavía no tienes acudidos vinculados. Vincula a tu acudido desde la web y vuelve a la app.</p>
              <button uiButton variant="primary" type="button" (click)="openWeb()">
                <ui-icon name="external-link" />
                Abrir Skooltrak en la web
              </button>
              <button uiButton variant="ghost" type="button" (click)="signOut()">
                <ui-icon name="log-out" />
                Cerrar sesión
              </button>
            </div>
          }
        }
        @default {
          <div class="skeleton-list" aria-busy="true" aria-label="Cargando colegios">
            <div uiSkeleton class="block h-16 w-full"></div>
            <div uiSkeleton class="block h-16 w-full"></div>
          </div>
        }
      }
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--ui-surface-0);
      color: var(--ui-ink-strong);
    }
    .screen {
      box-sizing: border-box;
      max-width: 32rem;
      margin: 0 auto;
      padding: calc(env(safe-area-inset-top) + 2.5rem) 1.25rem calc(env(safe-area-inset-bottom) + 2rem);
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .brand {
      height: 2rem;
      align-self: flex-start;
    }
    .title {
      margin: 1rem 0 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .sub {
      margin: 0;
      color: var(--ui-ink-muted);
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
    .row {
      width: 100%;
      min-height: 4rem;
      display: flex;
      align-items: center;
      gap: 0.875rem;
      padding: 0.75rem 1rem;
      border-radius: var(--radius-box);
      border: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: inherit;
      text-align: left;
      font: inherit;
    }
    .row-active {
      border-color: var(--ui-action);
    }
    .row:disabled {
      opacity: 0.7;
    }
    .row-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .row-title {
      font-weight: 600;
    }
    .row-sub {
      color: var(--ui-ink-muted);
      font-size: 0.875rem;
    }
    .empty {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .skeleton-list {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class SchoolPicker implements OnInit {
  protected readonly schools = inject(MySchools);
  readonly #session = inject(Session);
  readonly #router = inject(Router);

  protected readonly choosing = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    void this.schools.load();
  }

  protected childrenOf(school: SchoolChoice): string {
    return school.children.map((c) => (c.classGroup ? `${c.name} · ${c.classGroup}` : c.name)).join(', ');
  }

  protected async choose(school: SchoolChoice): Promise<void> {
    this.choosing.set(school.id);
    this.error.set(null);
    try {
      await this.schools.choose(school);
      await this.#router.navigateByUrl('/home', { replaceUrl: true });
    } catch {
      this.error.set('No pudimos abrir ese colegio. Intenta de nuevo.');
    } finally {
      this.choosing.set(null);
    }
  }

  protected reload(): void {
    void this.schools.reload();
  }

  protected openWeb(): void {
    void openExternal(webAppLink('/'));
  }

  protected signOut(): void {
    void this.#session.signOut();
  }
}
