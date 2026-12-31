import { Button, ModalFooter } from '#/ui';
import { Component, computed, inject, input, OnInit, output, viewChild } from '@angular/core';
import type { QuizGradedAnswer } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { SavedScore, scoreEditor } from './quiz-score-editor';
import { QuizScoreFields } from './quiz-score-fields';

export type QuizScoreData = {
  answer: SavedScore;
  /** What the question is worth. */
  max: number;
  reasonRequired: boolean;
  /** A text of `score`: when the student reads the comment. */
  commentHint: 'score.whenPublished' | 'score.whenClosed' | 'score.never';
  /** The answer as the server has it now. */
  reload: () => Promise<SavedScore | null>;
};

/** FR-ACA-004.16: the points of one answer of an attempt. Closes with what was saved, or `false`. */
@Component({
  selector: 'app-quiz-score-dialog',
  imports: [Button, ModalFooter, QuizScoreFields],
  template: `
    <form class="flex flex-col gap-4" novalidate (submit)="$event.preventDefault(); save()">
      <app-quiz-score-fields [editor]="editor" [commentHint]="t(data().commentHint)" />
      <div uiModalFooter class="flex flex-wrap justify-end gap-2">
        <button uiButton variant="ghost" type="button" class="max-sm:min-h-11" (click)="closeModal.emit(false)">
          {{ t('dialog.cancel') }}
        </button>
        <button uiButton variant="primary" type="submit" class="max-sm:min-h-11" [loading]="editor.busy()">
          {{ t('editor.save') }}
        </button>
      </div>
    </form>
  `,
})
export class QuizScoreDialog implements OnInit {
  readonly data = input.required<QuizScoreData>();
  readonly closeModal = output<QuizGradedAnswer | false>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly editor = scoreEditor({
    max: computed(() => this.data().max),
    reasonRequired: computed(() => this.data().reasonRequired),
  });
  private readonly fields = viewChild.required(QuizScoreFields);

  ngOnInit(): void {
    this.editor.reset(this.data().answer);
  }

  protected async save(): Promise<void> {
    const graded = await this.editor.submit(this.data().reload);
    if (graded === 'invalid') this.fields().focusInvalid();
    else if (graded) this.closeModal.emit(graded);
  }
}
