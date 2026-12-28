import { writeAccessTokenToStorage } from '#/client-auth';
import { BrandLogo, Button, Icon, Loader, Toast, UiField, UiInput } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterRenderEffect, Component, inject, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ValidationErrors } from '@angular/forms';
import { email, form, FormField, minLength, required, validate } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import Auth from './auth';
import { apiErrorMessage } from '../core/api-error-message';
import { DeviceLanguage } from '../core/device-language';
import { INVITATION_LINK_FAILED, INVITATION_LINK_LIMITED } from './invitation-link-messages';

@Component({
  selector: 'app-register',
  imports: [UiField, UiInput, Button, BrandLogo, FormField, Loader, RouterLink, Icon],
  template: `
    @defer {
      <div class="min-h-screen flex flex-col bg-surface-0">
        <!-- Fixed Header -->
        <header class="p-4 md:p-6 flex items-center justify-between">
          <ui-brand-logo class="h-8 md:h-10" />
        </header>

        <!-- Scrollable Content -->
        <main class="flex-1 flex flex-col items-center justify-center p-6 overflow-y-auto">
          @switch (step()) {
            @case ('pending-invitation') {
              <!-- Pending invitation - the set-password link was emailed -->
              <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
                <div class="flex justify-center">
                  <div class="w-20 h-20 rounded-full bg-action-subtle flex items-center justify-center">
                    <ui-icon name="mail" class="text-5xl text-primary" />
                  </div>
                </div>
                <div class="space-y-2">
                  <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Invitación pendiente</h1>
                  <p class="text-ink-muted">
                    Este correo tiene una invitación pendiente. Te enviamos un enlace a
                    <strong>{{ sentEmail() }}</strong> para configurar tu cuenta.
                  </p>
                </div>
                <div class="space-y-3">
                  <button
                    uiButton
                    [loading]="loading()"
                    type="button"
                    class="w-full"
                    (click)="resendInvitationLink()"
                    [disabled]="loading() || cooldown() > 0"
                  >
                    @if (loading()) {
                      Enviando...
                    } @else if (cooldown() > 0) {
                      Reenviar en {{ cooldown() }}s
                    } @else {
                      <ui-icon name="refresh-cw" />
                      Reenviar enlace
                    }
                  </button>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="step.set('email')">
                    <ui-icon name="arrow-left" class="text-lg" />
                    Usar otro correo
                  </button>
                </div>
              </div>
            }
            @case ('email') {
              <!-- Step 1: Enter email -->
              <form (submit)="sendVerificationLink($event)" class="w-full max-w-md">
                <div class="text-center space-y-8 animate-fade-in">
                  <div class="flex justify-center">
                    <div class="w-20 h-20 rounded-full bg-action-subtle flex items-center justify-center">
                      <ui-icon name="mail" class="text-5xl text-primary" />
                    </div>
                  </div>

                  <div class="space-y-2">
                    <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Crea tu Cuenta</h1>
                    <p class="text-ink-muted">Ingresa tu correo electrónico para comenzar el registro.</p>
                  </div>

                  <div class="space-y-4 text-left">
                    <ui-field label="Correo Electrónico" [field]="emailForm.email">
                      <input uiInput type="email" id="email" placeholder="tu@email.com" [formField]="emailForm.email" />
                    </ui-field>
                  </div>

                  <div class="pt-4">
                    <button
                      uiButton
                      [loading]="loading()"
                      variant="primary"
                      type="submit"
                      class="w-full"
                      [disabled]="loading()"
                    >
                      @if (loading()) {
                        Enviando...
                      } @else {
                        Enviar enlace de verificación
                        <ui-icon name="arrow-right" class="text-xl" />
                      }
                    </button>
                  </div>
                </div>
              </form>
            }
            @case ('check-inbox') {
              <!-- Step 2: Check inbox -->
              <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
                <div class="flex justify-center">
                  <div class="w-20 h-20 rounded-full bg-action-subtle flex items-center justify-center">
                    <ui-icon name="mail-check" class="text-5xl text-primary" />
                  </div>
                </div>

                <div class="space-y-2">
                  <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Revisa tu Correo</h1>
                  <p class="text-ink-muted">
                    Te hemos enviado un enlace de verificación a <strong>{{ sentEmail() }}</strong
                    >. Haz clic en el enlace para continuar con el registro.
                  </p>
                </div>

                <div class="bg-surface-0 rounded-xl p-6 space-y-4">
                  <div class="flex items-start gap-3 text-left">
                    <ui-icon name="inbox" class="text-primary mt-0.5" />
                    <div>
                      <p class="font-medium text-ink-strong">Revisa tu bandeja de entrada</p>
                      <p class="text-sm text-ink-muted">El correo puede tardar unos minutos en llegar</p>
                    </div>
                  </div>
                  <div class="flex items-start gap-3 text-left">
                    <ui-icon name="folder" class="text-primary mt-0.5" />
                    <div>
                      <p class="font-medium text-ink-strong">Revisa la carpeta de spam</p>
                      <p class="text-sm text-ink-muted">A veces los correos pueden llegar ahí</p>
                    </div>
                  </div>
                </div>

                <div class="space-y-3">
                  <button
                    uiButton
                    [loading]="loading()"
                    class="w-full"
                    (click)="resendLink()"
                    [disabled]="loading() || cooldown() > 0"
                  >
                    @if (loading()) {
                      Enviando...
                    } @else if (cooldown() > 0) {
                      Reenviar en {{ cooldown() }}s
                    } @else {
                      <ui-icon name="refresh-cw" />
                      Reenviar enlace
                    }
                  </button>
                  <button uiButton variant="ghost" size="sm" (click)="step.set('email')">
                    <ui-icon name="arrow-left" class="text-lg" />
                    Cambiar correo electrónico
                  </button>
                </div>
              </div>
            }
            @case ('validating') {
              <!-- Validating token -->
              <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
                <div class="flex justify-center">
                  <lib-loader />
                </div>
                <div class="space-y-2">
                  <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Verificando...</h1>
                  <p class="text-ink-muted">Validando tu enlace de verificación.</p>
                </div>
              </div>
            }
            @case ('register') {
              <!-- Step 3: Registration form -->
              <form (submit)="onSubmit($event)" class="w-full max-w-md">
                <div class="text-center space-y-8 animate-fade-in">
                  <div class="flex justify-center">
                    <div class="w-20 h-20 rounded-full bg-success/10 flex items-center justify-center">
                      <ui-icon name="circle-check" class="text-5xl text-success" />
                    </div>
                  </div>

                  <div class="space-y-2">
                    <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Completa tu Registro</h1>
                    <p class="text-ink-muted">
                      Tu correo <strong>{{ verifiedEmail() }}</strong> ha sido verificado. Completa los datos para crear
                      tu cuenta.
                    </p>
                  </div>

                  <div class="space-y-4 text-left">
                    <div class="grid grid-cols-2 gap-4">
                      <ui-field label="Nombre" [field]="registerForm.firstName">
                        <input
                          uiInput
                          type="text"
                          id="firstName"
                          placeholder="Juan"
                          [formField]="registerForm.firstName"
                        />
                      </ui-field>

                      <ui-field label="Apellido" [field]="registerForm.lastName">
                        <input
                          uiInput
                          type="text"
                          id="lastName"
                          placeholder="Pérez"
                          [formField]="registerForm.lastName"
                        />
                      </ui-field>
                    </div>

                    <ui-field label="Contraseña" [field]="registerForm.password">
                      <input
                        uiInput
                        type="password"
                        id="password"
                        placeholder="••••••••"
                        [formField]="registerForm.password"
                      />
                    </ui-field>

                    <ui-field label="Confirmar Contraseña" [field]="registerForm.confirmPassword">
                      <input
                        uiInput
                        type="password"
                        id="confirmPassword"
                        placeholder="••••••••"
                        [formField]="registerForm.confirmPassword"
                      />
                    </ui-field>
                  </div>

                  <div class="pt-4">
                    <button
                      uiButton
                      [loading]="loading()"
                      variant="primary"
                      type="submit"
                      class="w-full"
                      [disabled]="loading()"
                    >
                      @if (loading()) {
                        Creando cuenta...
                      } @else {
                        Crear Cuenta
                        <ui-icon name="arrow-right" class="text-xl" />
                      }
                    </button>
                  </div>
                </div>
              </form>
            }
            @case ('error') {
              <!-- Error state -->
              <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
                <div class="flex justify-center">
                  <div class="w-20 h-20 rounded-full bg-error/10 flex items-center justify-center">
                    <ui-icon name="circle-alert" class="text-5xl text-error" />
                  </div>
                </div>
                <div class="space-y-2">
                  <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Enlace Inválido</h1>
                  <p class="text-ink-muted">
                    {{ errorMessage() || 'El enlace de verificación es inválido o ha expirado.' }}
                  </p>
                </div>
                <button uiButton variant="primary" (click)="step.set('email')">
                  <ui-icon name="arrow-left" />
                  Intentar de nuevo
                </button>
              </div>
            }
          }

          <!-- Login Link (centered below form) -->
          @if (step() === 'email' || step() === 'register' || step() === 'pending-invitation') {
            <div class="mt-8 text-center">
              <p class="text-sm text-ink-muted">
                ¿Ya tienes cuenta?
                <a routerLink="/login" class="link link-primary font-medium">Inicia sesión</a>
              </p>
            </div>
          }
        </main>

        <!-- Fixed Footer -->
        <footer class="p-4 md:p-6 flex justify-center border-t border-line bg-surface-1/80 backdrop-blur-sm">
          <p class="text-sm text-ink-muted">2025 © Skooltrak. Todos los derechos reservados.</p>
        </footer>
      </div>
    } @placeholder {
      <div class="min-h-screen flex items-center justify-center bg-surface-0">
        <lib-loader />
      </div>
    }
  `,
  styles: `
    .animate-fade-in {
      animation: fadeIn 0.3s ease-out;
    }

    @keyframes fadeIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `,
})
export default class Register {
  private fb = inject(NonNullableFormBuilder);
  private http = inject(HttpClient);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toasts = inject(Toast);
  private auth = inject(Auth);
  private device = inject(DeviceLanguage);

