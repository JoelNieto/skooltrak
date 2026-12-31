import { BrandLogo, Button, Icon, Toast } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { apiErrorMessage } from '../core/api-error-message';
import { LanguageSwitch } from '../auth/language-switch';
import { I18n } from '../core/i18n/i18n';
import { ONBOARDING_TEXTS } from './i18n/onboarding.texts';
import { roleLabel } from './role-labels';

@Component({
  selector: 'app-confirm-request',
  imports: [LanguageSwitch, Button, BrandLogo, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <header class="p-4 md:p-6 flex items-center justify-between gap-2">
        <ui-brand-logo class="h-8 md:h-10" />
        <app-language-switch account />
      </header>

      <main class="flex-1 flex flex-col items-center justify-center p-6">
        <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
          <div class="flex justify-center">
            <div class="w-20 h-20 rounded-full bg-action-subtle flex items-center justify-center">
              <ui-icon name="send" class="text-5xl text-primary" />
            </div>
          </div>

          <div class="space-y-2">
            <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">{{ t('confirmRequest.heading') }}</h1>
            <p class="text-ink-muted">
              {{ t('confirmRequest.prompt') }} <strong>{{ schoolName() }}</strong> {{ t('confirmRequest.as') }}
              <strong>{{ roleLabel() }}</strong
              >.
            </p>
            <p class="text-ink-subtle text-sm">
              {{ t('confirmRequest.approval') }}
            </p>
          </div>

          <div class="space-y-3">
            <button
              uiButton
              [loading]="loading()"
              variant="primary"
              class="w-full"
              (click)="sendRequest()"
              [disabled]="loading()"
            >
              @if (loading()) {
                {{ t('confirmRequest.sending') }}
              } @else {
                <ui-icon name="send" />
                {{ t('confirmRequest.submit') }}
              }
            </button>
            <button uiButton variant="ghost" size="sm" (click)="goBack()">
              <ui-icon name="arrow-left" class="text-lg" />
              {{ t('back') }}
            </button>
          </div>
        </div>
      </main>
    </div>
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
export default class ConfirmRequest {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  protected readonly t = inject(I18n).area(ONBOARDING_TEXTS);

  public schoolId = signal('');
  public schoolName = signal('');
  public role = signal('');
  public loading = signal(false);

  public roleLabel = computed(() => roleLabel(this.t, this.role()));

  constructor() {
    afterRenderEffect(() => {
      this.schoolId.set(this.route.snapshot.queryParamMap.get('schoolId') || '');
      this.schoolName.set(this.route.snapshot.queryParamMap.get('schoolName') || '');
      this.role.set(this.route.snapshot.queryParamMap.get('role') || '');

      if (!this.schoolId() || !this.role()) {
        this.router.navigate(['/onboarding/join-school']);
      }
    });
  }

  sendRequest() {
    this.loading.set(true);

    this.http
      .post<{ message?: string }>('/api/v1/auth/request-join-school', {
        schoolId: this.schoolId(),
        requestedRole: this.role(),
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.toasts.showSuccess(res.message || this.t('confirmRequest.sent'));
          this.router.navigate(['/onboarding/waiting-approval']);
        },
        error: (err) => {
          this.loading.set(false);
          this.toasts.showError(apiErrorMessage(err, this.t('confirmRequest.failed')));
        },
      });
  }

  goBack() {
    this.router.navigate(['/onboarding/select-role'], {
      queryParams: { schoolId: this.schoolId(), schoolName: this.schoolName() },
    });
  }
}
