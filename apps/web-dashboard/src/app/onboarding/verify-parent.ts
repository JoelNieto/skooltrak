import { Alert, BrandLogo, Button, Icon, Toast, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import Auth from '../auth/auth';
import { apiErrorMessage, ShownError, shownError } from '../core/api-error-message';
import { LanguageSwitch } from '../auth/language-switch';
import { AreaT, I18n } from '../core/i18n/i18n';
import type { onboardingEs } from './i18n/onboarding.es';
import { ONBOARDING_TEXTS } from './i18n/onboarding.texts';

interface LinkChildPayload {
  enrollmentCode: string;
  firstName: string;
  fatherName: string;
  documentId: string;
  phone: string;
  email: string;
  relationship: 'PARENT' | 'GUARDIAN' | 'OTHER';
}

type ParentTextKey = Parameters<AreaT<typeof onboardingEs>>[0];

@Component({
  selector: 'app-verify-parent',
  imports: [LanguageSwitch, Alert, UiField, UiInput, UiSelect, Button, BrandLogo, FormField, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <header class="p-4 md:p-6 flex items-center justify-between gap-2">
        <ui-brand-logo class="h-8 md:h-10" />
        <app-language-switch account />
      </header>

      <main class="flex-1 flex flex-col items-center justify-center p-6">
        <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
          <div class="flex justify-center">
            <div class="w-20 h-20 rounded-full bg-warning/10 flex items-center justify-center">
              <ui-icon name="users-round" class="text-5xl text-warning" />
            </div>
          </div>

          <div class="space-y-2">
            <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">{{ t('verifyParent.heading') }}</h1>
            <p class="text-ink-muted">
              {{ t('verifyParent.intro') }}
            </p>
          </div>

          <form (submit)="link($event)" class="space-y-4 text-left">
            <ui-field [label]="t('verifyParent.enrollmentCode')" [field]="form.enrollmentCode">
              <input
                uiInput
                type="text"
                id="enrollmentCode"
                class="uppercase"
                [placeholder]="t('verifyParent.enrollmentCodePlaceholder')"
                [formField]="form.enrollmentCode"
              />
            </ui-field>

            <div class="grid grid-cols-2 gap-3">
              <ui-field [label]="t('verifyParent.firstName')" [field]="form.firstName">
                <input uiInput id="firstName" [formField]="form.firstName" />
              </ui-field>
              <ui-field [label]="t('verifyParent.lastName')" [field]="form.fatherName">
                <input uiInput id="fatherName" [formField]="form.fatherName" />
              </ui-field>
            </div>

            <ui-field [label]="t('verifyParent.documentId')" [field]="form.documentId">
              <input uiInput id="documentId" [formField]="form.documentId" />
            </ui-field>

            <div class="grid grid-cols-2 gap-3">
              <ui-field [label]="t('verifyParent.phone')" [field]="form.phone">
                <input uiInput id="phone" [formField]="form.phone" />
              </ui-field>
              <ui-field [label]="t('verifyParent.email')" [field]="form.email">
                <input uiInput id="email" type="email" [formField]="form.email" />
              </ui-field>
            </div>

            <ui-field [label]="t('verifyParent.relationship')" [field]="form.relationship">
              <select uiSelect id="relationship" [formField]="form.relationship">
                <option value="PARENT">{{ t('verifyParent.relationshipParent') }}</option>
                <option value="GUARDIAN">{{ t('verifyParent.relationshipGuardian') }}</option>
                <option value="OTHER">{{ t('verifyParent.relationshipOther') }}</option>
              </select>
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
                  {{ t('verifyParent.linking') }}
                } @else {
                  <ui-icon name="link" />
                  {{ t('verifyParent.submit') }}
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
export default class VerifyParent {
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
  public failure = signal<ShownError<ParentTextKey> | null>(null);
  protected readonly errorText = computed(() => {
    const failure = this.failure();
    return failure ? shownError(failure, this.i18n, this.t) : '';
  });

  linkModel = signal<LinkChildPayload>({
    enrollmentCode: '',
    firstName: '',
    fatherName: '',
    documentId: '',
    phone: '',
    email: '',
    relationship: 'PARENT',
  });

  public form = form(this.linkModel, (schemaPath) => {
    required(schemaPath.enrollmentCode, { message: () => this.t('verifyParent.enrollmentCodeRequired') });
    required(schemaPath.firstName, { message: () => this.t('verifyParent.firstNameRequired') });
    required(schemaPath.fatherName, { message: () => this.t('verifyParent.lastNameRequired') });
    required(schemaPath.documentId, { message: () => this.t('verifyParent.documentIdRequired') });
    required(schemaPath.phone, { message: () => this.t('verifyParent.phoneRequired') });
    required(schemaPath.email, { message: () => this.t('verifyParent.emailRequired') });
    required(schemaPath.relationship, { message: () => this.t('verifyParent.relationshipRequired') });
  });

  constructor() {
    afterRenderEffect(() => {
      this.schoolId.set(this.route.snapshot.queryParamMap.get('schoolId') || '');
      this.schoolName.set(this.route.snapshot.queryParamMap.get('schoolName') || '');
    });

    // Pre-populate with the account's data, once, when it arrives; what was typed stays.
    const prefill = effect(() => {
      const user = this.auth.user();
      if (!user) return;
      untracked(() =>
        this.linkModel.update((model) => ({
          ...model,
          firstName: model.firstName || user.firstName || '',
          fatherName: model.fatherName || user.lastName || '',
          email: model.email || user.email || '',
        })),
      );
      prefill.destroy();
    });
  }

  link(event: Event) {
    event.preventDefault();
    if (this.form().invalid()) {
      return;
    }

    this.loading.set(true);
    this.failure.set(null);
    const language = this.i18n.language();

    const raw = this.form().value();
    const payload = {
      enrollmentCode: raw.enrollmentCode.trim().toUpperCase(),
      firstName: raw.firstName,
      fatherName: raw.fatherName,
      documentId: raw.documentId,
      phone: raw.phone,
      email: raw.email,
      relationship: raw.relationship,
    };

    this.http.post<{ status?: string; message?: string }>('/api/v1/auth/link-child', payload).subscribe({
      next: async (result) => {
        this.loading.set(false);
        this.toasts.showSuccess(result?.message || this.t('verifyParent.linked'));
        // Refresh user state so the guard sees onboardingStep = 'completed'
        await this.auth.reloadUser();
        this.router.navigate(['/home']);
      },
      error: (err) => {
        this.loading.set(false);
        this.failure.set({ key: 'verifyParent.failed', apiText: apiErrorMessage(err, ''), language });
      },
    });
  }

  goBack() {
    this.router.navigate(['/onboarding/select-role'], {
      queryParams: { schoolId: this.schoolId(), schoolName: this.schoolName() },
    });
  }
}
