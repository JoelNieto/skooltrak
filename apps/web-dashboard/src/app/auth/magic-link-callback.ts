import { Button, Card, CardActions, CardBody, CardTitle, Icon, Toast } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import Auth from './auth';
import { apiErrorMessage, ShownError, shownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { LanguageSwitch } from './language-switch';

@Component({
  selector: 'app-magic-link-callback',
  imports: [Card, CardActions, CardBody, CardTitle, Button, RouterLink, Icon, LanguageSwitch],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <app-language-switch class="self-end m-4 mb-0" />
      <div class="flex-1 flex items-center justify-center p-4">
        <div uiCard class="w-full max-w-md">
          <div uiCardBody class="items-center text-center">
            <ui-icon
              [name]="error() ? 'circle-alert' : loading() ? 'hourglass' : 'circle-check'"
              class="text-4xl"
              [class.text-primary]="!error()"
              [class.text-error]="error()"
            />
            <h2 uiCardTitle class="justify-center mt-2">
              {{ t(error() ? 'auth.error' : 'magicLinkCallback.verifying') }}
            </h2>
            <p class="text-ink-muted">
              {{ errorText() || t('magicLinkCallback.wait') }}
            </p>
            <div uiCardActions class="justify-center mt-4">
              <a uiButton variant="primary" routerLink="/login">{{ t('auth.goToSignIn') }}</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export default class MagicLinkCallback {
  token = signal<string | null>(null);
  loading = signal(true);
  error = signal<ShownError | null>(null);

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly errorText = computed(() => {
    const error = this.error();
    return error && shownError(error, this.i18n);
  });

  constructor() {
    afterNextRender(() => {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');
      if (!token) {
        this.error.set({ key: 'magicLinkCallback.missingToken' });
        this.loading.set(false);
        return;
      }

      this.token.set(token);
      this.verify(token);
    });
  }

  async verify(token: string) {
    const language = this.i18n.language();
    try {
      const res = await firstValueFrom(
        // `withCredentials` so the better-auth session cookie set by the verify
        // endpoint is stored alongside the JWT.
        this.http.post<{ accessToken: string }>('/api/v1/auth/magic-link/verify', { token }, { withCredentials: true }),
      );
      const accessToken = res?.accessToken;
      if (accessToken) {
        this.auth.token.set(accessToken);
        await this.auth.redeemPendingChildConnect();
        this.toast.showSuccess(this.t('magicLinkCallback.signedIn'));
        this.router.navigate(['/home']);
        return;
      }
      this.error.set({ key: 'magicLinkCallback.failed' });
    } catch (err: any) {
      this.error.set({ key: 'magicLinkCallback.invalid', apiText: apiErrorMessage(err, ''), language });
    } finally {
      this.loading.set(false);
    }
  }
}
