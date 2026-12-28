import { Alert, BrandLogo, Button, Icon, Loader, Toast, UiField, UiInput } from '#/ui';
import { Component, inject, signal } from '@angular/core';
import { email, form, FormField, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import Auth from './auth';

@Component({
  selector: 'app-forgot-password',
  imports: [Alert, UiInput, Button, BrandLogo, FormField, RouterLink, Loader, UiField, Icon],
  template: `
    <div class="bg-surface-0 min-h-screen flex items-center justify-center p-4">
      @defer {
        <div class="max-w-md w-full flex flex-col gap-8 items-center">
          <div><ui-brand-logo alt="" class="h-12" /></div>

          <div class="w-full rounded-2xl shadow-xl overflow-hidden flex flex-col">
            <!-- Header Section -->
            <div class="bg-primary p-6 text-primary-content text-center">
              <h1 class="text-2xl font-bold">Recuperar contraseña</h1>
              <p class="text-primary-content mt-2">
                @if (step() === 'sent') {
                  Revisa tu correo
                } @else {
                  Ingresa tu correo y te enviaremos un enlace
                }
              </p>
            </div>

            <!-- Form Section -->
            <div class="p-8 bg-surface-1">
              @if (step() === 'sent') {
                <div uiAlert tone="success" class="mb-4">
                  <ui-icon name="circle-check" />
                  <span>
                    Si hay una cuenta con <strong>{{ sentEmail() }}</strong
                    >, te enviamos un enlace para restablecer tu contraseña. Revisa tu correo electrónico.
                  </span>
                </div>
                <div class="flex flex-col gap-3 text-center">
                  <a uiButton variant="primary" routerLink="/login"> Volver al inicio de sesión </a>
                  <button uiButton variant="ghost" type="button" (click)="useAnotherEmail()">Usar otro correo</button>
                </div>
              } @else {
                <form (submit)="onSubmit($event)" class="space-y-6">
                  <ui-field label="Correo Electrónico">
                    <div class="relative">
                      <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <ui-icon name="mail" />
                      </div>
                      <input
                        uiInput
                        id="email"
                        [formField]="form.email"
                        type="email"
                        autocomplete="email"
                        placeholder="tu@email.com"
                      />
                    </div>

                    @if (form.email().touched() && form.email().invalid()) {
                      @for (error of form.email().errors(); track error) {
                        <p class="text-error text-xs mt-1">{{ error.message }}</p>
                      }
                    }
                  </ui-field>

                  <button
                    uiButton
                    [loading]="loading()"
                    variant="primary"
                    type="submit"
                    [disabled]="loading() || form().invalid()"
                    class="w-full"
                  >
                    @if (loading()) {
                      Enviando...
                    } @else {
                      Enviar enlace
                    }
                  </button>
                </form>

                <div class="divider">o</div>

                <p class="text-center text-sm">
                  ¿Ya recuerdas tu contraseña?
                  <a routerLink="/login" class="link link-primary">Inicia sesión</a>
                </p>
              }
            </div>
          </div>

          <p class="text-ink-muted text-center">2025 © Skooltrak. Todos los derechos reservados.</p>
        </div>
      } @placeholder {
        <lib-loader />
      }
    </div>
  `,
})
export default class ForgotPasswordComponent {
  private auth = inject(Auth);
  private toasts = inject(Toast);
  formModel = signal({ email: '' });

  form = form(this.formModel, (schemaPath) => {
    required(schemaPath.email, { message: 'El correo electrónico es requerido' });
    email(schemaPath.email, { message: 'Ingresa un correo electrónico válido' });
  });

  step = signal<'email' | 'sent'>('email');
  loading = signal(false);
  sentEmail = signal('');

  async onSubmit(event: Event) {
    event.preventDefault();
    if (this.form().invalid()) return;

    const { email } = this.formModel();
    this.loading.set(true);
    const sent = await this.auth.requestPasswordReset(email);
    this.loading.set(false);

    if (!sent) {
      this.toasts.showError('No pudimos enviar el enlace. Espera unos minutos e intenta de nuevo.');
      return;
    }
    this.sentEmail.set(email);
    this.step.set('sent');
  }

  useAnotherEmail() {
    this.formModel.set({ email: '' });
    this.form().reset();
    this.step.set('email');
  }
}
