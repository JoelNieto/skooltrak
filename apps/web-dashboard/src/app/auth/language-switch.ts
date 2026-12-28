import { Button, Toast } from '#/ui';
import { Component, inject } from '@angular/core';
import { DeviceLanguage } from '../core/device-language';
import { I18n, Language } from '../core/i18n/i18n';
import Auth from './auth';

/**
 * LOC-001-S05: ES / EN for the signed-out pages (FR-LOC-001.5). It changes the text in place and remembers
 * the choice on the device. Signed in, it renders nothing: the profile holds the user's language.
 */
@Component({
  selector: 'app-language-switch',
  imports: [Button],
  host: { '[class.hidden]': 'auth.isAuthenticated()' },
  template: `
    @if (!auth.isAuthenticated()) {
      <div class="flex gap-1" role="group" [attr.aria-label]="i18n.t('auth.language')">
        @for (option of options; track option.value) {
          <button
            uiButton
            type="button"
            class="min-h-11 min-w-11 px-3"
            [variant]="i18n.language() === option.value ? 'primary' : 'secondary'"
            [attr.aria-pressed]="i18n.language() === option.value"
            [attr.aria-label]="option.name"
            [attr.lang]="option.value"
            (click)="choose(option.value)"
          >
            {{ option.code }}
          </button>
        }
      </div>
    }
  `,
})
export class LanguageSwitch {
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  readonly #device = inject(DeviceLanguage);
  readonly #toasts = inject(Toast);
  /** Each language is written in its own name, in both interfaces. */
  protected readonly options: { value: Language; code: string; name: string }[] = [
    { value: 'es', code: 'ES', name: 'Español' },
    { value: 'en', code: 'EN', name: 'English' },
  ];
  #latest = 0;

  async choose(language: Language): Promise<void> {
    const turn = ++this.#latest;
    const loaded = await this.i18n.load(language);
    if (turn !== this.#latest) return;
    if (!loaded) {
      this.#toasts.showError(this.i18n.t('auth.languageFailed'));
      return;
    }
    this.#device.choose(language);
  }
}
