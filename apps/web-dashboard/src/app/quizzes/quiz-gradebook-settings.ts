import { Alert, Button, Card, CardBody, Icon, Skeleton, Toast, UiCheckbox, UiChoice, UiField, UiSelect } from '#/ui';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { QuizDetail, QuizGradebook, QuizGradebookSettingsInput } from '@/api-client-dashboard';
import { firstValueFrom } from 'rxjs';
import { ShownError, shownError } from '../core/api-error-message';
import { refusalText } from '../gradebook/refusal-text';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { keptValue } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { columnParams, gradebookUrl } from './quiz-gradebook-state';

/** What the person chose here and hasn't saved; what is left out is as saved or proposed. */
interface Choices {
  counts?: boolean;
  bucketId?: string;
  periodId?: string;
}

/**
 * ACA-004 FR .18: whether the quiz counts for the grade, in *Programación*. It saves by itself, apart from the
 * quiz's draft; the editor asks it for `dirty` before the page is left.
 */
@Component({
  selector: 'app-quiz-gradebook-settings',
  imports: [Alert, Button, Card, CardBody, Icon, RouterLink, Skeleton, UiCheckbox, UiChoice, UiField, UiSelect],
  template: `
    <section uiCard data-testid="quiz-grade-settings">
      <div uiCardBody class="flex flex-col items-start gap-3">
        <h2 class="text-lg font-semibold">{{ t('gradebook.settings') }}</h2>
        @if (courseChanged()) {
          <p>{{ t('gradebook.saveCourse') }}</p>
        } @else if (book(); as book) {
          @if (book.column; as column) {
            <div class="flex min-w-0 flex-col gap-1" data-testid="quiz-grade-column">
              <p>{{ t('gradebook.columnIntro') }}</p>
              <p class="font-semibold [overflow-wrap:anywhere]">
                {{
                  t('gradebook.columnDetail', {
                    title: column.title,
                    category: column.bucket.name,
                    period: column.period.name,
                  })
                }}
              </p>
              <p class="text-sm text-ink-muted">{{ t('gradebook.columnHint') }}</p>
            </div>
            <a
              class="link link-primary inline-flex min-h-11 items-center"
              routerLink="/teacher/gradebook"
              [queryParams]="columnParams(quiz().course.id, column)"
            >
              {{ t('gradebook.view') }}
            </a>
          } @else {
            <ui-choice
              class="[&_label]:flex [&_label]:min-h-11 [&_label]:items-center [&>input]:mt-3 [&>div]:pt-0"
              [label]="t('gradebook.counts')"
              [hint]="t('gradebook.countsHint')"
            >
              <input type="checkbox" uiCheckbox data-field="counts" [checked]="counts()" (change)="toggle($event)" />
            </ui-choice>
            @if (counts() && !book.buckets.length) {
              <div class="flex flex-col items-start">
                <p>{{ t('gradebook.noCategories') }}</p>
                <a
                  class="link link-primary inline-flex min-h-11 items-center"
                  [routerLink]="['/courses', quiz().course.id]"
                  [queryParams]="{ section: 'weights' }"
                >
                  {{ t('gradebook.manageCategories') }}
                </a>
              </div>
            } @else if (counts()) {
              <div class="grid w-full gap-3 sm:grid-cols-2">
                <ui-field
                  [label]="t('gradebook.category')"
                  [error]="tried() && !bucketId() ? t('gradebook.chooseCategory') : ''"
                  required
                >
                  <select uiSelect class="w-full max-sm:h-11" data-field="category" (change)="choose('bucketId', $event)">
                    @if (!bucketId()) {
                      <option value="" selected disabled>{{ t('gradebook.chooseCategory') }}</option>
                    }
                    @for (bucket of book.buckets; track bucket.id) {
                      <option [value]="bucket.id" [selected]="bucket.id === bucketId()">{{ bucket.name }}</option>
                    }
                  </select>
                </ui-field>
                <ui-field
                  [label]="t('gradebook.period')"
                  [error]="tried() && !periodId() ? t('gradebook.choosePeriod') : ''"
                  required
                >
                  <select uiSelect class="w-full max-sm:h-11" data-field="period" (change)="choose('periodId', $event)">
                    @if (!periodId()) {
                      <option value="" selected disabled>{{ t('gradebook.choosePeriod') }}</option>
                    }
                    @for (period of book.periods; track period.id) {
                      <option [value]="period.id" [selected]="period.id === periodId()">
                        {{ period.writable ? period.name : t('gradebook.closedPeriod', { name: period.name }) }}
                      </option>
                    }
                  </select>
                </ui-field>
              </div>
            }
            @if (error(); as message) {
              <div uiAlert tone="danger" role="alert" data-testid="quiz-grade-error">{{ message }}</div>
            }
            @if (!counts() || book.buckets.length) {
              <button uiButton type="button" class="min-h-11" [loading]="busy()" (click)="save()">
                {{ t('gradebook.save') }}
              </button>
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
            <span uiSkeleton class="h-16 w-full"></span>
          </div>
        }
      </div>
    </section>
  `,
})
export class QuizGradebookSettings {
  readonly quiz = input.required<QuizDetail>();
  /** The draft is of another course than the saved one, whose categories these are. */
  readonly courseChanged = input(false);

