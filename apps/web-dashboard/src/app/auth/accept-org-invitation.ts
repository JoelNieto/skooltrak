import { writeAccessTokenToStorage } from '#/client-auth';
import { Alert, Badge, BrandLogo, Button, Card, CardBody, Icon, Spinner, Toast, UiCheckbox, UiChoice, UiField, UiInput } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, minLength, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { DeviceLanguage } from '../core/device-language';
import { I18n } from '../core/i18n/i18n';
import { injectInvitationLanguage } from '../core/invitation-language';
import Auth from './auth';
import { LanguageSwitch } from './language-switch';

type InvitationState = 'VALID' | 'EXPIRED' | 'REVOKED' | 'SUPERSEDED' | 'ACCEPTED';

interface InvitationPreview {
  state: InvitationState;
  organizationName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  expiresAt?: string;
  organizationLanguage?: 'es' | 'en';
}

/**
 * IAM-001 FR .11–.12: the organization admin's invitation link (`/invitacion/:token`).
 * The invitee creates their account here (email locked: the link verifies it) and
 * continues to the setup wizard as ORG_ADMIN of the invited organization.
 */
@Component({
  selector: 'app-accept-org-invitation',
  imports: [Alert, Badge, BrandLogo, Button, Card, CardBody, Icon, Spinner, UiCheckbox, UiChoice, UiField, UiInput, FormField, RouterLink, LanguageSwitch],
  template: `
    <div class="bg-surface-0 min-h-screen px-4 pt-4 pb-12 flex flex-col">
      <app-language-switch class="self-end" />
      <div class="flex justify-center pt-4">
        @if (loading()) {
          <div class="flex flex-col items-center gap-4 pt-24 text-ink-muted" role="status">
            <span uiSpinner size="lg"></span>
            <p>{{ t('orgInvitation.loading') }}</p>
          </div>
        } @else if (unusable()) {
          <div class="w-full max-w-md flex flex-col items-center gap-8 pt-12">
            <ui-brand-logo alt="Skooltrak" class="h-10" />
            <div uiCard class="w-full">
              <div uiCardBody class="gap-4">
                <div uiAlert tone="warning">
                  <ui-icon name="circle-alert" />
                  <div>
                    <h1 class="font-semibold">{{ unusableTitle() }}</h1>
                    <p>{{ unusableMessage() }}</p>
                  </div>
                </div>
                <a uiButton [variant]="preview()?.state === 'ACCEPTED' ? 'primary' : 'ghost'" routerLink="/login">
                  {{ t(preview()?.state === 'ACCEPTED' ? 'auth.signIn' : 'auth.goToSignInAction') }}
                </a>
              </div>
            </div>
          </div>
        } @else if (preview(); as invite) {
          <div class="w-full max-w-5xl flex flex-wrap gap-12 items-start">
            <section class="flex-[1_1_380px] min-w-0 flex flex-col gap-6 pt-4">
              <ui-brand-logo alt="Skooltrak" class="h-10 self-start" />
              <div class="flex flex-col gap-3">
                <span uiBadge tone="info" class="self-start">{{ t('orgInvitation.title') }}</span>
                <h1 class="type-display text-ink-strong">
                  {{ t('orgInvitation.welcome', { name: invite.organizationName }) }}
                </h1>
                <p class="type-body-lg text-ink-body">{{ t('orgInvitation.intro') }}</p>
              </div>
              <ol class="flex flex-col gap-3 text-ink-body">
                <li class="flex items-center gap-3"><span class="step step-current">1</span><span><b>{{ t('orgInvitation.stepAccount') }}</b> · {{ t('orgInvitation.stepNow') }}</span></li>
                <li class="flex items-center gap-3"><span class="step">2</span>{{ t('orgInvitation.stepSchool') }}</li>
                <li class="flex items-center gap-3"><span class="step">3</span>{{ t('orgInvitation.stepStructure') }}</li>
              </ol>
            </section>

            <section uiCard class="flex-[1_1_400px] min-w-0 max-w-[480px]" aria-labelledby="accept-title">
              <form uiCardBody class="gap-4" (submit)="onSubmit($event)">
                <h2 id="accept-title" class="type-heading-md text-ink-strong">{{ t('orgInvitation.formTitle') }}</h2>
                <ui-field [label]="t('auth.email')" [hint]="t('orgInvitation.emailHint')">
                  <input uiInput type="email" id="email" [value]="invite.email" readonly aria-readonly="true" />
                </ui-field>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <ui-field [label]="t('auth.firstName')" [field]="form.firstName">
                    <input uiInput type="text" id="firstName" autocomplete="given-name" [formField]="form.firstName" />
                  </ui-field>
                  <ui-field [label]="t('auth.lastName')" [field]="form.lastName">
                    <input uiInput type="text" id="lastName" autocomplete="family-name" [formField]="form.lastName" />
                  </ui-field>
                </div>
                <ui-field [label]="t('auth.password')" [hint]="t('orgInvitation.passwordHint')" [field]="form.password">
                  <input uiInput type="password" id="password" autocomplete="new-password" [formField]="form.password" />
                </ui-field>
                <ui-choice [label]="t('orgInvitation.terms')">
                  <input uiCheckbox type="checkbox" id="acceptTerms" [formField]="form.acceptTerms" />
                </ui-choice>
                <button uiButton variant="primary" type="submit" class="w-full" [loading]="saving()" [disabled]="saving()">
                  {{ t('orgInvitation.submit') }}
                </button>
              </form>
            </section>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .step {
      width: 28px;
      height: 28px;
      flex-shrink: 0;
      border-radius: 999px;
      border: 1px solid var(--color-line-strong);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      color: var(--color-ink-muted);
    }
    .step-current {
      border: 0;
      background: var(--color-primary);
      color: var(--color-primary-content);
      font-weight: 600;
    }
  `,
})
export default class AcceptOrgInvitation {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toast);
  private readonly device = inject(DeviceLanguage);
  private readonly showInvitationLanguage = injectInvitationLanguage();
  protected readonly t = inject(I18n).t;

  private readonly token = this.route.snapshot.paramMap.get('token') ?? '';
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly preview = signal<InvitationPreview | null>(null);
  /** Unknown token, or a known one that can no longer be used. */
  protected readonly unusable = computed(() => !this.loading() && this.preview()?.state !== 'VALID');

  protected readonly unusableTitle = computed(() =>
    this.t(this.preview()?.state === 'ACCEPTED' ? 'orgInvitation.acceptedTitle' : 'orgInvitation.invalidTitle'),
  );
  protected readonly unusableMessage = computed(() =>
    this.t(this.preview()?.state === 'ACCEPTED' ? 'orgInvitation.acceptedMessage' : 'orgInvitation.invalidMessage'),
  );

  protected readonly model = signal({ firstName: '', lastName: '', password: '', acceptTerms: false });
  protected readonly form = form(this.model, (path) => {
    required(path.firstName, { message: () => this.t('auth.firstNameRequired') });
    required(path.lastName, { message: () => this.t('auth.lastNameRequired') });
    required(path.password, { message: () => this.t('auth.passwordRequired') });
    minLength(path.password, 8, { message: () => this.t('auth.passwordMinLength') });
  });

  constructor() {
    void this.load();
  }

  private async load() {
    try {
      const preview = await firstValueFrom(
        this.http.get<InvitationPreview>(`/api/v1/auth/org-invitations/${encodeURIComponent(this.token)}`),
      );
      this.preview.set(preview);
      this.model.update((m) => ({ ...m, firstName: preview.firstName ?? '', lastName: preview.lastName ?? '' }));
      // The loading state stays until the invitation's language is applied.
      await this.showInvitationLanguage(preview.organizationLanguage);
    } catch {
      this.preview.set(null);
    } finally {
      this.loading.set(false);
    }
  }

  protected async onSubmit(event: Event) {
    event.preventDefault();
    if (this.form().invalid()) {
      this.toasts.showError(this.t('orgInvitation.fillAll'));
      return;
    }
    if (!this.model().acceptTerms) {
      this.toasts.showError(this.t('orgInvitation.acceptTerms'));
      return;
    }

    this.saving.set(true);
    const language = this.device.choice();
    try {
      const { accessToken } = await firstValueFrom(
        this.http.post<{ accessToken: string }>(
          `/api/v1/auth/org-invitations/${encodeURIComponent(this.token)}/accept`,
          { ...this.model(), ...(language && { language }) },
        ),
      );
      this.auth.token.set(accessToken);
      // The token effect persists asynchronously, but /me (bearer read from storage) is sent now.
      writeAccessTokenToStorage(accessToken);
      await this.auth.reloadUser();
      await this.router.navigate(['/onboarding/setup']);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 410) {
        // The link stopped being usable while the form was open.
        this.preview.update((p) => (p ? { ...p, state: error.error?.state ?? 'EXPIRED' } : p));
        return;
      }
      this.toasts.showError(apiErrorMessage(error, this.t('orgInvitation.acceptFailed')));
    } finally {
      this.saving.set(false);
    }
  }
}
