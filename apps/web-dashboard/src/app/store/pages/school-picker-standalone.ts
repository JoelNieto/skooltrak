import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { I18n } from '../../core/i18n/i18n';
import { loadErrorText } from '../../core/load-error-text';
import { STORE_TEXTS } from '../i18n/store.texts';
import { StoreApiService } from '../store-api.service';
import StoreThemeToggle from '../store-theme-toggle';
import { Badge, Icon, UiTable, UiTableError } from '#/ui';

@Component({
  selector: 'app-school-picker-standalone',
  imports: [Badge, RouterLink, StoreThemeToggle, Icon, UiTable, UiTableError],
  template: `
    <div class="layout-padding max-w-3xl mx-auto py-10">
      <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div class="min-w-0">
          <h1 class="text-2xl font-semibold mb-2">{{ t('picker.title') }}</h1>
          <p class="text-ink-muted">{{ t('picker.subtitle') }}</p>
        </div>
        <app-store-theme-toggle class="shrink-0" />
      </div>
      @if (schools.isLoading()) {
        <p>{{ t('loading') }}</p>
      } @else if (schools.error()) {
        @if (refused()) {
          <p class="text-ink-muted" role="alert">{{ errorText() }}</p>
        } @else {
          <div class="bg-surface-1 rounded-box border border-line">
            <table uiTable>
              <tbody><tr uiTableError [columns]="1" [title]="errorText()" (retry)="schools.reload()"></tr></tbody>
            </table>
          </div>
        }
      } @else {
        <ul class="menu bg-surface-1 rounded-box border border-line mt-0">
          @for (s of schools.value(); track s.id) {
            <li>
              <a [routerLink]="['/store', s.slug]" class="justify-between gap-3">
                <span class="flex min-w-0 items-center gap-3">
                  @if (s.logoUrl) {
                    <img
                      [src]="s.logoUrl"
                      [alt]=""
                      class="h-9 w-9 shrink-0 rounded-md border border-line bg-surface-0 object-contain"
                    />
                  } @else {
                    <span
                      class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-action-subtle text-primary"
                    >
                      <ui-icon name="building-2" class="text-xl" />
                    </span>
                  }
                  <span class="truncate font-medium">{{ s.name }}</span>
                </span>
                <span uiBadge class="shrink-0">{{ s.currencyCode }}</span>
              </a>
            </li>
          } @empty {
            <li class="px-4 py-3 text-ink-muted">{{ t('picker.none') }}</li>
          }
        </ul>
      }
    </div>
  `,
})
export default class SchoolPickerStandalone {
  private readonly api = inject(StoreApiService);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(STORE_TEXTS);

  protected schools = rxResource({
    stream: () => this.api.publicSchoolsForStore().pipe(map((rows) => (Array.isArray(rows) ? rows : []))),
  });
  protected readonly refused = computed(() => isRefusal(this.schools.error()));
  protected readonly errorText = loadErrorText(
    () => this.schools.error(),
    this.i18n.language,
    () => this.t('picker.loadFailed'),
  );
}
