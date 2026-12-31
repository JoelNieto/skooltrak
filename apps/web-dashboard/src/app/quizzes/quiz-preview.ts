import { Alert, Button, EditorViewer, Icon } from '#/ui';
import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { PaperAnswers, PaperQuestion, QuizPaper, RICH_TEXT_CLASS } from './quiz-paper';

/** FR-ACA-004.4: the quiz as a student will see it. What is answered here lives only while it is shown. */
@Component({
  selector: 'app-quiz-preview',
  imports: [Alert, Button, EditorViewer, Icon, QuizPaper],
  host: { class: 'mx-auto mt-3 flex w-full max-w-3xl flex-col gap-4' },
  template: `
    <div uiAlert tone="info" class="flex flex-col items-start gap-2">
      <p>{{ t('preview.banner') }}</p>
      <button uiButton type="button" class="bg-surface-1 max-sm:min-h-11" (click)="back.emit()">
        <ui-icon name="arrow-left" /> {{ t('preview.back') }}
      </button>
    </div>
    <div class="flex min-w-0 flex-col gap-1">
      <h1 #heading tabindex="-1" class="text-2xl font-semibold [overflow-wrap:anywhere]">{{ quizTitle() }}</h1>
      <p class="text-ink-muted [overflow-wrap:anywhere]">{{ course() }}</p>
    </div>
    @if (instructions()) {
      <lib-editor-viewer
        [class]="richText"
        data-testid="preview-instructions"
        [innerHTML]="instructions()"
      />
    }
    <p class="text-sm font-medium" data-testid="preview-totals">{{ totals() }}</p>
    @if (questions().length) {
      <app-quiz-paper [questions]="questions()" [oneAtATime]="oneAtATime()" [(answers)]="answers" />
    } @else {
      <p class="text-ink-muted">{{ t('editor.noQuestions') }}</p>
    }
  `,
})
export class QuizPreview {
  readonly quizTitle = input.required<string>();
  readonly course = input('');
  /** Already clean; '' when there are none. */
  readonly instructions = input('');
  readonly totals = input.required<string>();
  readonly questions = input.required<readonly PaperQuestion[]>();
  readonly oneAtATime = input(false);
  readonly back = output<void>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly richText = RICH_TEXT_CLASS;
  protected readonly answers = signal<PaperAnswers>({});
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  focus(): void {
    this.heading().nativeElement.focus({ preventScroll: true });
  }
}
