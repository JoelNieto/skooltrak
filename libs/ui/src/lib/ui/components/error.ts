import { Component, inject, input, output, computed } from '@angular/core';
import { Router } from '@angular/router';
import { Button } from './button';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';

@Component({
  selector: 'lib-error',
  imports: [Button, Icon],
  template: `
    <div class="bg-surface-0 min-h-screen flex items-center justify-center p-4">
      <div class="max-w-lg w-full bg-surface-1 border border-line rounded-2xl overflow-hidden">
        <div class="p-8">
          <!-- Error Code -->
          <div class="text-center mb-8">
            <h2 class="text-4xl font-semibold text-ink-strong mt-4">
              {{ title() ?? t('error.title') }}
            </h2>
            <p class="text-ink-muted mt-2">
              {{ descriptionText() }}
            </p>
          </div>

          <div class="flex justify-center mb-8">
            <div class="w-48 h-48 bg-error/30 rounded-full flex items-center justify-center">
              <ui-icon name="circle-alert" class="text-[5rem] text-error!" />
            </div>
          </div>

          <!-- Action Buttons -->
          <div class="flex flex-col sm:flex-row gap-4 justify-center">
            <button uiButton variant="danger" size="lg" (click)="goHome()">
              <ui-icon name="house" />
              {{ t('error.home') }}
            </button>
            <button uiButton variant="danger" size="lg" (click)="retry.emit()">
              <ui-icon name="refresh-cw" />
              {{ t('common.retry') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class Error {
  #router = inject(Router);
  public title = input<string>();
  public description = input<string | undefined | null>();
  protected readonly t = inject(UI_TEXT);
  /** `null` leaves the line empty; unset shows the general one. */
  protected readonly descriptionText = computed(() => {
    const description = this.description();
    return description === undefined ? this.t('error.description') : description;
  });
  public retry = output<void>();
  public goHome() {
    this.#router.navigate(['/']);
  }
}