  public step = signal<'email' | 'check-inbox' | 'validating' | 'register' | 'error' | 'pending-invitation'>('email');
  public loading = signal(false);
  public sentEmail = signal('');
  public verifiedEmail = signal('');
  public verifiedToken = signal('');
  public errorMessage = signal('');
  public cooldown = signal(0);
  private cooldownInterval: ReturnType<typeof setInterval> | null = null;

  private emailModel = signal({ email: '' });
  private registerModel = signal({ firstName: '', lastName: '', password: '', confirmPassword: '' });

  public emailForm = form(this.emailModel, (schemaPath) => {
    required(schemaPath.email, { message: 'El correo electrónico es requerido' });
    email(schemaPath.email, { message: 'Ingresa un correo electrónico válido' });
  });

  public registerForm = form(this.registerModel, (schemaPath) => {
    required(schemaPath.firstName, { message: 'Nombre requerido' });
    required(schemaPath.lastName, { message: 'Apellido requerido' });
    required(schemaPath.password, { message: 'Contrasena requerido' });
    required(schemaPath.firstName, { message: 'Confirmar contrasena requerido' });
    minLength(schemaPath.password, 8, { message: 'Minimo 8 caracteres' });
    validate(schemaPath.confirmPassword, ({ value, valueOf, stateOf }) => {
      if (!stateOf(schemaPath.password).touched()) {
        return null;
      }
      if (value() !== valueOf(schemaPath.password)) {
        return {
          kind: 'passwordMismatch',
          message: 'Contrasenas no coiciden',
        };
      }
      return null;
    });
  });

