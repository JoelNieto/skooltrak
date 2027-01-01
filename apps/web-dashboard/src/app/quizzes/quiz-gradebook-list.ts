import { Card, CardBody, Formats, UiCheckbox } from '#/ui';
import { Component, computed, inject, input, output } from '@angular/core';
import type { QuizGradebookCell } from '@/api-client-dashboard';
import { oneDecimal } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { currentText } from './quiz-gradebook-state';
import { scoreText } from './quiz-score';

/** One list of the grades to be sent, each with its checkbox and one to choose them all. */
@Component({
  selector: 'app-quiz-gradebook-list',
  imports: [Card, CardBody, UiCheckbox],
  host: { class: 'block' },
  template: `
    <section uiCard>
      <div uiCardBody class="flex flex-col gap-2">
        <h2 class="text-lg font-semibold">{{ heading() }}</h2>
        @if (hint()) {
          <p class="text-sm text-ink-muted">{{ hint() }}</p>
        }
        <label class="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line font-semibold">
          <input
            type="checkbox"
            uiCheckbox
            class="shrink-0"
            data-field="all"
            [checked]="count() === cells().length"
            [indeterminate]="count() > 0 && count() < cells().length"
            [disabled]="disabled()"
            (change)="toggleAll($event)"
          />
          {{ allLabel() }}
        </label>
        <ul class="flex flex-col divide-y divide-line">
          @for (row of rows(); track row.studentId) {
            <li data-testid="quiz-gradebook-row">
              <label class="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                <input
                  type="checkbox"
                  uiCheckbox
                  class="shrink-0"
                  [checked]="chosen().has(row.studentId)"
                  [disabled]="disabled()"
                  (change)="toggleOne(row.studentId, $event)"
                />
                <span class="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span class="font-medium [overflow-wrap:anywhere]">{{ row.name }}</span>
                    <span class="text-sm text-ink-muted [overflow-wrap:anywhere]">{{ row.group }}</span>
                  </span>
                  <span class="text-sm text-ink-muted tabular-nums">{{ row.points }}</span>
                  <span class="font-semibold tabular-nums">
                    <span aria-hidden="true">{{ row.from }} → {{ row.to }}</span>
                    <span class="sr-only">{{ t('gradebook.change', { from: row.from, to: row.to }) }}</span>
                  </span>
                </span>
              </label>
            </li>
          }
        </ul>
      </div>
    </section>
  `,
})
export class QuizGradebookList {
  readonly heading = input.required<string>();
  readonly allLabel = input.required<string>();
  readonly hint = input('');
  readonly cells = input.required<QuizGradebookCell[]>();
  readonly chosen = input.required<ReadonlySet<string>>();
  readonly groups = input.required<ReadonlyMap<string, string>>();
  readonly totalPoints = input.required<number>();
  readonly disabled = input(false);

  /** The students whose box changed, and how it is now. */
  readonly choose = output<{ ids: string[]; on: boolean }>();

  readonly #formats = inject(Formats);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);

  protected readonly count = computed(() => this.cells().filter((c) => this.chosen().has(c.studentId)).length);
  protected readonly rows = computed(() => {
    const formats = this.#formats.current();
    const words = { noGrade: this.t('gradebook.noGrade'), excused: this.t('gradebook.excused') };
    return this.cells().map((cell) => ({
      studentId: cell.studentId,
      name: `${cell.firstName} ${cell.fatherName}`,
      group: this.groups().get(cell.classGroupId) ?? '',
      points: scoreText(formats, cell.points, this.totalPoints()),
      from: currentText(formats, cell.current, words),
      to: oneDecimal(formats, cell.grade),
    }));
  });

  protected toggleOne(id: string, event: Event): void {
    this.choose.emit({ ids: [id], on: (event.target as HTMLInputElement).checked });
  }

  protected toggleAll(event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.choose.emit({ ids: this.cells().map((c) => c.studentId), on });
  }
}
