import { Alert, BrandLogo, Button, Icon, Loader, Toast, UiField, UiInput } from '#/ui';
import { Component, inject, signal } from '@angular/core';
import { email, form, FormField, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import Auth from './auth';
import { LanguageSwitch } from './language-switch';

@Component({
  selector: 'app-forgot-password',
  imports: [Alert, UiInput, Button, BrandLogo, FormField, RouterLink, Loader, UiField, Icon, LanguageSwitch],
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
                <h1 class="text-2xl font-bold">{{ t('forgotPassword.heading') }}</h1>
                <p class="text-primary-content mt-2">
                  @if (step() === 'sent') {
                    {{ t('forgotPassword.checkEmail') }}
                  } @else {
                    {{ t('forgotPassword.intro') }}
                  }
                </p>
              </div>

              <!-- Form Section -->
              <div class="p-8 bg-surface-1">
                @if (step() === 'sent') {
                  <div uiAlert tone="success" class="mb-4">
                    <ui-icon name="circle-check" />
                    <span>
                      {{ t('forgotPassword.sentBefore') }} <strong>{{ sentEmail() }}</strong
                      >{{ t('forgotPassword.sentAfter') }}
                    </span>
                  </div>
                  <div class="flex flex-col gap-3 text-center">
                    <a uiButton variant="primary" routerLink="/login">{{ t('auth.backToSignIn') }}</a>
                    <button uiButton variant="ghost" type="button" (click)="useAnotherEmail()">
                      {{ t('auth.useAnotherEmail') }}
                    </button>
                  </div>
                } @else {
                  <form (submit)="onSubmit($event)" class="space-y-6">
                    <ui-field [label]="t('auth.email')">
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
                          [placeholder]="t('auth.emailPlaceholder')"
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
                        {{ t('auth.sending') }}
                      } @else {
                        {{ t('forgotPassword.send') }}
                      }
                    </button>
                  </form>

                  <div class="divider">{{ t('login.or') }}</div>

                  <p class="text-center text-sm">
                    {{ t('forgotPassword.remember') }}
                    <a routerLink="/login" class="link link-primary">{{ t('auth.signInLink') }}</a>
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
export default class ForgotPasswordComponent {
  private auth = inject(Auth);
  private toasts = inject(Toast);
  protected readonly t = inject(I18n).t;
  formModel = signal({ email: '' });

  form = form(this.formModel, (schemaPath) => {
    required(schemaPath.email, { message: () => this.t('auth.emailRequired') });
    email(schemaPath.email, { message: () => this.t('auth.emailEnterValid') });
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
      this.toasts.showError(this.t('forgotPassword.failed'));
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
