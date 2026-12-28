import { Alert, BrandLogo, Button, Card, CardBody, Icon, Spinner } from '#/ui';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n, TranslationKey } from '../core/i18n/i18n';
import Auth from './auth';
import { authClient } from './auth-client';
import { betterAuthErrorKey } from './better-auth-error';
import { LanguageSwitch } from './language-switch';

@Component({
  selector: 'app-accept-invitation',
  imports: [Alert, Button, Card, CardBody, Spinner, BrandLogo, RouterLink, Icon, LanguageSwitch],
  template: `
    <div class="bg-surface-0 min-h-screen flex flex-col">
      <app-language-switch class="self-end m-4 mb-0" />
      <div class="flex-1 flex items-center justify-center p-4">
        <div class="max-w-md w-full flex flex-col gap-8 items-center">
          <ui-brand-logo alt="" class="h-12" />
          <div uiCard class="w-full">
            <div uiCardBody class="gap-6 text-center">
              @if (loading()) {
                <span uiSpinner size="lg" class="mx-auto"></span>
                <p class="text-ink-muted">{{ t('acceptInvitation.processing') }}</p>
              } @else if (error()) {
                <div uiAlert tone="danger" class="text-left">
                  <ui-icon name="circle-alert" />
                  <div>
                    <h2 class="font-semibold">{{ t('acceptInvitation.failedTitle') }}</h2>
                    <p>{{ error() }}</p>
                  </div>
                </div>
                <a uiButton variant="ghost" routerLink="/login">{{ t('auth.goToSignInAction') }}</a>
              } @else if (success()) {
                <div uiAlert tone="success" class="text-left">
                  <ui-icon name="circle-check" />
                  <div>
                    <h2 class="font-semibold">{{ t('acceptInvitation.welcome') }}</h2>
                    <p>
                      {{
                        t('acceptInvitation.joined', {
                          name: organizationName() || t('acceptInvitation.theOrganization'),
                        })
                      }}
                    </p>
                  </div>
                </div>
                <a uiButton variant="primary" routerLink="/home">{{ t('acceptInvitation.goHome') }}</a>
              } @else if (needsAuth()) {
                <div>
                  <h1 class="text-2xl font-semibold text-ink-strong">{{ t('acceptInvitation.signInTitle') }}</h1>
                  <p class="mt-2 text-ink-muted">{{ t('acceptInvitation.signInHint') }}</p>
                </div>
                <div class="flex flex-wrap justify-center gap-3">
                  <a
                    uiButton
                    variant="primary"
                    [routerLink]="['/login']"
                    [queryParams]="{ returnUrl: '/accept-invitation/' + invitationId() }"
                    >{{ t('auth.signIn') }}</a
                  >
                  <a
                    uiButton
                    [routerLink]="['/register']"
                    [queryParams]="{ returnUrl: '/accept-invitation/' + invitationId() }"
                    >{{ t('auth.createAccount') }}</a
                  >
                </div>
              }
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export default class AcceptInvitationComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(Auth);
  protected readonly t = inject(I18n).t;

  loading = signal(true);
  private readonly failure = signal<TranslationKey | null>(null);
  /** Translated when read, so a message on screen follows the language. */
  error = computed(() => {
    const key = this.failure();
    return key && this.t(key);
  });
  success = signal(false);
  needsAuth = signal(false);
  organizationName = signal('');
  invitationId = signal('');

  constructor() {
    this.invitationId.set(this.route.snapshot.params['id']);
    this.processInvitation();
  }

  private async processInvitation() {
    const invitationId = this.invitationId();

    if (!invitationId) {
      this.failure.set('acceptInvitation.invalidLink');
      this.loading.set(false);
      return;
    }

    // Check if user is authenticated
    if (!this.auth.isAuthenticatedSync()) {
      this.needsAuth.set(true);
      this.loading.set(false);
      return;
    }

    try {
      const { data, error } = await authClient.organization.acceptInvitation({
        invitationId,
      });

      if (error) {
        this.failure.set(betterAuthErrorKey(error.code, 'betterAuth.acceptFailed'));
        this.loading.set(false);
        return;
      }

      this.success.set(true);
      this.organizationName.set((data as any)?.organization?.name ?? '');
    } catch {
      this.failure.set('betterAuth.acceptFailed');
    } finally {
      this.loading.set(false);
    }
  }
}
