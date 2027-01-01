import { Button, Icon } from '#/ui';
import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { quizQuery, QuizTable } from './quiz-table';

/** FR-ACA-004.20: the Quizzes tab of a course. */
@Component({
  selector: 'app-course-quizzes',
  imports: [Button, Icon, QuizTable, RouterLink],
  host: { class: 'flex flex-col gap-4' },
  template: `
    <div class="flex justify-end">
      <a
        uiButton
        variant="primary"
        class="max-sm:min-h-11"
        routerLink="/quizzes/new"
        [queryParams]="{ course: courseId() }"
      >
        <ui-icon name="plus" />
        {{ t('newQuiz') }}
      </a>
    </div>
    <app-quiz-table [query]="query" [courseId]="courseId()" />
  `,
})
export class CourseQuizzes {
  readonly courseId = input.required<string>();
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly query = quizQuery({ inAddress: false });
}