  private passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
    const password = control.get('password');
    const confirmPassword = control.get('confirmPassword');
    if (password?.value !== confirmPassword?.value) {
      return { passwordMismatch: true };
    }
    return null;
  }

  constructor() {
    afterRenderEffect(() => {
      // Check if there's a token in the URL (user clicked email link)
      const token = this.route.snapshot.queryParamMap.get('token');
      const email = this.route.snapshot.queryParamMap.get('email');

      if (token && email) {
        this.validateToken(token, email);
      }
    });
  }

  private validateToken(token: string, email: string) {
    this.step.set('validating');

    this.http.post<boolean>('/api/v1/auth/validate-email-token', { token, email }).subscribe({
      next: (valid) => {
        if (valid) {
          this.verifiedEmail.set(email);
          this.verifiedToken.set(token);
          this.step.set('register');
        } else {
          this.step.set('error');
        }
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err, 'El enlace de verificación es inválido o ha expirado.'));
        this.step.set('error');
      },
    });
  }

  public sendVerificationLink(event: Event) {
    event.preventDefault();
    if (this.emailForm().invalid()) {
      return;
    }

    this.loading.set(true);
    const email = this.emailModel().email;

    // First check for pending invitation (student/teacher created but not yet verified)
    this.http.post<{ hasPendingInvitation: boolean }>('/api/v1/auth/check-pending-invitation', { email }).subscribe({
      next: (pending) => {
        if (pending?.hasPendingInvitation) {
          this.sendInvitationLink(email, () => this.step.set('pending-invitation'));
        } else {
          this.sendVerificationLinkMutation(email);
        }
      },
      error: () => {
        this.loading.set(false);
        this.sendVerificationLinkMutation(email);
      },
    });
  }

  private sendVerificationLinkMutation(email: string) {
    this.loading.set(true);
    this.http.post('/api/v1/auth/send-verification-link', { email }).subscribe({
      next: () => {
        this.loading.set(false);
        this.sentEmail.set(email);
        this.step.set('check-inbox');
        this.startCooldown();
      },
      error: (err: HttpErrorResponse) => {
        console.error({ err });
        this.loading.set(false);
        this.toasts.showError(apiErrorMessage(err, 'Error al enviar el enlace de verificación. Intenta de nuevo.'));
      },
    });
  }

  public resendInvitationLink() {
    if (this.cooldown() > 0) return;

    this.sendInvitationLink(this.sentEmail(), () => this.toasts.showSuccess('Enlace reenviado'));
  }

  /** Asks the API to email the set-password link; `onSent` runs only once it says it did. */
  private sendInvitationLink(email: string, onSent: () => void) {
    this.loading.set(true);
    this.http.post<{ sent: boolean }>('/api/v1/auth/create-invitation-access-link', { email }).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (!res?.sent) {
          this.toasts.showError(INVITATION_LINK_LIMITED);
          return;
        }
        this.sentEmail.set(email);
        this.startCooldown();
        onSent();
      },
      error: () => {
        this.loading.set(false);
        this.toasts.showError(INVITATION_LINK_FAILED);
      },
    });
  }

  public resendLink() {
    if (this.cooldown() > 0) return;

    this.loading.set(true);
    const email = this.sentEmail();

    this.http.post('/api/v1/auth/send-verification-link', { email }).subscribe({
      next: () => {
        this.loading.set(false);
        this.toasts.showSuccess('Enlace reenviado');
        this.startCooldown();
      },
      error: (err) => {
        this.loading.set(false);
        this.toasts.showError(apiErrorMessage(err, 'Error al reenviar'));
      },
    });
  }

  private startCooldown() {
    this.cooldown.set(60);
    if (this.cooldownInterval) {
      clearInterval(this.cooldownInterval);
    }
    this.cooldownInterval = setInterval(() => {
      const current = this.cooldown();
      if (current <= 1) {
        this.cooldown.set(0);
        if (this.cooldownInterval) {
          clearInterval(this.cooldownInterval);
          this.cooldownInterval = null;
        }
      } else {
        this.cooldown.set(current - 1);
      }
    }, 1000);
  }

  public onSubmit(event: Event) {
    event.preventDefault();
    if (this.registerForm().invalid()) {
      this.toasts.showError('Por favor, completa todos los campos requeridos');
      return;
    }

    this.loading.set(true);

    const { firstName, lastName, password } = this.registerModel();
    const language = this.device.choice();

    this.http
      .post<{ accessToken: string }>('/api/v1/auth/sign-up', {
        token: this.verifiedToken(),
        email: this.verifiedEmail(),
        firstName,
        lastName,
        password,
        ...(language && { language }),
      })
      .subscribe({
        next: async (res) => {
          const accessToken = res?.accessToken;
          if (accessToken) {
            // Update the Auth signal AND persist to localStorage synchronously
            // before reloading the user. The token->localStorage write normally
            // happens in an async effect, but reloadUser() issues the /me
            // request synchronously and the bearer interceptor reads the token
            // straight from localStorage. For a brand-new user (empty storage),
            // skipping the synchronous write would send /me unauthenticated,
            // trigger a 401 that clears credentials, and bounce back to /login.
            this.auth.token.set(accessToken);
            writeAccessTokenToStorage(accessToken);
            await this.auth.reloadUser();
          }
          this.toasts.showSuccess('Cuenta creada exitosamente');
          this.router.navigate(['/onboarding']);
        },
        error: (err) => {
          console.error(err);
          this.loading.set(false);
          this.toasts.showError(apiErrorMessage(err, 'Error al crear la cuenta. Intenta de nuevo.'));
        },
      });
  }
}
