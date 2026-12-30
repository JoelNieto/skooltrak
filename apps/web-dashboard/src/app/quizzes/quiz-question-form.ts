import { Button, Icon, TextEditor, UiCheckbox, UiField, UiInput, UiRadio, UiSelect } from '#/ui';
import { afterNextRender, Component, effect, ElementRef, inject, Injector, input, output, viewChild } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import { QUIZ_LIMITS, QUIZ_QUESTION_TYPES, QuizQuestionIssue, QuizQuestionKind } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { addOption, changeType, markCorrect, QuestionDraft, removeOption } from './quiz-editor-state';

/** The one question that is open in the editor. */
@Component({
  selector: 'app-quiz-question-form',
  imports: [Button, FormField, Icon, TextEditor, UiCheckbox, UiField, UiInput, UiRadio, UiSelect],
  host: { class: 'flex flex-col gap-4' },
  template: `
    @let value = field()().value();
    @if (issues().length) {
      <ul class="list-disc pl-5 text-sm text-warning" data-testid="question-issues">
        @for (issue of issues(); track issue) {
          <li>{{ issueText(issue) }}</li>
        }
      </ul>
    }
    <div class="grid gap-4 sm:grid-cols-[1fr_10rem]">
      <ui-field [label]="t('question.type')">
        <select uiSelect class="w-full max-sm:h-11" (change)="setType($event)">
          @for (type of types; track type) {
            <option [value]="type" [selected]="type === value.type">{{ typeText(type) }}</option>
          }
        </select>
      </ui-field>
      <ui-field [label]="t('question.points')" [field]="field().points">
        <input
          uiInput
          class="w-full max-sm:h-11"
          type="number"
          step="0.5"
          inputmode="decimal"
          [attr.data-field]="'points-' + value.key"
          [formField]="field().points"
        />
      </ui-field>
    </div>
    <div class="flex flex-col gap-1.5">
      <span class="ui-field-label text-sm font-semibold text-ink-strong">{{ t('question.text') }}</span>
      <lib-text-editor [formField]="field().question" [bordered]="true" />
    </div>

    @switch (value.type) {
      @case ('TEXT') {
        <p class="text-sm text-ink-muted">{{ t('question.written') }}</p>
      }
      @default {
        <fieldset class="flex min-w-0 flex-col gap-2">
          <legend class="text-sm font-semibold text-ink-strong">{{ t('question.options') }}</legend>
          <p class="text-sm text-ink-muted">
            {{ value.type === 'MULTIPLE_CHOICE' ? t('question.pickMany') : t('question.pickOne') }}
          </p>
          @for (option of value.options; track option.key; let i = $index; let last = $last) {
            <div class="flex items-start gap-1">
              @if (value.type === 'TRUE_FALSE') {
                <label class="flex min-h-11 flex-1 cursor-pointer items-center gap-2">
                  <span class="flex size-11 shrink-0 items-center justify-center">
                    <input
                      type="radio"
                      uiRadio
                      [name]="'quiz-correct-' + value.key"
                      [checked]="option.isCorrect"
                      (change)="mark(option.key, $event)"
                    />
                  </span>
                  <span>{{ option.option === 'TRUE' ? t('question.true') : t('question.false') }}</span>
                </label>
              } @else {
                @if (value.type === 'MULTIPLE_CHOICE') {
                  <label class="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      uiCheckbox
                      [checked]="option.isCorrect"
                      [attr.aria-label]="t('question.markCorrect', { number: i + 1 })"
                      (change)="mark(option.key, $event)"
                    />
                  </label>
                } @else {
                  <label class="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="radio"
                      uiRadio
                      [name]="'quiz-correct-' + value.key"
                      [checked]="option.isCorrect"
                      [attr.aria-label]="t('question.markCorrect', { number: i + 1 })"
                      (change)="mark(option.key, $event)"
                    />
                  </label>
                }
                <ui-field class="min-w-0 flex-1" [field]="field().options[i].option">
                  <input
                    uiInput
                    type="text"
                    class="w-full max-sm:h-11"
                    [attr.data-field]="'option-' + option.key"
                    [attr.aria-label]="t('question.option', { number: i + 1 })"
                    [formField]="field().options[i].option"
                    (keydown.enter)="onEnter($event, last)"
                  />
                </ui-field>
                <button
                  uiButton
                  variant="ghost"
                  iconOnly
                  type="button"
                  class="size-11 shrink-0"
                  [attr.aria-label]="t('question.removeOption', { number: i + 1 })"
                  (click)="dropOption(option.key, i)"
                >
                  <ui-icon name="x" />
                </button>
              }
            </div>
          }
          @if (value.type !== 'TRUE_FALSE') {
            @if (value.options.length < limits.options) {
              <button uiButton variant="ghost" type="button" class="self-start max-sm:min-h-11" data-add-option (click)="newOption()">
                <ui-icon name="plus" /> {{ t('question.addOption') }}
              </button>
            } @else {
              <p class="text-sm text-ink-muted">{{ t('question.optionLimit', { max: limits.options }) }}</p>
            }
          }
        </fieldset>
      }
    }

    <button uiButton variant="danger" size="sm" type="button" class="self-end max-sm:min-h-11" (click)="remove.emit()">
      <ui-icon name="trash-2" /> {{ t('question.remove') }}
    </button>
  `,
})
export class QuizQuestionForm {
  readonly field = input.required<FieldTree<QuestionDraft>>();
  readonly number = input.required<number>();
  /** What is missing, once the question has been left or saved. */
  readonly issues = input<readonly QuizQuestionIssue[]>([]);
  readonly edit = output<(question: QuestionDraft) => QuestionDraft>();
  readonly remove = output<void>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly types = QUIZ_QUESTION_TYPES;
  protected readonly limits = QUIZ_LIMITS;

  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);
  private readonly textEditor = viewChild.required(TextEditor);

  constructor() {
    // `lib-text-editor` takes no label: the editable element gets its name here.
    effect(() => {
      const label = this.t('question.textOf', { number: this.number() });
      const element = this.textEditor().editor.view.dom;
      element.setAttribute('role', 'textbox');
      element.setAttribute('aria-multiline', 'true');
      element.setAttribute('aria-label', label);
    });
  }

  protected typeText(type: QuizQuestionKind): string {
    return this.t(`type.${type}`);
  }

  protected issueText(issue: QuizQuestionIssue): string {
    return this.t(`issue.${issue}`);
  }

  focusText(): void {
    this.textEditor().editor.commands.focus();
  }

  protected setType(event: Event): void {
    const type = (event.target as HTMLSelectElement).value as QuizQuestionKind;
    this.edit.emit((q) => changeType(q, type));
  }

  protected mark(key: string, event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    this.edit.emit((q) => markCorrect(q, key, checked));
  }

  protected newOption(): void {
    this.edit.emit(addOption);
    this.#focusOption(this.field()().value().options.length - 1);
  }

  protected dropOption(key: string, index: number): void {
    this.edit.emit((q) => removeOption(q, key));
    this.#focusOption(Math.max(0, index - 1));
  }

  protected onEnter(event: Event, last: boolean): void {
    event.preventDefault();
    if (last && this.field()().value().options.length < QUIZ_LIMITS.options) this.newOption();
  }

  /** Once drawn, the option at `index`; with no options left, the button that adds one. */
  #focusOption(index: number): void {
    afterNextRender(
      () => {
        const host = this.#host.nativeElement;
        const inputs = host.querySelectorAll<HTMLInputElement>('input[data-field^="option-"]');
        (inputs[index] ?? host.querySelector<HTMLElement>('[data-add-option]'))?.focus();
      },
      { injector: this.#injector },
    );
  }
}
