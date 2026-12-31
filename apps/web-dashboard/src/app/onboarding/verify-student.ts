import { Alert, BrandLogo, Button, Icon, Toast, UiField, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import Auth from '../auth/auth';
import { apiErrorMessage, ShownError, shownError } from '../core/api-error-message';
import { LanguageSwitch } from '../auth/language-switch';
import { AreaT, I18n } from '../core/i18n/i18n';
import type { onboardingEs } from './i18n/onboarding.es';
import { ONBOARDING_TEXTS } from './i18n/onboarding.texts';

type StudentTextKey = Parameters<AreaT<typeof onboardingEs>>[0];

@Component({
  selector: 'app-verify-student',
  imports: [LanguageSwitch, Alert, UiField, UiInput, Button, BrandLogo, FormField, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <header class="p-4 md:p-6 flex items-center justify-between gap-2">
        <ui-brand-logo class="h-8 md:h-10" />
        <app-language-switch account />
      </header>

      <main class="flex-1 flex flex-col items-center justify-center p-6">
        <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
          <div class="flex justify-center">
            <div class="w-20 h-20 rounded-full bg-success/10 flex items-center justify-center">
              <ui-icon name="id-card" class="text-5xl text-success" />
            </div>
          </div>

          <div class="space-y-2">
            <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">{{ t('verifyStudent.heading') }}</h1>
            <p class="text-ink-muted">
              {{ t('verifyStudent.prompt') }}
              <strong>{{ schoolName() }}</strong
              >.
            </p>
          </div>

          <form (submit)="verify($event)" class="space-y-4 text-left">
            <ui-field [label]="t('verifyStudent.documentId')" [field]="form.documentId">
              <input
                uiInput
                type="text"
                id="documentId"
                [placeholder]="t('verifyStudent.documentIdPlaceholder')"
                [formField]="form.documentId"
              />
            </ui-field>

            @if (errorText()) {
              <div uiAlert tone="danger">
                <ui-icon name="circle-alert" />
                <span>{{ errorText() }}</span>
              </div>
            }

            <div class="pt-2 space-y-3">
              <button
                uiButton
                [loading]="loading()"
                variant="primary"
                type="submit"
                class="w-full"
                [disabled]="loading()"
              >
                @if (loading()) {
                  {{ t('verifyStudent.verifying') }}
                } @else {
                  <ui-icon name="check" />
                  {{ t('verifyStudent.submit') }}
                }
              </button>
              <button uiButton variant="ghost" size="sm" type="button" class="w-full" (click)="goBack()">
                <ui-icon name="arrow-left" class="text-lg" />
                {{ t('back') }}
              </button>
            </div>
          </form>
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
export default class VerifyStudent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  private auth = inject(Auth);
  private i18n = inject(I18n);
  protected readonly t = this.i18n.area(ONBOARDING_TEXTS);

  public schoolId = signal('');
  public schoolName = signal('');
  public loading = signal(false);
  public failure = signal<ShownError<StudentTextKey> | null>(null);
  protected readonly errorText = computed(() => {
    const failure = this.failure();
    return failure ? shownError(failure, this.i18n, this.t) : '';
  });
  formModel = signal({
    documentId: '',
  });

  public form = form(this.formModel, (schemaPath) => {
    required(schemaPath.documentId, { message: () => this.t('verifyStudent.documentIdRequired') });
  });

  constructor() {
    afterRenderEffect(() => {
      this.schoolId.set(this.route.snapshot.queryParamMap.get('schoolId') || '');
      this.schoolName.set(this.route.snapshot.queryParamMap.get('schoolName') || '');

      if (!this.schoolId()) {
        this.router.navigate(['/onboarding/join-school']);
      }
    });
  }

  verify(event: Event) {
    event.preventDefault();
    if (this.form().invalid()) return;

    this.loading.set(true);
    this.failure.set(null);
    const language = this.i18n.language();

    const documentId = this.form.documentId().value();

    this.http
      .post<{ status: string; message?: string }>('/api/v1/auth/request-join-school', {
        schoolId: this.schoolId(),
        requestedRole: 'STUDENT',
        documentId,
      })
      .subscribe({
        next: async (result) => {
          this.loading.set(false);
          if (result?.status === 'LINKED') {
            this.toasts.showSuccess(result.message || this.t('verifyStudent.linked'));
            // Reload user so role/org/onboardingStep are fresh before the
            // dashboard guards run; otherwise the stale state bounces the
            // student back into onboarding.
            await this.auth.reloadUser();
            this.router.navigate(['/home']);
          }
        },
        error: (err) => {
          this.loading.set(false);
          this.failure.set({ key: 'verifyStudent.failed', apiText: apiErrorMessage(err, ''), language });
        },
      });
  }

  goBack() {
    this.router.navigate(['/onboarding/select-role'], {
      queryParams: { schoolId: this.schoolId(), schoolName: this.schoolName() },
    });
  }
}
