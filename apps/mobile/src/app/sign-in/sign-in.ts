import { Alert } from '#/ui/alert';
import { BrandLogo } from '#/ui/brand-logo';
import { Button } from '#/ui/button';
import { UiField, UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { email, form, FormField, required } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { openExternal, webAppLink } from '../core/external-link';
import { landingPath } from '../core/guards';
import { Session, SignInFailed, SIGN_IN_ERROR_MESSAGES } from '../core/session';

/**
 * Sign-in (FR-MOB-001.2): the same email and password as on the web. "¿Olvidaste tu contraseña?"
 * opens the web page in the phone's browser (FR-MOB-001.5).
 */
@Component({
  selector: 'mob-sign-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, BrandLogo, Button, FormField, Icon, UiField, UiInput],
  template: `
    <main class="screen">
      <ui-brand-logo class="brand" />

      <h1 class="title">Inicia sesión</h1>
      <p class="sub">Usa el mismo correo y contraseña que en la web.</p>

      @if (session.expired() && !error()) {
        <div uiAlert tone="info" class="note" data-testid="session-expired">
          <ui-icon name="clock" />
          <span>Tu sesión expiró. Inicia sesión de nuevo.</span>
        </div>
      }
      @if (error(); as message) {
        <div uiAlert tone="danger" class="note" data-testid="sign-in-error">
          <ui-icon name="circle-alert" />
          <span>{{ message }}</span>
        </div>
      }

      <form class="form" novalidate (submit)="submit($event)">
        <ui-field label="Correo electrónico" [field]="form.email">
          <input
            uiInput
            size="lg"
            type="email"
            inputmode="email"
            autocomplete="username"
            autocapitalize="off"
            placeholder="tu@correo.com"
            [formField]="form.email"
          />
        </ui-field>

        <ui-field label="Contraseña" [field]="form.password">
          <input
            uiInput
            size="lg"
            type="password"
            autocomplete="current-password"
            placeholder="••••••••"
            [formField]="form.password"
          />
        </ui-field>

        <button uiButton variant="primary" size="lg" type="submit" class="w-full" [loading]="loading()">
          {{ loading() ? 'Verificando…' : 'Iniciar sesión' }}
        </button>
      </form>

      <button uiButton variant="ghost" type="button" class="forgot" (click)="forgotPassword()">
        ¿Olvidaste tu contraseña?
      </button>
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
      max-width: 28rem;
      margin: 0 auto;
      padding: calc(env(safe-area-inset-top) + 3rem) 1.5rem calc(env(safe-area-inset-bottom) + 2rem);
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .brand {
      height: 2.25rem;
      align-self: flex-start;
    }
    .title {
      margin: 1.5rem 0 0;
      font-family: var(--font-display);
      font-size: 1.75rem;
      line-height: 1.15;
    }
    .sub {
      margin: 0;
      color: var(--ui-ink-muted);
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      margin-top: 0.5rem;
    }
    .forgot {
      align-self: center;
    }
  `,
})
export class SignIn {
  protected readonly session = inject(Session);
  readonly #router = inject(Router);

  protected readonly model = signal({ email: '', password: '' });
  protected readonly form = form(this.model, (path) => {
    required(path.email, { message: 'Escribe tu correo.' });
    email(path.email, { message: 'Escribe un correo válido.' });
    required(path.password, { message: 'Escribe tu contraseña.' });
  });
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.loading()) {
      return;
    }
    if (this.form().invalid()) {
      this.form.email().markAsTouched();
      this.form.password().markAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const { email: address, password } = this.model();
      await this.session.signIn(address, password);
      await this.#router.navigateByUrl(landingPath(this.session), { replaceUrl: true });
    } catch (err) {
      this.error.set(err instanceof SignInFailed ? err.message : SIGN_IN_ERROR_MESSAGES.unknown);
    } finally {
      this.loading.set(false);
    }
  }

  protected forgotPassword(): void {
    void openExternal(webAppLink('/forgot-password'));
  }
}
