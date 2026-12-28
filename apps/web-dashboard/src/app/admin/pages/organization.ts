import { Alert, Button, Card, CardBody, Icon, Loader, Toast, UiField } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { I18n, Language } from '../../core/i18n/i18n';
import { LanguageService } from '../../core/language.service';
import { loaded } from '../../core/loaded';

/** What `GET` and `PATCH /api/v1/organizations/current/language` answer. */
type OrganizationLanguage = {
  defaultLanguage: Language;
  followers: number;
};

const URL = '/api/v1/organizations/current/language';

/** LOC-001-S02: the school admin sets the language of those who haven't chosen one (FR .3). */
@Component({
  selector: 'app-organization',
  imports: [Alert, Button, Card, CardBody, Icon, Loader, UiField],
  template: `
    @if (saved(); as current) {
      <div uiCard class="max-w-140">
        <div uiCardBody class="gap-4">
          <ui-field [label]="t('organization.defaultLanguage')" [hint]="t('organization.defaultLanguageHint')">
            <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('organization.defaultLanguage')">
              @for (option of languageOptions(); track option.value) {
                <button
                  uiButton
                  type="button"
                  [variant]="selected() === option.value ? 'primary' : 'secondary'"
                  [attr.aria-pressed]="selected() === option.value"
                  [disabled]="saving()"
                  (click)="selected.set(option.value)"
                >
                  {{ option.label }}
                </button>
              }
            </div>
          </ui-field>

          <p class="text-sm text-ink-muted" data-testid="language-followers">{{ followers() }}</p>

          <div class="flex justify-end">
            <button
              uiButton
              type="button"
              variant="primary"
              [loading]="saving()"
              [disabled]="saving() || selected() === current.defaultLanguage"
              (click)="save()"
            >
              {{ t('organization.save') }}
            </button>
          </div>
        </div>
      </div>
    } @else if (settings.error()) {
      <div uiAlert tone="danger">
        <ui-icon name="circle-alert" />
        <span>{{ t('organization.loadFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="settings.reload()">
          {{ t('organization.retry') }}
        </button>
      </div>
    } @else {
      <lib-loader />
    }
  `,
})
export default class Organization {
  readonly #http = inject(HttpClient);
  readonly #toasts = inject(Toast);
  readonly #language = inject(LanguageService);
  protected readonly t = inject(I18n).t;

  protected readonly settings = httpResource<OrganizationLanguage>(() => URL);
  protected readonly saved = computed(() => loaded(this.settings));
  /** Starts on the saved default, and goes back to it whenever that is read again. */
  protected readonly selected = linkedSignal(() => this.saved()?.defaultLanguage);
  protected readonly saving = signal(false);

  protected readonly languageOptions = computed((): { value: Language; label: string }[] => [
    { value: 'es', label: this.t('language.spanishOwnName') },
    { value: 'en', label: this.t('language.englishOwnName') },
  ]);

  protected readonly followers = computed(() => {
    const count = this.saved()?.followers ?? 0;
    if (count === 0) return this.t('organization.noFollowers');
    if (count === 1) return this.t('organization.oneFollower');
    return this.t('organization.manyFollowers', { count });
  });

  protected async save(): Promise<void> {
    const defaultLanguage = this.selected();
    if (!defaultLanguage || this.saving()) return;
    this.saving.set(true);
    try {
      const answer = await firstValueFrom(this.#http.patch<OrganizationLanguage>(URL, { defaultLanguage }));
      this.settings.set(answer);
      // Awaited so the message is in the language the admin ends up in.
      await this.#language.organizationChanged(answer.defaultLanguage);
      this.#toasts.showSuccess(this.t('organization.saved'));
    } catch {
      this.#toasts.showError(this.t('organization.saveFailed'));
    } finally {
      this.saving.set(false);
    }
  }
}
