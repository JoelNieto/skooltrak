import { Alert, BrandLogo, Button, Icon, Loader, Toast, UiField, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { form, FormField, minLength, required, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import Auth from './auth';
import { INVITATION_LINK_FAILED, INVITATION_LINK_LIMITED } from './invitation-link-messages';
import { LanguageSwitch } from './language-switch';

@Component({
  selector: 'app-reset-password',
  imports: [Alert, UiField, UiInput, Button, BrandLogo, FormField, RouterLink, Loader, Icon, LanguageSwitch],
  template: `
    <div class="bg-surface-0 min-h-screen flex flex-col">
      <app-language-switch class="self-end m-4 mb-0" />
      <div class="flex-1 flex items-center justify-center p-4">
        @defer {
          <div class="max-w-md w-full flex flex-col gap-8 items-center">
            <div><ui-brand-logo alt="" class="h-12" /></div>

            <div class="w-full rounded-2xl shadow-xl overflow-hidden flex flex-col">
              <!-- Header Section -->
              <div class="bg-primary p-6 text-primary-content text-center">
                <h1 class="text-2xl font-bold">{{ t('resetPassword.heading') }}</h1>
                <p class="text-primary-content mt-2">{{ t('resetPassword.intro') }}</p>
              </div>

              <!-- Form Section -->
              <div class="p-8 bg-surface-1">
                @if (resendSuccess()) {
                  <div uiAlert tone="success" class="mb-4">
                    <ui-icon name="circle-check" />
                    <span>{{ t('resetPassword.requested') }}</span>
                  </div>
                  <a uiButton variant="primary" routerLink="/login" class="w-full">{{ t('auth.backToSignIn') }}</a>
                } @else if (error()) {
                  <div uiAlert tone="danger" class="mb-4">
                    <ui-icon name="circle-alert" />
                    <span>{{ t('resetPassword.invalid') }}</span>
                  </div>
                  <div class="flex flex-col gap-3 text-center">
                    @if (emailFromUrl()) {
                      <button
                        uiButton
                        [loading]="resending()"
                        variant="primary"
                        type="button"
                        [disabled]="resending()"
                        (click)="resendInvitation()"
                      >
                        @if (resending()) {
                          {{ t('auth.sending') }}
                        } @else {
                          <ui-icon name="mail" />
                          {{ t('resetPassword.resendInvitation') }}
                        }
                      </button>
                    } @else {
                      <a uiButton variant="primary" routerLink="/forgot-password">{{
                        t('resetPassword.requestNew')
                      }}</a>
                    }
                  </div>
                } @else {
                  <form (submit)="onSubmit($event)" class="space-y-6">
                    <ui-field [label]="t('resetPassword.heading')" [field]="form.password">
                      <input
                        uiInput
                        id="password"
                        [formField]="form.password"
                        type="password"
                        autocomplete="new-password"
                        [placeholder]="t('auth.passwordMinLength')"
                      />
                    </ui-field>

                    <ui-field [label]="t('auth.confirmPassword')" [field]="form.confirmPassword">
                      <input
                        uiInput
                        id="confirmPassword"
                        [formField]="form.confirmPassword"
                        type="password"
                        autocomplete="new-password"
                        [placeholder]="t('resetPassword.repeatPlaceholder')"
                      />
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
                        {{ t('resetPassword.saving') }}
                      } @else {
                        {{ t('resetPassword.save') }}
                      }
                    </button>
                  </form>

                  <div class="divider">{{ t('login.or') }}</div>

                  <p class="text-center text-sm">
                    <a routerLink="/login" class="link link-primary">{{ t('auth.backToSignIn') }}</a>
                  </p>
                }
              </div>
            </div>

            <p class="text-ink-muted text-center">2026 © Skooltrak. {{ t('auth.allRightsReserved') }}</p>
          </div>
        } @placeholder {
          <lib-loader />
        }
      </div>
    </div>
  `,
})
export default class ResetPasswordComponent {
  private auth = inject(Auth);
  private router = inject(Router);
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  protected readonly t = inject(I18n).t;

  token = signal<string | null>(null);
  emailFromUrl = signal<string | null>(null);
  error = signal(false);
  loading = signal(false);
  resending = signal(false);
  resendSuccess = signal(false);

  private formModel = signal({ password: '', confirmPassword: '' });

  form = form(this.formModel, (schemaPath) => {
    required(schemaPath.password, { message: () => this.t('auth.passwordRequired') });
    required(schemaPath.confirmPassword, { message: () => this.t('auth.confirmPasswordRequired') });
    minLength(schemaPath.password, 8, { message: () => this.t('auth.passwordMinLength') });
    validate(schemaPath.confirmPassword, ({ value, valueOf, stateOf }) => {
      if (!stateOf(schemaPath.password).touched()) {
        return null;
      }
      if (value() !== valueOf(schemaPath.password)) {
        return {
          kind: 'passwordMismatch',
          message: this.t('auth.passwordMismatch'),
        };
      }
      return null;
    });
  });

  constructor() {
    // Get token and email from URL query params
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');
      const email = params.get('email');
      const errorParam = params.get('error');

      this.emailFromUrl.set(email);
      if (errorParam || !token) {
        this.error.set(true);
      } else {
        this.token.set(token);
      }
    }
  }

  async onSubmit(event: Event) {
    event.preventDefault();
    const token = this.token();
    const { password } = this.formModel();

    if (this.form().invalid() || !token || !password) {
      return;
    }

    this.loading.set(true);
    const accessToken = await this.auth.resetPassword(token, password);
    this.loading.set(false);

    if (accessToken) {
      // User is already logged in after password reset, navigate to home
      this.router.navigate(['/home']);
    } else {
      this.error.set(true);
    }
  }

  resendInvitation() {
    const email = this.emailFromUrl();
    if (!email) return;

    this.resending.set(true);
    this.http.post<{ sent: boolean }>('/api/v1/auth/create-invitation-access-link', { email }).subscribe({
      next: (res) => {
        this.resending.set(false);
        if (!res?.sent) {
          this.toasts.showError(this.t(INVITATION_LINK_LIMITED));
          return;
        }
        this.toasts.showSuccess(this.t('resetPassword.requested'));
        this.resendSuccess.set(true);
        this.error.set(false);
      },
      error: () => {
        this.resending.set(false);
        this.toasts.showError(this.t(INVITATION_LINK_FAILED));
      },
    });
  }
}
