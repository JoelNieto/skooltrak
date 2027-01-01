import { Badge, Formats, Icon } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import type { StudentQuizItem } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { scoreText } from './quiz-score';

/** On a student's list and home: that a quiz has times of their own, or can be taken again (FR .22). */
@Component({
  selector: 'app-student-quiz-own',
  imports: [Badge, Icon],
  host: { class: 'flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden' },
  template: `
    @if (badge(); as badge) {
      <span uiBadge size="sm" tone="info" class="gap-1" data-testid="student-quiz-own">
        <ui-icon [name]="badge.icon" class="text-xs" /> {{ t(badge.text) }}
      </span>
    }
    @if (previous()) {
      <span class="text-sm">{{ previous() }}</span>
    }
  `,
})
export class StudentQuizOwn {
  readonly quiz = input.required<StudentQuizItem>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #formats = inject(Formats);

  protected readonly badge = computed(() => {
    const { newChance, extended, status } = this.quiz();
    if (newChance) return { icon: 'refresh-cw', text: 'student.newChance' } as const;
    // Once it is over, their own times say nothing to do.
    const ahead = status === 'OPEN' || status === 'IN_PROGRESS' || status === 'UPCOMING';
    return extended && ahead ? ({ icon: 'clock', text: 'student.extended' } as const) : null;
  });
  protected readonly previous = computed(() => {
    const { previousScore, totalPoints } = this.quiz();
    if (typeof previousScore !== 'number') return '';
    const score = scoreText(this.#formats.current(), previousScore, totalPoints);
    return this.t('student.previousScore', { score });
  });
}
