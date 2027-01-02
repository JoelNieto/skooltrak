import { Breadcrumbs, EmptyState, PageHeader, UiTab, UiTabContent, UiTabList, UiTabPanel, UiTabs } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import Auth from '../auth/auth';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { OwnQuizzes } from './own-quizzes';
import { SharedQuizTable } from './shared-quiz-table';
import { StudentQuizzes } from './student-quizzes';

/** FR-ACA-004.1: the quizzes of the courses the person works on. */
@Component({
  selector: 'app-quizzes',
  imports: [
    Breadcrumbs,
    EmptyState,
    OwnQuizzes,
    PageHeader,
    SharedQuizTable,
    StudentQuizzes,
    UiTab,
    UiTabContent,
    UiTabList,
    UiTabPanel,
    UiTabs,
  ],
  template: `
    @if (!canManage()) {
      <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('title') }]" />
      <h1 class="mb-4 text-2xl font-semibold">{{ t('title') }}</h1>
      @if (isStudent()) {
        <app-student-quizzes />
      } @else {
        <lib-empty-state icon="list-checks" [title]="t('list.empty')" />
      }
    } @else {
      <lib-page-header
        [title]="t('title')"
        [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('title') }]"
        [actionLabel]="activeTab() === 'mine' ? t('newQuiz') : undefined"
        actionIcon="plus"
        (action)="create()"
      />
      @if (hasTabs()) {
        <div uiTabs class="flex flex-col gap-4">
          <div
            uiTabList
            variant="line"
            class="[&_button]:min-h-11 max-sm:[&_button]:h-auto max-sm:[&_button]:py-2"
            [selectedTab]="activeTab()"
            (selectedTabChange)="selectTab($event)"
            [attr.aria-label]="t('shared.tabs')"
          >
            <button uiTab value="mine">{{ t('shared.mine') }}</button>
            <button uiTab value="shared">{{ t('shared.tab') }}</button>
          </div>
          <div uiTabPanel value="mine">
            <ng-template uiTabContent />
            <!-- Only the open tab's list exists: each writes its own state to the address. -->
            @if (activeTab() === 'mine') {
              <app-own-quizzes />
            }
          </div>
          <div uiTabPanel value="shared">
            <ng-template uiTabContent />
            @if (activeTab() === 'shared') {
              <app-shared-quiz-table />
            }
          </div>
        </div>
      } @else {
        <app-own-quizzes />
      }
    }
  `,
})
export default class Quizzes {
  readonly #auth = inject(Auth);
  readonly #router = inject(Router);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);

  protected readonly isStudent = computed(() => this.#auth.isStudent());
  protected readonly canManage = computed(() => this.#auth.hasPermission('MANAGE_QUIZZES'));
  /** FR-ACA-004.24: an administrator has every quiz in their own list already. */
  protected readonly hasTabs = computed(() => !this.#auth.isAdmin());
  /** `?tab=shared`: in the address, so that a reload and the browser's Back keep the place. */
  readonly tab = input<string>();
  protected readonly activeTab = computed(() => (this.hasTabs() && this.tab() === 'shared' ? 'shared' : 'mine'));

  /** To the other list, without this one's search, sort and page. */
  protected selectTab(tab: string | undefined): void {
    const next = tab === 'shared' ? 'shared' : 'mine';
    if (next === this.activeTab()) return;
    void this.#router.navigate(['/quizzes'], { queryParams: next === 'shared' ? { tab: next } : {} });
  }

  protected create(): void {
    void this.#router.navigate(['/quizzes', 'new']);
  }
}