  readonly #http = inject(HttpClient);
  readonly #toast = inject(Toast);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly columnParams = columnParams;

  readonly #courseId = computed(() => this.quiz().course.id);
  /** The proposed period follows the latest closing date, so a new schedule is a new reading. */
  readonly #closings = computed(() => this.quiz().groups.map((g) => g.schedule?.closesAt ?? '').join());
  protected readonly resource = httpResource<QuizGradebook>(() => {
    this.#courseId();
    this.#closings();
    return { url: gradebookUrl(this.quiz().id) };
  });
  protected readonly book = keptValue(this.resource, this.#courseId);
  protected readonly loadError = loadErrorText(
    () => this.resource.error(),
    this.#i18n.language,
    () => this.t('gradebook.loadFailed'),
  );

  readonly #choices = linkedSignal<string, Choices>({ source: this.#courseId, computation: () => ({}) });
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);
  readonly #failure = signal<ShownError<'gradebook.saveFailed'> | null>(null);
  protected readonly error = computed(() => {
    const failure = this.#failure();
    return failure ? shownError(failure, this.#i18n, this.t) : '';
  });

  protected readonly counts = computed(() => this.#choices().counts ?? this.book()?.counts ?? false);
  /** The only category of the course is chosen for the person. */
  protected readonly bucketId = computed(() => {
    const book = this.book();
    const only = book?.buckets.length === 1 ? book.buckets[0].id : '';
    return this.#choices().bucketId ?? book?.bucketId ?? only;
  });
  /** The proposed period is chosen for the person, unless it takes no more grades. */
  protected readonly periodId = computed(() => {
    const book = this.book();
    const proposed = book?.periods.find((p) => p.id === book.proposedPeriodId && p.writable)?.id;
    return this.#choices().periodId ?? book?.periodId ?? proposed ?? '';
  });

  /** Something the person chose differs from what is saved, and could be saved. */
  readonly dirty = computed(() => {
    const book = this.book();
    if (!book || book.column) return false;
    const { bucketId, periodId } = this.#choices();
    const counts = this.counts();
    if (counts && !book.buckets.length) return false;
    if (counts !== book.counts) return true;
    return (
      counts &&
      ((bucketId !== undefined && bucketId !== book.bucketId) ||
        (periodId !== undefined && periodId !== book.periodId))
    );
  });

  protected toggle(event: Event): void {
    const counts = (event.target as HTMLInputElement).checked;
    this.#choices.update((choices) => ({ ...choices, counts }));
    this.tried.set(false);
  }

  protected choose(key: 'bucketId' | 'periodId', event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.#choices.update((choices) => ({ ...choices, [key]: value }));
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    const counts = this.counts();
    const body: QuizGradebookSettingsInput = counts
      ? { counts, bucketId: this.bucketId(), periodId: this.periodId() }
      : { counts };
    if (counts && (!body.bucketId || !body.periodId)) {
      this.tried.set(true);
      afterNextRender(
        () => this.#host.nativeElement.querySelector<HTMLElement>('select[aria-invalid="true"]')?.focus(),
        { injector: this.#injector },
      );
      return;
    }
    this.busy.set(true);
    this.#failure.set(null);
    try {
      const saved = await firstValueFrom(this.#http.patch<QuizGradebook>(gradebookUrl(this.quiz().id), body));
      this.resource.set(saved);
      this.#choices.set({});
      this.tried.set(false);
      this.#toast.showSuccess(this.t('gradebook.saved'));
    } catch (error) {
      const response = error as HttpErrorResponse;
      this.#failure.set({
        key: 'gradebook.saveFailed',
        apiText: refusalText(response, ''),
        language: this.#i18n.language(),
      });
      // A column made meanwhile: the card shows it.
      if (response.status === 409) this.resource.reload();
    } finally {
      this.busy.set(false);
    }
  }
}
