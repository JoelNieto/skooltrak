import { Component, inject } from '@angular/core';
import { StoreThemeService } from './store-theme.service';
import { Button, Icon } from '#/ui';
import { I18n } from '../core/i18n/i18n';
import { STORE_TEXTS } from './i18n/store.texts';

@Component({
  selector: 'app-store-theme-toggle',
  imports: [Button, Icon],
  template: `
    <div class="flex gap-1 p-2 rounded-lg bg-surface-0/50" role="group" [attr.aria-label]="t('theme.label')">
      <button
        uiButton
        size="sm"
        iconOnly
        type="button"
        (click)="theme.setTheme('light')"
        [variant]="theme.theme() === 'light' ? 'primary' : 'ghost'"
        [attr.aria-pressed]="theme.theme() === 'light'"
        [title]="t('theme.light')"
        [attr.aria-label]="t('theme.light')"
      >
        <ui-icon name="sun" class="text-lg" />
      </button>
      <button
        uiButton
        size="sm"
        iconOnly
        type="button"
        (click)="theme.setTheme('dark')"
        [variant]="theme.theme() === 'dark' ? 'primary' : 'ghost'"
        [attr.aria-pressed]="theme.theme() === 'dark'"
        [title]="t('theme.dark')"
        [attr.aria-label]="t('theme.dark')"
      >
        <ui-icon name="moon" class="text-lg" />
      </button>
      <button
        uiButton
        size="sm"
        iconOnly
        type="button"
        (click)="theme.setTheme('system')"
        [variant]="theme.theme() === 'system' ? 'primary' : 'ghost'"
        [attr.aria-pressed]="theme.theme() === 'system'"
        [title]="t('theme.system')"
        [attr.aria-label]="t('theme.system')"
      >
        <ui-icon name="sun-moon" class="text-lg" />
      </button>
    </div>
  `,
})
export default class StoreThemeToggle {
  protected readonly theme = inject(StoreThemeService);
  protected readonly t = inject(I18n).area(STORE_TEXTS);
}
