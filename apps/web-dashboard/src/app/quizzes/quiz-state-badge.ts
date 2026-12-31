import { Badge, BadgeSize, Icon } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import type { QuizDetailState } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { STATE_LOOK } from './quiz-schedule-state';

/** The state of a quiz, or of one group's schedule (BR-ACA-004.1). */
@Component({
  selector: 'app-quiz-state-badge',
  imports: [Badge, Icon],
  template: `<span uiBadge class="gap-1 whitespace-nowrap" [tone]="look().tone" [size]="size()">
    <ui-icon [name]="look().icon" [class]="size() === 'sm' ? 'text-xs' : 'text-sm'" />
    {{ text() }}
  </span>`,
})
export class QuizStateBadge {
  readonly state = input.required<QuizDetailState>();
  readonly size = input<BadgeSize>('md');
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly look = computed(() => STATE_LOOK[this.state()]);
  protected readonly text = computed(() => this.t(`state.${this.state()}`));
}
