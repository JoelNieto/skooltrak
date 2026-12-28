import { Button, Card, CardActions, CardBody, CardTitle, Icon, Toast } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, afterRenderEffect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import Auth from './auth';
import { apiErrorMessage } from '../core/api-error-message';

@Component({
  selector: 'app-connect-child',
  imports: [Card, CardActions, CardBody, CardTitle, Button, RouterLink, Icon],
  template: `
    <div class="min-h-screen flex items-center justify-center bg-surface-0 p-4">
      <div uiCard class="w-full max-w-md">
        <div uiCardBody class="items-center text-center">
          <ui-icon
            [name]="error() ? 'circle-alert' : loading() ? 'hourglass' : 'baby'"
            class="text-4xl"
            [class.text-primary]="!error()"
            [class.text-error]="error()"
          />
          <h2 uiCardTitle class="justify-center mt-2">{{ error() ? 'Error' : 'Vinculando estudiante...' }}</h2>
          <p class="text-ink-muted">
            {{ error() || 'Por favor espera mientras vinculamos al estudiante a tu cuenta.' }}
          </p>
          @if (error() || !loading()) {
            <div uiCardActions class="justify-center mt-4">
              <a uiButton variant="primary" routerLink="/login">Ir al inicio de sesión</a>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export default class ConnectChild {
  token = signal<string | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly toast = inject(Toast);

  constructor() {
    afterRenderEffect(() => {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');
      if (!token) {
        this.error.set('Código QR inválido: falta el token.');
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
    try {
      const res = await firstValueFrom(
        this.http.post<{ status: string; studentId: string }>('/api/v1/auth/child-connect/redeem', { token }),
      );
      if (res?.status === 'LINKED') {
        this.toast.showSuccess('Estudiante vinculado exitosamente');
        this.router.navigate(['/students', res.studentId]);
        return;
      }
      this.error.set('No se pudo vincular el estudiante.');
    } catch (err: any) {
      this.error.set(apiErrorMessage(err, 'Código QR inválido o expirado'));
    } finally {
      this.loading.set(false);
    }
  }
}

function isPlatformBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}
