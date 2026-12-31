import { BrandLogo, Button, Icon, Spinner, Toast } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { Router } from '@angular/router';
import Auth from '../auth/auth';
import { LanguageSwitch } from '../auth/language-switch';
import { I18n } from '../core/i18n/i18n';
import { ONBOARDING_TEXTS } from './i18n/onboarding.texts';
import { roleLabel } from './role-labels';

@Component({
  selector: 'app-waiting-approval',
  imports: [LanguageSwitch, Spinner, Button, BrandLogo, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <header class="p-4 md:p-6 flex flex-wrap items-center justify-between gap-2">
        <ui-brand-logo class="h-8 md:h-10" />
        <div class="flex items-center gap-2 ml-auto">
          <app-language-switch account />
          <button uiButton variant="ghost" size="sm" class="min-h-11" (click)="logout()">
            <ui-icon name="log-out" />
            {{ t('waitingApproval.logout') }}
          </button>
        </div>
      </header>

      <main class="flex-1 flex flex-col items-center justify-center p-6">
        <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
          <div class="flex justify-center">
            <div class="w-20 h-20 rounded-full bg-warning/10 flex items-center justify-center">
              <ui-icon name="hourglass" class="text-5xl text-warning" />
            </div>
          </div>

          <div class="space-y-2">
            <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">{{ t('waitingApproval.heading') }}</h1>
            @if (schoolName()) {
              <p class="text-ink-muted">
                {{ t('waitingApproval.requestTo') }} <strong>{{ schoolName() }}</strong> {{ t('waitingApproval.as') }}
                <strong>{{ roleLabel() }}</strong> {{ t('waitingApproval.hasBeenSent') }}
              </p>
            } @else {
              <p class="text-ink-muted">{{ t('waitingApproval.sentToAdmin') }}</p>
            }
          </div>

          <div class="bg-surface-0 rounded-xl p-6 space-y-4">
            <div class="flex items-start gap-3 text-left">
              <ui-icon name="clock" class="text-warning mt-0.5" />
              <div>
                <p class="font-medium text-ink-strong">{{ t('waitingApproval.reviewTitle') }}</p>
                <p class="text-sm text-ink-muted">
                  {{ t('waitingApproval.reviewText') }}
                </p>
              </div>
            </div>
            <div class="flex items-start gap-3 text-left">
              <ui-icon name="bell" class="text-primary mt-0.5" />
              <div>
                <p class="font-medium text-ink-strong">{{ t('waitingApproval.notifyTitle') }}</p>
                <p class="text-sm text-ink-muted">
                  {{ t('waitingApproval.notifyText') }}
                </p>
              </div>
            </div>
          </div>

          @if (checking()) {
            <div class="flex items-center justify-center gap-2 text-ink-subtle">
              <span uiSpinner size="xs"></span>
              <span class="text-sm">{{ t('waitingApproval.checking') }}</span>
            </div>
          }
        </div>
      </main>

      <footer class="p-4 md:p-6 flex justify-center border-t border-line bg-surface-1/80 backdrop-blur-sm">
        <p class="text-sm text-ink-muted">
          {{ t('needHelp') }}
          <a href="mailto:soporte@skooltrak.com" class="link link-primary">{{ t('contactSupport') }}</a>
        </p>
      </footer>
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
export default class WaitingApproval implements OnDestroy {
  private http = inject(HttpClient);
  private router = inject(Router);
  private auth = inject(Auth);
  private toasts = inject(Toast);
  protected readonly t = inject(I18n).area(ONBOARDING_TEXTS);

  public schoolName = signal('');
  public requestedRole = signal('');
  public checking = signal(false);
  private pollInterval: ReturnType<typeof setInterval> | null = null;

  public roleLabel = computed(() => roleLabel(this.t, this.requestedRole()));

  constructor() {
    // Not a reactive effect: the request reads the language, and a switch must not start a second poll.
    afterNextRender(() => {
      this.checkStatus();
      // Poll every 30 seconds
      this.pollInterval = setInterval(() => this.checkStatus(), 30000);
    });
  }

  ngOnDestroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
    }
  }

  private checkStatus() {
    this.checking.set(true);

    this.http
      .get<{
        schoolName?: string;
        requestedRole: string;
        status: string;
      } | null>('/api/v1/auth/my-join-request-status')
      .subscribe({
        next: (request) => {
          this.checking.set(false);

          if (request) {
            this.schoolName.set(request.schoolName ?? '');
            this.requestedRole.set(request.requestedRole);

            if (request.status === 'APPROVED') {
              this.toasts.showSuccess(this.t('waitingApproval.approved'));
              window.location.href = '/home';
            } else if (request.status === 'REJECTED') {
              this.toasts.showError(this.t('waitingApproval.rejected'));
              this.router.navigate(['/onboarding/choose-path']);
            }
          }
        },
        error: () => {
          this.checking.set(false);
        },
      });
  }

  public logout() {
    this.auth.logout();
  }
}
