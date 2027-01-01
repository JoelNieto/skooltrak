import { Badge, Button, Card, CardBody, Formats, Icon, Skeleton } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { QuizGradebook } from '@/api-client-dashboard';
import { listOf } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { keptValue } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { columnParams, gradebookUrl, newCells, REASON_TEXT, replacingCells } from './quiz-gradebook-state';

/** ACA-004 FR .18, .19: where the quiz stands with the gradebook, in *Resultados*, for all its groups. */
@Component({
  selector: 'app-quiz-gradebook-card',
  imports: [Badge, Button, Card, CardBody, Icon, RouterLink, Skeleton],
  host: { class: 'block' },
  template: `
    <section uiCard data-testid="results-gradebook">
      <div uiCardBody class="flex flex-col items-start gap-3">
        <h2 class="text-lg font-semibold">{{ t('gradebook.title') }}</h2>
        @if (book(); as book) {
          @if (!book.counts && !book.column) {
            <p class="text-ink-muted">{{ t('gradebook.notCounting') }}</p>
            <button type="button" class="link link-primary min-h-11" (click)="schedule.emit()">
              {{ t('gradebook.mark') }}
            </button>
          } @else {
            @if (book.column; as column) {
              <p class="flex min-w-0 flex-wrap items-center gap-2" data-testid="results-gradebook-column">
                <span class="font-semibold [overflow-wrap:anywhere]">{{ column.title }}</span>
                <span uiBadge [tone]="column.published ? 'success' : 'neutral'">
                  {{ t(column.published ? 'gradebook.published' : 'gradebook.draft') }}
                </span>
              </p>
              <a
                class="link link-primary inline-flex min-h-11 items-center"
                routerLink="/teacher/gradebook"
                [queryParams]="columnParams(courseId(), column)"
              >
                {{ t('gradebook.view') }}
              </a>
            }
            @if (upToDate()) {
              <p class="flex items-center gap-2">
                <ui-icon name="circle-check" class="text-base text-success" /> {{ t('gradebook.upToDate') }}
              </p>
            } @else if (!book.canSend) {
              <div class="flex flex-col gap-1">
                <p class="font-semibold">{{ t('gradebook.why') }}</p>
                <ul class="list-disc pl-5">
                  @for (reason of book.reasons; track reason) {
                    <li>{{ t(reasonText[reason]) }}</li>
                  }
                </ul>
              </div>
              @if (toSchedule()) {
                <button type="button" class="link link-primary min-h-11" (click)="schedule.emit()">
                  {{ t('results.goSchedule') }}
                </button>
              }
            } @else {
              <p data-testid="results-gradebook-pending">{{ pending() }}</p>
              @if (!book.column && missing()) {
                <p class="text-sm text-ink-muted [overflow-wrap:anywhere]">
                  {{ t('gradebook.missing', { groups: missing() }) }}
                </p>
              }
              <a
                uiButton
                class="min-h-11"
                [variant]="secondary() ? 'secondary' : 'primary'"
                [routerLink]="['/quizzes', quizId(), 'gradebook']"
              >
                {{ t(book.column ? 'gradebook.sendAgain' : 'gradebook.send') }}
              </a>
            }
          }
        } @else if (resource.error()) {
          <div class="flex flex-col items-start gap-3" role="alert">
            <p class="font-semibold">{{ loadError() }}</p>
            <button uiButton type="button" class="min-h-11" (click)="resource.reload()">
              <ui-icon name="refresh-cw" class="text-sm" /> {{ t('editor.retry') }}
            </button>
          </div>
        } @else {
          <div class="w-full" role="status">
            <span class="sr-only">{{ t('gradebook.loading') }}</span>
            <span uiSkeleton class="h-10 w-full"></span>
          </div>
        }
      </div>
    </section>
  `,
})
export class QuizGradebookCard {
  readonly quizId = input.required<string>();
  readonly courseId = input.required<string>();
  /** Grading or publishing, above, is what the page asks for first. */
  readonly secondary = input(false);
  /** A new number reads it again: the card above published or took back. */
  readonly version = input(0);

  /** To the *Programación* tab. */
  readonly schedule = output<void>();

  readonly #formats = inject(Formats);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly reasonText = REASON_TEXT;
  protected readonly columnParams = columnParams;

  protected readonly resource = httpResource<QuizGradebook>(() => {
    this.version();
    return { url: gradebookUrl(this.quizId()) };
  });
  protected readonly book = keptValue(this.resource, this.quizId);
  protected readonly loadError = loadErrorText(
    () => this.resource.error(),
    this.#i18n.language,
    () => this.t('gradebook.loadFailed'),
  );

  /** With a column and every score in it as it is. */
  protected readonly upToDate = computed(() => {
    const book = this.book();
    return !!book?.column && !!book.cells.length && book.cells.every((c) => c.change === 'SAME');
  });
  protected readonly toSchedule = computed(
    () => !!this.book()?.reasons.some((r) => r === 'NO_CATEGORY' || r === 'NO_PERIOD'),
  );
  protected readonly pending = computed(() => {
    const book = this.book();
    if (!book) return '';
    const number = (value: number) => this.#formats.current().number(value);
    const added = newCells(book).length;
    if (!book.column) {
      return this.t(added === 1 ? 'gradebook.oneReady' : 'gradebook.manyReady', { count: number(added) });
    }
    const changed = replacingCells(book).length;
    return [
      added && this.t(added === 1 ? 'gradebook.oneNew' : 'gradebook.manyNew', { count: number(added) }),
      changed && this.t(changed === 1 ? 'gradebook.oneChange' : 'gradebook.manyChange', { count: number(changed) }),
    ]
      .filter(Boolean)
      .join(' · ');
  });
  protected readonly missing = computed(() => {
    const names = this.book()?.groups.filter((g) => !g.published).map((g) => g.name) ?? [];
    return names.length ? listOf(names, this.#formats.current().locale) : '';
  });
}
