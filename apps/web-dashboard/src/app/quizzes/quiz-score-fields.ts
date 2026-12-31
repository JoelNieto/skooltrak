import { Alert, Button, Formats, UiField, UiInput } from '#/ui';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { QUIZ_LIMITS } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import type { ScoreEditor } from './quiz-score-editor';

/** From here on the comment says how much room is left. */
const NEAR_LIMIT = QUIZ_LIMITS.commentLength - 100;

/** The fields of one answer's grade. Inside a `<form>`, so that Enter in the points saves. */
@Component({
  selector: 'app-quiz-score-fields',
  imports: [Alert, Button, FormField, UiField, UiInput],
  host: { class: 'flex flex-col gap-3' },
  template: `
    @let fields = editor().fields;
    <div class="flex items-start gap-2">
      <ui-field
        class="w-40"
        [label]="t('score.points', { max: number(editor().max()) })"
        [field]="fields.points"
        required
      >
        <input
          uiInput
          type="text"
          inputmode="decimal"
          autocomplete="off"
          class="w-full max-sm:h-11"
          data-field="points"
          [formField]="fields.points"
        />
      </ui-field>
      <!-- Level with the input, under its label. -->
      <button uiButton type="button" class="mt-[1.625rem] max-sm:min-h-11" (click)="editor().giveAll()">
        {{ t('score.all') }}
      </button>
    </div>
    <ui-field [label]="t('score.comment')" [field]="fields.comment" [hint]="hint()" optional>
      <textarea uiInput rows="3" class="w-full" data-field="comment" [formField]="fields.comment"></textarea>
    </ui-field>
    @if (editor().askReason()) {
      <ui-field [label]="t('score.reason')" [field]="fields.reason" [hint]="t('score.reasonHint')" required>
        <input uiInput type="text" class="w-full max-sm:h-11" data-field="reason" [formField]="fields.reason" />
      </ui-field>
    }
    @if (editor().changed(); as message) {
      <div uiAlert tone="warning" role="alert" class="[overflow-wrap:anywhere]" data-testid="score-changed">
        {{ message }}
      </div>
    }
    @if (editor().error(); as message) {
      <div uiAlert tone="danger" role="alert" data-testid="score-error">{{ message }}</div>
    }
  `,
})
export class QuizScoreFields {
  readonly editor = input.required<ScoreEditor>();
  /** When the student will read the comment. */
  readonly commentHint = input.required<string>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #formats = inject(Formats);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);

  protected readonly hint = computed(() => {
    const length = this.editor().fields.comment().value().length;
    if (length < NEAR_LIMIT) return this.commentHint();
    const left = QUIZ_LIMITS.commentLength - length;
    return left > 0
      ? this.t('paper.charsLeft', { count: this.number(left) })
      : this.t('paper.charsFull', { max: this.number(QUIZ_LIMITS.commentLength) });
  });

  protected number(value: number): string {
    return this.#formats.current().number(value);
  }

  /** To the first field that stopped the save, once it says why. */
  focusInvalid(): void {
    afterNextRender(() => this.#host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), {
      injector: this.#injector,
    });
  }
}
