import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Badge, BrandLogo, Card, CardBody, CardTitle, Icon } from '#/ui';
import { LanguageSwitch } from '../auth/language-switch';
import { I18n } from '../core/i18n/i18n';
import { ONBOARDING_TEXTS } from './i18n/onboarding.texts';

@Component({
  selector: 'app-choose-path',
  imports: [LanguageSwitch, Badge, Card, CardBody, CardTitle, BrandLogo, RouterLink, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <header class="p-4 md:p-6 flex items-center justify-between gap-2">
        <ui-brand-logo class="h-8 md:h-10" />
        <app-language-switch account />
      </header>

      <main class="flex-1 flex flex-col items-center justify-center p-6">
        <div class="w-full max-w-2xl text-center space-y-8 animate-fade-in">
          <div class="flex justify-center">
            <div class="w-20 h-20 rounded-full bg-action-subtle flex items-center justify-center">
              <ui-icon name="route" class="text-5xl text-primary" />
            </div>
          </div>

          <div class="space-y-2">
            <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">{{ t('choosePath.heading') }}</h1>
            <p class="text-ink-muted">{{ t('choosePath.subtitle') }}</p>
          </div>

          <div class="grid md:grid-cols-2 gap-6">
            <!-- Create School -->
            <a uiCard routerLink="/onboarding/create-school">
              <div uiCardBody class="items-center text-center space-y-4">
                <div class="w-16 h-16 rounded-full bg-action-subtle flex items-center justify-center">
                  <ui-icon name="building" class="text-4xl text-primary" />
                </div>
                <h2 uiCardTitle>{{ t('choosePath.createTitle') }}</h2>
                <p class="text-ink-muted text-sm">
                  {{ t('choosePath.createText') }}
                </p>
                <div uiBadge tone="action">{{ t('role.orgAdmin') }}</div>
              </div>
            </a>

            <!-- Join School -->
            <a uiCard routerLink="/onboarding/join-school">
              <div uiCardBody class="items-center text-center space-y-4">
                <div class="w-16 h-16 rounded-full bg-secondary/10 flex items-center justify-center">
                  <ui-icon name="user-round-plus" class="text-4xl text-secondary" />
                </div>
                <h2 uiCardTitle>{{ t('choosePath.joinTitle') }}</h2>
                <p class="text-ink-muted text-sm">
                  {{ t('choosePath.joinText') }}
                </p>
                <div uiBadge>{{ t('choosePath.joinRoles') }}</div>
              </div>
            </a>
          </div>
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
export default class ChoosePath {
  protected readonly t = inject(I18n).area(ONBOARDING_TEXTS);
}
