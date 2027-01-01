import { Alert, Breadcrumbs, Button, Card, CardBody, Formats, Icon, Skeleton, Toast, UiField, UiInput } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
} from '@angular/core';
import { form, FormField, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import type { QuizDetail, QuizGradebook, QuizGradebookCell, SendQuizGradesInput } from '@/api-client-dashboard';
import { QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { ShownError, shownError } from '../core/api-error-message';
import { loadErrorText } from '../core/load-error-text';
import { refusalText } from '../gradebook/refusal-text';
import { oneDecimal } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizGradebookList } from './quiz-gradebook-list';
import { gradebookUrl, newCells, REASON_TEXT, replacingCells } from './quiz-gradebook-state';

type LeftOut = `gradebook.${'one' | 'many'}${'Same' | 'NotTaken' | 'Gone'}`;

/**
 * ACA-004 FR .18, .19: what would be written in the gradebook, cell by cell, and sending what is chosen.
 * A page rather than a dialog: the list can be long, and the modal service holds one modal at a time.
 */
@Component({
  selector: 'app-quiz-gradebook',
  imports: [
    Alert,
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    FormField,
    Icon,
    QuizGradebookList,
    RouterLink,
    Skeleton,
    UiField,
    UiInput,
  ],
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-4' },
  template: `
    <ui-breadcrumbs
      [items]="[
        { label: t('home'), link: '/' },
        { label: t('title'), link: '/quizzes' },
        { label: quizTitle() || t('tabs.results') },
      ]"
    />
    <a
      class="link link-primary inline-flex min-h-11 items-center gap-1 self-start"
      data-testid="gradebook-back"
      [routerLink]="['/quizzes', id()]"
      [queryParams]="{ tab: 'results' }"
    >
      <ui-icon name="arrow-left" class="text-sm" /> {{ t('attempt.back') }}
    </a>
    <div class="flex min-w-0 flex-col gap-1">
      <h1 class="text-2xl font-semibold">{{ t(book()?.column ? 'gradebook.sendAgain' : 'gradebook.send') }}</h1>
      @if (quizTitle()) {
        <p class="text-ink-muted [overflow-wrap:anywhere]">{{ quizTitle() }}</p>
      }
    </div>

    @if (failure(); as error) {
      <div class="flex flex-col items-start gap-3 py-6" role="alert">
        <p class="text-lg font-semibold">{{ loadError() }}</p>
        @if (error.status !== 404) {
          <button uiButton type="button" class="min-h-11" (click)="load()">
            <ui-icon name="refresh-cw" class="text-sm" /> {{ t('editor.retry') }}
          </button>
        }
      </div>
    } @else if (book(); as book) {
      @if (changed()) {
        <div uiAlert tone="warning" role="alert" tabindex="-1" data-testid="gradebook-changed">
          {{ t('gradebook.changed') }}
        </div>
      }
      @if (!book.canSend) {
        <section uiCard data-testid="gradebook-reasons">
          <div uiCardBody class="flex flex-col gap-1">
            <p class="font-semibold">{{ t('gradebook.why') }}</p>
            <ul class="list-disc pl-5">
              @for (reason of book.reasons; track reason) {
                <li>{{ t(reasonText[reason]) }}</li>
              }
            </ul>
          </div>
        </section>
        @if (sendError()) {
          <div uiAlert tone="danger" role="alert" data-testid="gradebook-error">{{ sendError() }}</div>
        }
      } @else {
        <section uiCard data-testid="gradebook-destination">
          <div uiCardBody class="flex flex-col gap-2">
            <h2 class="text-lg font-semibold">{{ t('gradebook.destination') }}</h2>
            <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
              @for (line of destination(); track line.label) {
                <dt class="text-sm text-ink-muted">{{ line.label }}</dt>
                <dd class="[overflow-wrap:anywhere]">{{ line.value }}</dd>
              }
            </dl>
            <p class="text-sm">{{ scaleLine() }}</p>
            <p class="text-sm">{{ totalLine() }}</p>
          </div>
        </section>

        @if (added().length) {
          <app-quiz-gradebook-list
            data-testid="gradebook-new"
            [heading]="t('gradebook.newGrades')"
            [allLabel]="t('gradebook.allNew')"
            [cells]="added()"
            [chosen]="chosen()"
            [groups]="groups()"
            [totalPoints]="book.totalPoints"
            [disabled]="busy()"
            (choose)="choose($event)"
          />
        }
        @if (replacing().length) {
          <app-quiz-gradebook-list
            data-testid="gradebook-replacing"
            [heading]="t('gradebook.replacing')"
            [hint]="t('gradebook.replacingHint')"
            [allLabel]="t('gradebook.allReplacing')"
            [cells]="replacing()"
            [chosen]="chosen()"
            [groups]="groups()"
            [totalPoints]="book.totalPoints"
            [disabled]="busy()"
            (choose)="choose($event)"
          />
        }
        @if (!pendingCount()) {
          <p class="font-medium">{{ t('gradebook.upToDate') }}</p>
        }
        @if (leftOut().length) {
          <ul class="flex flex-col gap-1 text-sm text-ink-muted" data-testid="gradebook-left-out">
            @for (line of leftOut(); track line) {
              <li>{{ line }}</li>
            }
          </ul>
        }

        @if (pendingCount()) {
          <form class="flex flex-col gap-3" novalidate (submit)="$event.preventDefault(); send()">
            @if (askReason()) {
              <ui-field
                [label]="t('score.reason')"
                [field]="reasonForm.reason"
                [hint]="t('gradebook.reasonHint')"
                required
              >
                <input
                  uiInput
                  type="text"
                  class="w-full max-sm:h-11"
                  data-field="reason"
                  [formField]="reasonForm.reason"
                />
              </ui-field>
            }
            @if (sendError()) {
              <div uiAlert tone="danger" role="alert" data-testid="gradebook-error">{{ sendError() }}</div>
            }
            @if (!chosenCells().length) {
              <p class="text-sm text-ink-muted" id="gradebook-choose-some">{{ t('gradebook.chooseSome') }}</p>
            }
            <div class="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
              <button
                uiButton
                variant="primary"
                type="submit"
                class="min-h-11"
                [loading]="busy()"
                [disabled]="!chosenCells().length"
                [attr.aria-describedby]="chosenCells().length ? null : 'gradebook-choose-some'"
              >
                {{ sendLabel() }}
              </button>
              <a uiButton class="min-h-11" [routerLink]="['/quizzes', id()]" [queryParams]="{ tab: 'results' }">
                {{ t('gradebook.cancel') }}
              </a>
            </div>
          </form>
        }
      }
    } @else {
      <div class="flex flex-col gap-3 py-4" role="status">
        <span class="sr-only">{{ t('gradebook.loading') }}</span>
        <span uiSkeleton class="h-24 w-full"></span>
        <span uiSkeleton class="h-40 w-full"></span>
      </div>
    }
  `,
})
export default class QuizGradebookPage {
  readonly id = input.required<string>();

  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #formats = inject(Formats);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly reasonText = REASON_TEXT;

  /** The title the new column takes; read before anything is drawn. */
  protected readonly quizTitle = signal('');

  protected readonly book = signal<QuizGradebook | null>(null);
  protected readonly failure = signal<HttpErrorResponse | null>(null);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  /** A cell changed elsewhere and the sending was refused. */
  protected readonly changed = signal(false);
  protected readonly busy = signal(false);
  readonly #sendFailure = signal<ShownError<'gradebook.sendFailed'> | null>(null);
  #reading = 0;
  #destroyed = false;

  protected readonly loadError = loadErrorText(
    () => this.failure(),
    this.#i18n.language,
    () => this.t('gradebook.loadFailed'),
  );
  protected readonly sendError = computed(() => {
    const failure = this.#sendFailure();
    return failure ? shownError(failure, this.#i18n, this.t) : '';
  });

  protected readonly added = computed(() => {
    const book = this.book();
    return book ? newCells(book) : [];
  });
  protected readonly replacing = computed(() => {
    const book = this.book();
    return book ? replacingCells(book) : [];
  });
  protected readonly pendingCount = computed(() => this.added().length + this.replacing().length);
  protected readonly chosenCells = computed(() =>
    [...this.added(), ...this.replacing()].filter((c) => this.chosen().has(c.studentId)),
  );
  protected readonly groups = computed(() => new Map(this.book()?.groups.map((g) => [g.id, g.name])));

  protected readonly askReason = computed(() => !!this.book()?.reasonRequired && !!this.chosenCells().length);
  readonly #reason = signal({ reason: '' });
  protected readonly reasonForm = form(this.#reason, (path) => {
    validate(path.reason, ({ value }) => {
      const length = value().trim().length;
      const { minReasonLength: min, maxReasonLength: max } = QUIZ_LIMITS;
      return !this.askReason() || (length >= min && length <= max)
        ? undefined
        : { kind: 'reason', message: this.t('score.reasonInvalid', { min, max }) };
    });
  });

  protected readonly destination = computed(() => {
    const book = this.book();
    if (!book) return [];
    const { column } = book;
    const value = column
      ? this.t('gradebook.existingColumn', {
          title: column.title,
          state: this.t(column.published ? 'gradebook.published' : 'gradebook.draft'),
        })
      : this.t('gradebook.newColumn', { title: this.quizTitle() });
    return [
      { label: this.t('gradebook.column'), value },
      {
        label: this.t('gradebook.category'),
        value: column?.bucket.name ?? book.buckets.find((b) => b.id === book.bucketId)?.name ?? '',
      },
      {
        label: this.t('gradebook.period'),
        value: column?.period.name ?? book.periods.find((p) => p.id === book.periodId)?.name ?? '',
      },
    ];
  });
  protected readonly scaleLine = computed(() => {
    const scale = this.book()?.scale;
    if (!scale) return '';
    const formats = this.#formats.current();
    return this.t('gradebook.scaleLine', {
      minimum: oneDecimal(formats, scale.minimum),
      maximum: oneDecimal(formats, scale.maximum),
    });
  });
  protected readonly totalLine = computed(() => {
    const total = this.book()?.totalPoints ?? 0;
    const points = this.t(total === 1 ? 'count.onePoint' : 'count.manyPoints', { count: this.#number(total) });
    return this.t('gradebook.totalLine', { points });
  });
  /** What isn't sent, and why. */
  protected readonly leftOut = computed(() => {
    const book = this.book();
    if (!book) return [];
    const line = (count: number, one: LeftOut, many: LeftOut) =>
      count ? this.t(count === 1 ? one : many, { count: this.#number(count) }) : '';
    const same = book.cells.filter((c) => c.change === 'SAME').length;
    return [
      line(same, 'gradebook.oneSame', 'gradebook.manySame'),
      line(book.notTaken, 'gradebook.oneNotTaken', 'gradebook.manyNotTaken'),
      line(book.notEnrolled, 'gradebook.oneGone', 'gradebook.manyGone'),
    ].filter(Boolean);
  });
  protected readonly sendLabel = computed(() => {
    const count = this.chosenCells().length;
    return this.t(count === 1 ? 'gradebook.sendOne' : 'gradebook.sendMany', { count: this.#number(count) });
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.#destroyed = true));
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  /** The quiz and what a sending would write: the page needs both. */
  protected async load(): Promise<void> {
    const reading = ++this.#reading;
    this.book.set(null);
    this.quizTitle.set('');
    this.failure.set(null);
    this.changed.set(false);
    this.#sendFailure.set(null);
    this.reasonForm().reset({ reason: '' });
    try {
      const [quiz, book] = await Promise.all([
        firstValueFrom(this.#http.get<QuizDetail>(`/api/v1/quizzes/${this.id()}`)),
        this.#read(),
      ]);
      if (reading !== this.#reading) return;
      this.quizTitle.set(quiz.title);
      this.#take(book, null);
    } catch (error) {
      if (reading === this.#reading) this.failure.set(error as HttpErrorResponse);
    }
  }

  #read(): Promise<QuizGradebook> {
    return firstValueFrom(this.#http.get<QuizGradebook>(gradebookUrl(this.id())));
  }

  /** New cells start chosen and replacements don't; one that is as it was keeps what the person chose. */
  #take(book: QuizGradebook, before: QuizGradebook | null): void {
    const were = new Map(before?.cells.map((c) => [c.studentId, c]));
    const chosen = this.chosen();
    const isChosen = (cell: QuizGradebookCell) => {
      const was = were.get(cell.studentId);
      const same = was && was.grade === cell.grade && was.version === cell.version;
      return same ? chosen.has(cell.studentId) : cell.change === 'NEW';
    };
    this.chosen.set(new Set(book.cells.filter(isChosen).map((c) => c.studentId)));
    this.book.set(book);
  }

  protected choose({ ids, on }: { ids: string[]; on: boolean }): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  #number(value: number): string {
    return this.#formats.current().number(value);
  }

  protected async send(): Promise<void> {
    const cells = this.chosenCells();
    if (this.busy() || !cells.length) return;
    this.reasonForm().markAsTouched();
    if (this.reasonForm().invalid()) return this.#focus('[data-field="reason"]');
    const body: SendQuizGradesInput = {
      cells: cells.map(({ studentId, grade, version }) => ({ studentId, grade, version })),
      ...(this.askReason() && { reason: this.#reason().reason.trim() }),
    };
    this.busy.set(true);
    this.changed.set(false);
    this.#sendFailure.set(null);
    try {
      await firstValueFrom(this.#http.post<QuizGradebook>(gradebookUrl(this.id()), body));
      this.#toast.showSuccess(this.t('gradebook.sent'));
      if (!this.#destroyed) await this.#router.navigate(['/quizzes', this.id()], { queryParams: { tab: 'results' } });
    } catch (error) {
      await this.#refused(error as HttpErrorResponse);
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Nothing was written. A conflict or a refused request is read again, keeping the choices and the reason:
   * the cells, or whether a reason is asked for, may be other than the ones on screen.
   */
  async #refused(error: HttpErrorResponse): Promise<void> {
    const changed = error.error?.code === 'QUIZ_GRADES_CHANGED';
    if (!changed) {
      this.#sendFailure.set({
        key: 'gradebook.sendFailed',
        apiText: refusalText(error, ''),
        language: this.#i18n.language(),
      });
      if (error.status !== 400 && error.status !== 409) return;
    }
    const before = this.book();
    const reading = this.#reading;
    try {
      const book = await this.#read();
      if (reading !== this.#reading || this.#destroyed) return;
      this.#take(book, before);
      this.changed.set(changed);
      if (changed) this.#focus('[data-testid="gradebook-changed"]');
    } catch (failure) {
      // What was refused is already said; a changed list that can't be read must not be sent from.
      if (changed && reading === this.#reading) this.failure.set(failure as HttpErrorResponse);
    }
  }

  #focus(selector: string): void {
    afterNextRender(() => this.#host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.#injector,
    });
  }
}
