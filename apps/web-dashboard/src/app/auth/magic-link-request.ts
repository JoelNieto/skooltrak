import { Button, Card, CardBody, CardTitle, Icon, Toast, UiInputGroup } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { debounce, email, form, FormField, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { LanguageSwitch } from './language-switch';

@Component({
  selector: 'app-magic-link-request',
  imports: [Card, CardBody, CardTitle, Button, RouterLink, FormField, UiInputGroup, Icon, LanguageSwitch],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <app-language-switch class="self-end m-4 mb-0" />
      <div class="flex-1 flex items-center justify-center p-4">
        <div uiCard class="w-full max-w-md">
          <div uiCardBody>
            <h2 uiCardTitle class="text-2xl justify-center">{{ t('magicLink.title') }}</h2>
            <p class="text-center text-ink-muted mb-4">{{ t('magicLink.intro') }}</p>

            <form (submit)="request($event)" class="flex flex-col gap-4">
              <label uiInputGroup class="w-full">
                <ui-icon name="mail" />
                <input
                  type="email"
                  [attr.aria-label]="t('auth.email')"
                  [placeholder]="t('magicLink.emailPlaceholder')"
                  [formField]="emailForm.email"
                />
              </label>
              @if (emailForm.email().touched() && emailForm.email().invalid()) {
                <ul class="error-list">
                  @for (error of emailForm.email().errors(); track error) {
                    <li class="text-error text-sm">{{ error.message }}</li>
                  }
                </ul>
              }

              <button
                uiButton
                [loading]="loading()"
                variant="primary"
                type="submit"
                class="w-full"
                [disabled]="loading()"
              >
                @if (!loading()) {
                  <ui-icon name="link" />
                }
                {{ t(loading() ? 'auth.sending' : 'magicLink.send') }}
              </button>
            </form>

            <div class="divider">{{ t('login.or') }}</div>

            <p class="text-center text-sm">
              <a routerLink="/login" class="link link-primary">{{ t('auth.backToSignIn') }}</a>
            </p>
          </div>
        </div>
      </div>
    </div>
  `,
})
export default class MagicLinkRequest {
  model = signal({ email: '' });
  loading = signal(false);
  protected readonly t = inject(I18n).t;
  emailForm = form(this.model, (schema) => {
    debounce(schema.email, 300);
    required(schema.email, { message: () => this.t('magicLink.invalidEmail') });
    email(schema.email, { message: () => this.t('magicLink.invalidEmail') });
  });

  private http = inject(HttpClient);
  private router = inject(Router);
  private toast = inject(Toast);

  async request(event: Event) {
    event.preventDefault();
    if (this.loading()) return;
    this.loading.set(true);
    if (this.emailForm().invalid()) {
      this.toast.showError(this.t('magicLink.invalidEmail'));
      this.loading.set(false);
      return;
    }

    const email = this.model().email;

    this.http.post('/api/v1/auth/magic-link/request', { email: email }).subscribe({
      next: () => {
        this.toast.showSuccess(this.t('magicLink.sent'));
      },
      error: (err) => {
        console.error('Error requesting magic link', { err });
      },
      complete: () => {
        this.router.navigate(['/login']);
        this.loading.set(false);
      },
    });
  }
}
