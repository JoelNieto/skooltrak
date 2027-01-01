import { EditorViewer, Formats, Icon, UiIconName } from '#/ui';
import { booleanAttribute, Component, computed, inject, input } from '@angular/core';
import { cleanRichText, QuizQuestionKind } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { optionLabel, RICH_TEXT_CLASS } from './quiz-paper';

/** A question of a handed-in quiz, with the answer key. Never for a quiz being taken: see `quiz-paper`. */
export interface GradedQuestion {
  id: string;
  number: number;
  type: QuizQuestionKind;
  /** Text with format. */
  text: string;
  points: number;
  /** Null while a written answer waits to be graded. */
  earned: number | null;
  optionIds: readonly string[];
  answerText: string | null;
  /** The teacher's comment. */
  comment?: string | null;
  /** Of an attempt that a later one replaced: what wasn't graded won't be. */
  ungradable?: boolean;
  options: readonly { id: string; text: string; isCorrect: boolean }[];
}

type Verdict = 'right' | 'wrong' | 'partial' | 'unanswered' | 'waiting';

const LOOK: Record<Verdict, { icon: UiIconName; class: string }> = {
  right: { icon: 'circle-check', class: 'text-success' },
  wrong: { icon: 'circle-x', class: 'text-error' },
  partial: { icon: 'circle-alert', class: 'text-warning' },
  unanswered: { icon: 'circle-minus', class: 'text-ink-muted' },
  waiting: { icon: 'hourglass', class: 'text-ink-muted' },
};

/** One graded question, to read: the answer given, the right one and the points. */
@Component({
  selector: 'app-quiz-graded-question',
  imports: [EditorViewer, Icon],
  host: { class: 'flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface-1 p-4' },
  template: `
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 class="font-semibold">{{ t('question.number', { number: question().number }) }}</h2>
      <span class="text-sm text-ink-muted" data-testid="graded-points">{{ pointsText() }}</span>
    </div>
    @if (verdict(); as verdict) {
      <p class="flex items-center gap-1 text-sm font-medium" data-testid="graded-verdict">
        <ui-icon [name]="look[verdict].icon" [class]="'text-sm ' + look[verdict].class" />
        {{ verdictText(verdict) }}
      </p>
    }
    @if (text()) {
      <lib-editor-viewer [class]="richText" [innerHTML]="text()" />
    } @else {
      <p class="text-ink-muted">{{ t('paper.noText') }}</p>
    }
    @if (question().type === 'TEXT') {
      @if (written()) {
        <div class="flex flex-col gap-1">
          <p class="text-sm font-semibold">{{ t(own() ? 'graded.yourAnswer' : 'graded.studentAnswer') }}</p>
          <p
            class="rounded-lg border border-line px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]"
            data-testid="graded-written"
          >{{ question().answerText }}</p>
        </div>
      }
    } @else {
      <ul class="flex flex-col gap-2">
        @for (option of options(); track option.id) {
          <li
            class="flex flex-col gap-0.5 rounded-lg border px-3 py-2"
            data-testid="graded-option"
            [class]="option.chosen ? 'border-action bg-action-subtle' : 'border-line'"
          >
            <span class="[overflow-wrap:anywhere]">{{ option.label }}</span>
            @if (option.chosen || option.isCorrect) {
              <span class="flex flex-wrap gap-x-3 text-sm font-medium">
                @if (option.chosen) {
                  <span class="inline-flex items-center gap-1">
                    <ui-icon name="user-check" class="text-sm" />
                    {{ t(own() ? 'graded.yourAnswer' : 'graded.studentAnswer') }}
                  </span>
                }
                @if (option.isCorrect) {
                  <span class="inline-flex items-center gap-1">
                    <ui-icon name="check" class="text-sm text-success" /> {{ t('graded.rightAnswer') }}
                  </span>
                }
              </span>
            }
          </li>
        }
      </ul>
    }
    @if (question().comment; as comment) {
      <div class="flex flex-col gap-1" data-testid="graded-comment">
        <p class="text-sm font-semibold">{{ t(own() ? 'graded.teacherComment' : 'graded.studentComment') }}</p>
        <p class="whitespace-pre-wrap [overflow-wrap:anywhere]">{{ comment }}</p>
      </div>
    }
    <ng-content />
  `,
})
export class QuizGradedQuestion {
  readonly question = input.required<GradedQuestion>();
  /** The reader is the student who answered: "your answer". */
  readonly own = input(false, { transform: booleanAttribute });

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  readonly #formats = inject(Formats);
  protected readonly look = LOOK;
  protected readonly richText = RICH_TEXT_CLASS;

  protected readonly text = computed(() => cleanRichText(this.question().text));
  protected readonly written = computed(() => !!this.question().answerText?.trim());
  protected readonly options = computed(() => {
    const { type, options, optionIds } = this.question();
    return options.map((option) => ({
      ...option,
      label: optionLabel(type, option.text, this.t),
      chosen: optionIds.includes(option.id),
    }));
  });
  protected verdictText(verdict: Verdict): string {
    return this.t(`graded.${verdict}`);
  }

  /** A graded written answer has its points and no verdict. */
  protected readonly verdict = computed((): Verdict | null => {
    const { type, earned, points, optionIds, ungradable } = this.question();
    const waiting = ungradable ? null : 'waiting';
    if (type === 'TEXT') {
      if (!this.written()) return 'unanswered';
      return earned === null ? waiting : null;
    }
    if (!optionIds.length) return 'unanswered';
    if (earned === null) return waiting;
    if (earned >= points) return 'right';
    return earned > 0 ? 'partial' : 'wrong';
  });
  protected readonly pointsText = computed(() => {
    const { earned, points } = this.question();
    const number = (value: number) => this.#formats.current().number(value);
    if (earned !== null) return this.t('graded.points', { earned: number(earned), total: number(points) });
    return this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count: number(points) });
  });
}
