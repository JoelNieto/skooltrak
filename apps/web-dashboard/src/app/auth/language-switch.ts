import { Button, Toast } from '#/ui';
import { booleanAttribute, Component, computed, inject, Injector, input } from '@angular/core';
import { DeviceLanguage } from '../core/device-language';
import { I18n, Language } from '../core/i18n/i18n';
import { LanguageService } from '../core/language.service';
import Auth from './auth';

/**
 * LOC-001-S05: ES / EN for the signed-out pages (FR-LOC-001.5). It changes the text in place and remembers
 * the choice on the device. Signed in, it renders nothing: the profile holds the user's language.
 *
 * LOC-001-S11: the onboarding screens pass `account`, because the profile can't be opened before joining a
 * school. There a signed-in person sees it, and choosing saves to their account.
 */
@Component({
  selector: 'app-language-switch',
  imports: [Button],
  host: { '[class.hidden]': '!shown()' },
  template: `
    @if (shown()) {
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
  /** Looked up on use: the signed-out pages have no need of the service. */
  readonly #injector = inject(Injector);
  /** Signed in, show it too and save the choice to the account. */
  readonly account = input(false, { transform: booleanAttribute });
  protected readonly shown = computed(() => this.account() || !this.auth.isAuthenticated());
  /** Each language is written in its own name, in both interfaces. */
  protected readonly options: { value: Language; code: string; name: string }[] = [
    { value: 'es', code: 'ES', name: 'Español' },
    { value: 'en', code: 'EN', name: 'English' },
  ];
  #latest = 0;

  async choose(language: Language): Promise<void> {
    // The service applies it at once, and brings the previous one back if the save fails.
    if (this.account() && this.auth.isAuthenticated()) return this.#injector.get(LanguageService).choose(language);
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
