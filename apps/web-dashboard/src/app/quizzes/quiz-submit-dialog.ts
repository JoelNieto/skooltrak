import { Button, ModalFooter } from '#/ui';
import { Component, inject, input, output } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

export type QuizSubmitData = {
  answered: number;
  total: number;
  unanswered: { key: string; number: number }[];
};

/** Hand it in, go to a question without an answer, or (`null`) keep answering. */
export type QuizSubmitChoice = { handIn: true } | { key: string } | null;

/** FR-ACA-004.12: what is about to be handed in. */
@Component({
  selector: 'app-quiz-submit-dialog',
  imports: [Button, ModalFooter],
  template: `
    <div class="flex flex-col gap-3">
      <p data-testid="submit-summary">
        {{
          t(data().total === 1 ? 'take.answeredOne' : 'take.answeredMany', {
            count: data().answered,
            total: data().total,
          })
        }}
      </p>
      @if (data().unanswered.length) {
        <p class="font-semibold">{{ t('take.notAnswered') }}</p>
        <ul class="flex flex-wrap gap-2">
          @for (question of data().unanswered; track question.key) {
            <li>
              <button uiButton type="button" class="min-h-11" (click)="closeModal.emit({ key: question.key })">
                {{ t('question.number', { number: question.number }) }}
              </button>
            </li>
          }
        </ul>
      }
      <p>{{ t('take.final') }}</p>
      <div uiModalFooter class="flex flex-wrap justify-end gap-2">
        <button uiButton variant="ghost" type="button" class="min-h-11" (click)="closeModal.emit(null)">
          {{ t('take.keepAnswering') }}
        </button>
        <button uiButton variant="primary" type="button" class="min-h-11" (click)="closeModal.emit({ handIn: true })">
          {{ t('take.handIn') }}
        </button>
      </div>
    </div>
  `,
})
export class QuizSubmitDialog {
  readonly data = input.required<QuizSubmitData>();
  readonly closeModal = output<QuizSubmitChoice>();
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
}
