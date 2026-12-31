import {
  Button,
  Icon,
  TextEditor,
  UiCheckbox,
  UiField,
  UiInput,
  UiRadio,
  UiRowAction,
  UiRowActions,
  UiSelect,
} from '#/ui';
import { afterNextRender, Component, ElementRef, inject, Injector, input, output, viewChild } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import { QUIZ_LIMITS, QUIZ_QUESTION_TYPES, QuizQuestionIssue, QuizQuestionKind } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { addOption, changeType, markCorrect, moveOption, QuestionDraft, removeOption } from './quiz-editor-state';

/**
 * After a move, the focus stays with what moved: on the button used, on the other one when that one has
 * nothing left to do, and otherwise on the actions menu.
 */
export function focusMoved(row: Element | null, used: 'up' | 'down' | null): void {
  const button = (name: string) => row?.querySelector<HTMLElement>(`[data-move="${name}"]:not(:disabled)`);
  const moved = used && (button(used) ?? button(used === 'up' ? 'down' : 'up'));
  (moved || row?.querySelector<HTMLElement>('ui-row-actions button'))?.focus();
}

/** The one question that is open in the editor. */
@Component({
  selector: 'app-quiz-question-form',
  imports: [Button, FormField, Icon, TextEditor, UiCheckbox, UiField, UiInput, UiRadio, UiRowActions, UiSelect],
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
      <lib-text-editor
        [formField]="field().question"
        [ariaLabel]="t('question.textOf', { number: number() })"
        [bordered]="true"
      />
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
            <div class="flex scroll-mt-20 items-start gap-1" [attr.data-option]="option.key">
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
                  class="size-11 shrink-0 max-sm:hidden disabled:opacity-40"
                  data-move="up"
                  [disabled]="i === 0"
                  [attr.aria-label]="t('question.moveOptionUp', { number: i + 1 })"
                  (click)="shift(option.key, i, i - 1, 'up')"
                >
                  <ui-icon name="arrow-up" />
                </button>
                <button
                  uiButton
                  variant="ghost"
                  iconOnly
                  type="button"
                  class="size-11 shrink-0 max-sm:hidden disabled:opacity-40"
                  data-move="down"
                  [disabled]="last"
                  [attr.aria-label]="t('question.moveOptionDown', { number: i + 1 })"
                  (click)="shift(option.key, i, i + 1, 'down')"
                >
                  <ui-icon name="arrow-down" />
                </button>
                <button
                  uiButton
                  variant="ghost"
                  iconOnly
                  type="button"
                  class="size-11 shrink-0 max-sm:hidden"
                  [attr.aria-label]="t('question.removeOption', { number: i + 1 })"
                  (click)="dropOption(option.key, i)"
                >
                  <ui-icon name="x" />
                </button>
                <!-- Hidden by the wrapper: the component's own display wins over a utility on it. -->
                <div class="shrink-0 sm:hidden">
                  <ui-row-actions
                    class="[&_button]:size-11"
                    [actions]="optionActions(i, last)"
                    [label]="t('question.optionActions', { number: i + 1 })"
                    (action)="onOptionAction($event, option.key, i)"
                  />
                </div>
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
  `,
})
export class QuizQuestionForm {
  readonly field = input.required<FieldTree<QuestionDraft>>();
  readonly number = input.required<number>();
  /** What is missing, once the question has been left or saved. */
  readonly issues = input<readonly QuizQuestionIssue[]>([]);
  readonly edit = output<(question: QuestionDraft) => QuestionDraft>();
  /** An option went from one place to another; both counted from 1. */
  readonly moved = output<{ number: number; position: number }>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly types = QUIZ_QUESTION_TYPES;
  protected readonly limits = QUIZ_LIMITS;

  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);
  private readonly textEditor = viewChild.required(TextEditor);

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

  protected optionActions(index: number, last: boolean): UiRowAction[] {
    return [
      { id: 'up', label: this.t('question.moveUp'), icon: 'arrow-up', disabled: index === 0 },
      { id: 'down', label: this.t('question.moveDown'), icon: 'arrow-down', disabled: last },
      { id: 'remove', label: this.t('question.removeFromList'), icon: 'x' },
    ];
  }

  protected onOptionAction(action: string, key: string, index: number): void {
    if (action === 'remove') this.dropOption(key, index);
    else this.shift(key, index, action === 'up' ? index - 1 : index + 1, null);
  }

  protected shift(key: string, from: number, to: number, used: 'up' | 'down' | null): void {
    this.edit.emit((q) => moveOption(q, key, to));
    this.moved.emit({ number: from + 1, position: to + 1 });
    this.#afterRender(() => {
      const row = this.#host.nativeElement.querySelector(`[data-option="${key}"]`);
      row?.scrollIntoView?.({ block: 'nearest' });
      focusMoved(row, used);
    });
  }

  protected onEnter(event: Event, last: boolean): void {
    event.preventDefault();
    if (last && this.field()().value().options.length < QUIZ_LIMITS.options) this.newOption();
  }

  /** Once drawn, the option at `index`; with no options left, the button that adds one. */
  #focusOption(index: number): void {
    this.#afterRender(() => {
      const host = this.#host.nativeElement;
      const inputs = host.querySelectorAll<HTMLInputElement>('input[data-field^="option-"]');
      (inputs[index] ?? host.querySelector<HTMLElement>('[data-add-option]'))?.focus();
    });
  }

  #afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.#injector });
  }
}
