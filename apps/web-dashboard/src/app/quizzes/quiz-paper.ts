import { Button, EditorViewer, Formats, Icon, UiCheckbox, UiInput, UiRadio } from '#/ui';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
} from '@angular/core';
import { cleanRichText, QUIZ_LIMITS, QuizQuestionKind } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { isAnswered } from './student-quiz-state';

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

/** True or false is stored as two fixed words, written in the reader's language. */
export function optionLabel(
  type: QuizQuestionKind,
  text: string,
  t: (key: 'question.true' | 'question.false' | 'paper.emptyOption') => string,
): string {
  if (type === 'TRUE_FALSE' && text === 'TRUE') return t('question.true');
  if (type === 'TRUE_FALSE' && text === 'FALSE') return t('question.false');
  return text || t('paper.emptyOption');
}

const NO_ANSWER: PaperAnswer = { chosen: [], written: '' };

/** From here on a written answer says how much room is left. */
const NEAR_LIMIT = QUIZ_LIMITS.answerLength - 500;

/** The questions of a quiz as a student reads and answers them. */
@Component({
  selector: 'app-quiz-paper',
  imports: [Button, EditorViewer, Icon, UiCheckbox, UiInput, UiRadio],
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-4' },
  template: `
    @if (oneAtATime() && questions().length) {
      <nav [attr.aria-label]="t('paper.jump')" data-testid="paper-strip">
        <!-- One row that scrolls inside itself, however many questions there are. -->
        <ol class="flex gap-2 overflow-x-auto p-1">
          @for (question of questions(); track question.key) {
            <li class="shrink-0">
              <button
                type="button"
                class="flex size-11 cursor-pointer flex-col items-center justify-center rounded-lg border text-sm font-medium aria-[current]:ring-2 aria-[current]:ring-action"
                [class]="answered(question.key) ? 'border-action bg-action-subtle' : 'border-line-control bg-surface-1'"
                [id]="'paper-jump-' + question.key"
                [attr.aria-current]="question.key === shownKey() ? 'step' : null"
                [attr.aria-label]="
                  t(answered(question.key) ? 'paper.answered' : 'paper.unanswered', { number: question.number })
                "
                (click)="goTo(question.key)"
              >
                <span class="leading-none">{{ question.number }}</span>
                @if (answered(question.key)) {
                  <ui-icon name="check" class="text-xs" />
                }
              </button>
            </li>
          }
        </ol>
      </nav>
    }
    @for (question of shown(); track question.key) {
      <fieldset
        class="flex min-w-0 scroll-mt-40 flex-col gap-3 rounded-xl border border-line bg-surface-1 p-4"
        data-testid="paper-question"
        tabindex="-1"
        [id]="'paper-question-' + question.key"
        [disabled]="disabled()"
        [attr.aria-labelledby]="
          'paper-head-' + question.key + ' paper-points-' + question.key + ' paper-text-' + question.key
        "
      >
        <div class="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 class="font-semibold" [id]="'paper-head-' + question.key">
            {{
              oneAtATime()
                ? t('paper.numberOf', { number: question.number, total: questions().length })
                : t('question.number', { number: question.number })
            }}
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
        @if (markUnanswered() && !answered(question.key)) {
          <p class="flex items-center gap-1 text-sm font-medium text-warning" data-testid="paper-unanswered">
            <ui-icon name="circle-alert" /> {{ t('paper.noAnswer') }}
          </p>
        }

        @if (question.type === 'TEXT') {
          <textarea
            uiInput
            rows="4"
            class="w-full"
            [attr.aria-label]="t('paper.answerTo', { number: question.number })"
            [maxLength]="maxLength"
            [attr.aria-describedby]="nearLimit(question.key) ? 'paper-limit-' + question.key : null"
            [value]="answerOf(question.key).written"
            (input)="write(question.key, $event)"
            (blur)="left.emit(question.key)"
          ></textarea>
          @if (nearLimit(question.key)) {
            <p class="text-sm text-ink-muted" [id]="'paper-limit-' + question.key">{{ limitText(question.key) }}</p>
          }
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
          @if (question.type !== 'MULTIPLE_CHOICE' && answered(question.key)) {
            <button uiButton variant="ghost" type="button" class="min-h-11 self-start" (click)="clear(question.key)">
              {{ t('paper.clear') }}
            </button>
          }
        }
        @if (errors()[question.key]; as error) {
          <p class="text-sm font-medium text-error" role="alert">{{ error }}</p>
        }
      </fieldset>
    }
    @if (oneAtATime() && questions().length) {
      <div class="flex justify-between gap-3">
        <button uiButton type="button" class="min-h-11" [disabled]="position() === 0" (click)="step(-1)">
          <ui-icon name="arrow-left" /> {{ t('paper.previous') }}
        </button>
        <button
          uiButton
          type="button"
          class="min-h-11"
          [disabled]="position() === questions().length - 1"
          (click)="step(1)"
        >
          {{ t('paper.next') }} <ui-icon name="arrow-right" />
        </button>
      </div>
    }
  `,
})
export class QuizPaper {
  readonly questions = input.required<readonly PaperQuestion[]>();
  readonly answers = model<PaperAnswers>({});
  /** FR-ACA-004.23: one question, with the way to the others. */
  readonly oneAtATime = input(false);
  /** The question shown one at a time; the first until one is chosen. */
  readonly current = model('');
  readonly disabled = input(false);
  /** Says on each question that it has no answer, once the student has read the summary. */
  readonly markUnanswered = input(false);
  /** What the server said about an answer, by question. */
  readonly errors = input<Readonly<Record<string, string>>>({});
  /** A question's answer changed; `typed` when it is still being written. */
  readonly edited = output<{ key: string; typed: boolean }>();
  /** A written answer lost the focus. */
  readonly left = output<string>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #formats = inject(Formats);
  protected readonly clean = cleanRichText;
  protected readonly richText = RICH_TEXT_CLASS;
  protected readonly maxLength = QUIZ_LIMITS.answerLength;
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);

  protected readonly position = computed(() =>
    Math.max(0, this.questions().findIndex((question) => question.key === this.current())),
  );
  protected readonly shownKey = computed(() => this.questions()[this.position()]?.key);
  protected readonly shown = computed(() =>
    this.oneAtATime() ? this.questions().slice(this.position(), this.position() + 1) : this.questions(),
  );

  /** To a question: shows it when there is one at a time, and takes the focus to it. */
  goTo(key: string): void {
    this.current.set(key);
    afterNextRender(
      () => {
        const host = this.#host.nativeElement;
        const question = host.querySelector<HTMLElement>(`[id="paper-question-${key}"]`);
        question?.focus({ preventScroll: true });
        question?.scrollIntoView?.({ block: 'nearest' });
        // Only the strip moves to its button, never the page sideways.
        const button = host.querySelector<HTMLElement>(`[id="paper-jump-${key}"]`);
        const strip = button?.closest('ol');
        if (button && strip) strip.scrollLeft = button.offsetLeft - strip.offsetLeft - strip.clientWidth / 2;
      },
      { injector: this.#injector },
    );
  }

  protected step(by: 1 | -1): void {
    const next = this.questions()[this.position() + by];
    if (next) this.goTo(next.key);
  }

  protected answered(key: string): boolean {
    return isAnswered(this.answers()[key]);
  }

  protected nearLimit(key: string): boolean {
    return this.answerOf(key).written.length >= NEAR_LIMIT;
  }

  protected limitText(key: string): string {
    const left = QUIZ_LIMITS.answerLength - this.answerOf(key).written.length;
    const number = (value: number) => this.#formats.current().number(value);
    return left > 0
      ? this.t('paper.charsLeft', { count: number(left) })
      : this.t('paper.charsFull', { max: number(QUIZ_LIMITS.answerLength) });
  }

  /** A radio can't be unticked. The button goes with the answer, so the focus returns to the question. */
  protected clear(key: string): void {
    this.#answer(key, { chosen: [] });
    this.goTo(key);
  }

  protected pointsText(points: number | null): string {
    if (points === null) return this.t('count.noPoints');
    const count = this.#formats.current().number(points);
    return this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count });
  }

  protected optionText(type: QuizQuestionKind, text: string): string {
    return optionLabel(type, text, this.t);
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
    this.#answer(question, { written: (event.target as HTMLTextAreaElement).value }, true);
  }

  #answer(question: string, change: Partial<PaperAnswer>, typed = false): void {
    this.answers.update((all) => ({ ...all, [question]: { ...this.answerOf(question), ...change } }));
    this.edited.emit({ key: question, typed });
  }
}
