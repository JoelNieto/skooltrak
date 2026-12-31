import { EditorViewer, Formats, UiCheckbox, UiInput, UiRadio } from '#/ui';
import { Component, inject, input, model } from '@angular/core';
import { cleanRichText, QuizQuestionKind } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

export interface PaperOption {
  key: string;
  text: string;
  /** The answer key never reaches the paper. */
  isCorrect?: never;
}

/** A question as a student gets it. */
export interface PaperQuestion {
  key: string;
  number: number;
  type: QuizQuestionKind;
  /** Text with format. */
  text: string;
  points: number | null;
  options: readonly PaperOption[];
}

export interface PaperAnswer {
  /** The keys of the chosen options. */
  chosen: readonly string[];
  written: string;
}

/** The answers by the key of their question. */
export type PaperAnswers = Readonly<Record<string, PaperAnswer>>;

/** How a text with format reads for a student: wide tables scroll and long words wrap. */
export const RICH_TEXT_CLASS =
  'type-body block min-w-0 [overflow-wrap:anywhere] [&_pre]:overflow-x-auto [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:[overflow-wrap:normal] [&_td]:border [&_td]:border-line [&_td]:px-2 [&_th]:border [&_th]:border-line [&_th]:px-2';

const NO_ANSWER: PaperAnswer = { chosen: [], written: '' };

/** The questions of a quiz as a student reads and answers them. */
@Component({
  selector: 'app-quiz-paper',
  imports: [EditorViewer, UiCheckbox, UiInput, UiRadio],
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-4' },
  template: `
    @for (question of questions(); track question.key) {
      <fieldset
        class="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface-1 p-4"
        data-testid="paper-question"
        [attr.aria-labelledby]="
          'paper-head-' + question.key + ' paper-points-' + question.key + ' paper-text-' + question.key
        "
      >
        <div class="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 class="font-semibold" [id]="'paper-head-' + question.key">
            {{ t('question.number', { number: question.number }) }}
          </h2>
          <span class="text-sm text-ink-muted" [id]="'paper-points-' + question.key">{{ pointsText(question.points) }}</span>
        </div>
        <div class="min-w-0" [id]="'paper-text-' + question.key">
          @if (question.text) {
            <lib-editor-viewer
              [class]="richText"
              [innerHTML]="clean(question.text)"
            />
          } @else {
            <p class="text-ink-muted">{{ t('paper.noText') }}</p>
          }
        </div>

        @if (question.type === 'TEXT') {
          <textarea
            uiInput
            rows="4"
            class="w-full"
            [attr.aria-label]="t('paper.answerTo', { number: question.number })"
            [value]="answerOf(question.key).written"
            (input)="write(question.key, $event)"
          ></textarea>
        } @else {
          @if (question.type === 'MULTIPLE_CHOICE') {
            <p class="text-sm text-ink-muted">{{ t('paper.many') }}</p>
          }
          <div class="flex flex-col gap-2">
            @for (option of question.options; track option.key) {
              <label
                [for]="'paper-option-' + option.key"
                class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line-control px-3 py-2 hover:bg-surface-0 has-checked:border-action has-checked:bg-action-subtle"
              >
                @if (question.type === 'MULTIPLE_CHOICE') {
                  <input
                    type="checkbox"
                    uiCheckbox
                    class="shrink-0"
                    [id]="'paper-option-' + option.key"
                    [checked]="answerOf(question.key).chosen.includes(option.key)"
                    (change)="toggle(question.key, option.key, $event)"
                  />
                } @else {
                  <!-- A radio of an unanswered group is :indeterminate, which the theme leaves in the action colour. -->
                  <input
                    type="radio"
                    uiRadio
                    class="shrink-0 not-checked:[--input-color:var(--ui-line-control)]!"
                    [id]="'paper-option-' + option.key"
                    [name]="'paper-' + question.key"
                    [checked]="answerOf(question.key).chosen.includes(option.key)"
                    (change)="choose(question.key, option.key)"
                  />
                }
                <span class="min-w-0 [overflow-wrap:anywhere]" [class.text-ink-muted]="!option.text">
                  {{ optionText(question.type, option.text) }}
                </span>
              </label>
            }
          </div>
        }
      </fieldset>
    }
  `,
})
export class QuizPaper {
  readonly questions = input.required<readonly PaperQuestion[]>();
  readonly answers = model<PaperAnswers>({});

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #formats = inject(Formats);
  protected readonly clean = cleanRichText;
  protected readonly richText = RICH_TEXT_CLASS;

  protected pointsText(points: number | null): string {
    if (points === null) return this.t('count.noPoints');
    const count = this.#formats.current().number(points);
    return this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count });
  }

  /** True or false is stored as two fixed words, written in the reader's language. */
  protected optionText(type: QuizQuestionKind, text: string): string {
    if (type === 'TRUE_FALSE' && text === 'TRUE') return this.t('question.true');
    if (type === 'TRUE_FALSE' && text === 'FALSE') return this.t('question.false');
    return text || this.t('paper.emptyOption');
  }

  protected answerOf(key: string): PaperAnswer {
    return this.answers()[key] ?? NO_ANSWER;
  }

  protected choose(question: string, option: string): void {
    this.#answer(question, { chosen: [option] });
  }

  protected toggle(question: string, option: string, event: Event): void {
    const others = this.answerOf(question).chosen.filter((key) => key !== option);
    const { checked } = event.target as HTMLInputElement;
    this.#answer(question, { chosen: checked ? [...others, option] : others });
  }

  protected write(question: string, event: Event): void {
    this.#answer(question, { written: (event.target as HTMLTextAreaElement).value });
  }

  #answer(question: string, change: Partial<PaperAnswer>): void {
    this.answers.update((all) => ({ ...all, [question]: { ...this.answerOf(question), ...change } }));
  }
}
