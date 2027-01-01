import { Breadcrumbs, EmptyState, PageHeader } from '#/ui';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import Auth from '../auth/auth';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { quizQuery, QuizTable } from './quiz-table';
import { StudentQuizzes } from './student-quizzes';

/** FR-ACA-004.1: the quizzes of the courses the person works on. */
@Component({
  selector: 'app-quizzes',
  imports: [Breadcrumbs, EmptyState, PageHeader, QuizTable, StudentQuizzes],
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
        [actionLabel]="t('newQuiz')"
        actionIcon="plus"
        (action)="create()"
      />
      <app-quiz-table [query]="query" />
    }
  `,
})
export default class Quizzes {
  readonly #auth = inject(Auth);
  readonly #router = inject(Router);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);

  protected readonly isStudent = computed(() => this.#auth.isStudent());
  protected readonly canManage = computed(() => this.#auth.hasPermission('MANAGE_QUIZZES'));
  protected readonly query = quizQuery({ inAddress: true });

  protected create(): void {
    void this.#router.navigate(['/quizzes', 'new']);
  }
}
