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
  selector: 'app-connect-child',
  imports: [Card, CardActions, CardBody, CardTitle, Button, RouterLink, Icon, LanguageSwitch],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <app-language-switch class="self-end m-4 mb-0" />
      <div class="flex-1 flex items-center justify-center p-4">
        <div uiCard class="w-full max-w-md">
          <div uiCardBody class="items-center text-center">
            <ui-icon
              [name]="error() ? 'circle-alert' : loading() ? 'hourglass' : 'baby'"
              class="text-4xl"
              [class.text-primary]="!error()"
              [class.text-error]="error()"
            />
            <h2 uiCardTitle class="justify-center mt-2">{{ t(error() ? 'auth.error' : 'connectChild.linking') }}</h2>
            <p class="text-ink-muted">
              {{ errorText() || t('connectChild.wait') }}
            </p>
            @if (error() || !loading()) {
              <div uiCardActions class="justify-center mt-4">
                <a uiButton variant="primary" routerLink="/login">{{ t('auth.goToSignIn') }}</a>
              </div>
            }
          </div>
        </div>
      </div>
    </div>
  `,
})
export default class ConnectChild {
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
        this.error.set({ key: 'connectChild.missingToken' });
        this.loading.set(false);
        return;
      }

      this.token.set(token);
      this.redeem(token);
    });
  }

  async redeem(token: string) {
    if (this.auth.isAuthenticated()) {
      await this.redeemAuthenticated(token);
      return;
    }

    const key = 'pending_child_connect_token';
    if (isPlatformBrowser()) {
      localStorage.setItem(key, token);
    }
    this.router.navigate(['/login']);
  }

  async redeemAuthenticated(token: string) {
    const language = this.i18n.language();
    try {
      const res = await firstValueFrom(
        this.http.post<{ status: string; studentId: string }>('/api/v1/auth/child-connect/redeem', { token }),
      );
      if (res?.status === 'LINKED') {
        this.toast.showSuccess(this.t('connectChild.linked'));
        this.router.navigate(['/students', res.studentId]);
        return;
      }
      this.error.set({ key: 'connectChild.failed' });
    } catch (err: any) {
      this.error.set({ key: 'connectChild.invalid', apiText: apiErrorMessage(err, ''), language });
    } finally {
      this.loading.set(false);
    }
  }
}

function isPlatformBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}
