import {
  Breadcrumbs,
  Button,
  Confirmation,
  EditorViewer,
  Formats,
  Icon,
  Skeleton,
  Toast,
  UiField,
  UiSelect,
} from '#/ui';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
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
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  QuizDetail,
  QuizGradedAnswer,
  QuizToGrade,
  QuizToGradeAnswer,
  QuizToGradeQuestion,
} from '@/api-client-dashboard';
import { cleanRichText } from '@/shared';
import { firstValueFrom, from, Observable } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import type { QuizLeaveGuarded } from './quiz-editor-leave';
import { RICH_TEXT_CLASS } from './quiz-paper';
import { differsFromReader } from './quiz-schedule-state';
import { scoreEditor } from './quiz-score-editor';
import { QuizScoreFields } from './quiz-score-fields';

/** What the address says is on the page. */
interface Place {
  group?: string;
  question?: string;
  student?: string;
}

const waiting = (answer: QuizToGradeAnswer) => answer.points === null;

/**
 * FR-ACA-004.14: the written answers of a group, one at a time. The group, question and student are in the
 * address, so that reloading keeps the place.
 */
@Component({
  selector: 'app-quiz-grade',
  imports: [Breadcrumbs, Button, EditorViewer, Icon, QuizScoreFields, RouterLink, Skeleton, UiField, UiSelect],
  host: {
    class: 'mx-auto flex w-full max-w-3xl flex-col gap-4',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  template: `
    <p class="sr-only" aria-live="polite" data-testid="grade-announcement">{{ announcement() }}</p>
    <ui-breadcrumbs
      [items]="[
        { label: t('home'), link: '/' },
        { label: t('title'), link: '/quizzes' },
        { label: quizTitle() || t('tabs.results') },
      ]"
    />
    <a
      class="link link-primary inline-flex min-h-11 items-center gap-1 self-start"
      data-testid="grade-back"
      [routerLink]="['/quizzes', id()]"
      [queryParams]="backParams()"
    >
      <ui-icon name="arrow-left" class="text-sm" /> {{ t('attempt.back') }}
    </a>
    <div class="flex min-w-0 flex-col gap-1">
      <h1 class="text-2xl font-semibold">{{ t('grade.title') }}</h1>
      @if (quizTitle()) {
        <p class="text-ink-muted [overflow-wrap:anywhere]">{{ quizTitle() }}</p>
      }
    </div>

    @if (page(); as page) {
      @if (page.groups.length > 1) {
        <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('results.group')">
          @for (each of page.groups; track each.id) {
            <button
              uiButton
              type="button"
              class="h-auto min-h-11 max-w-full py-1 [overflow-wrap:anywhere] aria-pressed:ring-2 aria-pressed:ring-action"
              [attr.aria-pressed]="each.id === page.classGroupId"
              [disabled]="busy()"
              (click)="chooseGroup(each.id)"
            >
              {{ each.name }}
            </button>
          }
        </div>
      }
    }

    @if (failure(); as error) {
      <div class="flex flex-col items-start gap-3 py-6" role="alert">
        <p class="text-lg font-semibold">{{ errorText() }}</p>
        @if (error.status !== 404) {
          <button uiButton type="button" class="min-h-11" (click)="retry()">
            <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
          </button>
        }
      </div>
    } @else if (loading() || !page()) {
      <div class="flex flex-col gap-3 py-4" role="status">
        <span class="sr-only">{{ t('grade.loading') }}</span>
        <span uiSkeleton class="h-8 w-1/2"></span>
        <span uiSkeleton class="h-40 w-full"></span>
      </div>
    } @else if (!page()!.questions.length) {
      <p class="font-medium" data-testid="grade-empty">{{ t('grade.noWritten') }}</p>
    } @else if (done()) {
      <div
        class="flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-1 p-4"
        data-testid="grade-done"
      >
        <h2 tabindex="-1" class="flex items-start gap-2 text-lg font-semibold [overflow-wrap:anywhere]" data-heading>
          <ui-icon name="circle-check-big" class="mt-1 text-base text-success" />
          {{ t('grade.done', { group: groupName() }) }}
        </h2>
        <a uiButton variant="primary" class="min-h-11" [routerLink]="['/quizzes', id()]" [queryParams]="backParams()">
          {{ t('attempt.back') }}
        </a>
      </div>
    } @else if (nothing()) {
      <div class="flex flex-col gap-1" data-testid="grade-empty">
        <p class="font-medium">{{ t('grade.nothing') }}</p>
        <p class="text-ink-muted">{{ t('grade.nothingHint') }}</p>
      </div>
    } @else {
      @if (page()!.questions.length > 1) {
        <ui-field [label]="t('grade.question')">
          <select
            uiSelect
            class="w-full max-sm:h-11"
            data-field="question"
            [disabled]="busy()"
            (change)="chooseQuestion($event)"
          >
            @for (each of page()!.questions; track each.id) {
              <option [value]="each.id" [selected]="each.id === page()!.questionId">{{ questionLabel(each) }}</option>
            }
          </select>
        </ui-field>
      } @else {
        <p class="font-semibold" data-testid="grade-question-label">{{ questionLabel(page()!.questions[0]) }}</p>
      }
      @if (shownQuestion(); as question) {
        <section
          class="flex flex-col gap-2 rounded-xl border border-line bg-surface-1 p-4"
          data-testid="grade-question"
        >
          <p class="text-sm text-ink-muted">{{ pointsText(question.points) }}</p>
          @if (questionText()) {
            <lib-editor-viewer [class]="richText" [innerHTML]="questionText()" />
          } @else {
            <p class="text-ink-muted">{{ t('paper.noText') }}</p>
          }
        </section>
      }
      @if (answer(); as answer) {
        <section class="flex min-w-0 flex-col gap-3" data-testid="grade-answer">
          <div class="flex flex-col gap-1">
            <h2 tabindex="-1" class="text-lg font-semibold [overflow-wrap:anywhere]" data-heading>
              {{ nameOf(answer) }}
            </h2>
            <p class="text-sm text-ink-muted" data-testid="grade-position">{{ positionText() }}</p>
          </div>
          <!-- Written tight: the text keeps its spaces, so any around it would show. -->
          <!-- prettier-ignore -->
          <p
            class="rounded-lg border border-line bg-surface-1 px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]"
            data-testid="grade-text"
          >{{ answer.text }}</p>
          @if (gradedText(); as graded) {
            <p class="text-sm text-ink-muted" data-testid="grade-graded-by">{{ graded }}</p>
            @if (elsewhere()) {
              <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: timeZone() ?? '' }) }}</p>
            }
          }
          <form class="flex flex-col gap-4" novalidate (submit)="$event.preventDefault(); saveAndNext()">
            <app-quiz-score-fields [editor]="editor" [commentHint]="t('score.whenPublished')" />
            <div class="flex flex-col gap-3 sm:flex-row-reverse sm:justify-between">
              <button uiButton variant="primary" type="submit" class="min-h-11" [loading]="busy()">
                {{ t('grade.saveNext') }}
              </button>
              <div class="flex justify-between gap-3">
                <button
                  uiButton
                  type="button"
                  class="min-h-11"
                  [disabled]="position() === 0 || busy()"
                  (click)="step(-1)"
                >
                  <ui-icon name="arrow-left" /> {{ t('paper.previous') }}
                </button>
                <button
                  uiButton
                  type="button"
                  class="min-h-11"
                  [disabled]="position() === page()!.answers.length - 1 || busy()"
                  (click)="step(1)"
                >
                  {{ t('paper.next') }} <ui-icon name="arrow-right" />
                </button>
              </div>
            </div>
          </form>
        </section>
      } @else {
        <p class="text-ink-muted" data-testid="grade-no-answers">{{ t('grade.noAnswers') }}</p>
      }
    }
  `,
})
export default class QuizGrade implements QuizLeaveGuarded {
  readonly id = input.required<string>();
  readonly group = input<string>();
  readonly question = input<string>();
  readonly student = input<string>();

  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #confirmation = inject(Confirmation);
  readonly #formats = inject(Formats);
  readonly #toast = inject(Toast);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly richText = RICH_TEXT_CLASS;
  private readonly fields = viewChild(QuizScoreFields);

  /** For the quiz's title and the school's clock. */
  readonly #quiz = httpResource<QuizDetail>(() => `/api/v1/quizzes/${this.id()}`);
  protected readonly quizTitle = computed(() => loaded(this.#quiz)?.title ?? '');
  protected readonly timeZone = computed(() => loaded(this.#quiz)?.timezone);
  protected readonly elsewhere = computed(() => {
    const zone = this.timeZone();
    return !!zone && differsFromReader(zone);
  });

  protected readonly page = signal<QuizToGrade | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<HttpErrorResponse | null>(null);
  protected readonly done = signal(false);
  protected readonly advancing = signal(false);
  protected readonly announcement = signal('');
  readonly #shownId = signal('');
  /** Which quiz the page is of, and the latest reading asked for. */
  #quizId = '';
  #reading = 0;
  /** An answer has been on the page: from then on, another one takes the focus. */
  #moved = false;
  #destroyed = false;

  protected readonly errorText = computed(() => apiErrorMessage(this.failure(), this.t('grade.loadFailed')));
  protected readonly shownQuestion = computed(() => {
    const page = this.page();
    return page?.questions.find((q) => q.id === page.questionId);
  });
  protected readonly questionText = computed(() => cleanRichText(this.shownQuestion()?.text ?? ''));
  protected readonly position = computed(() => this.page()?.answers.findIndex((a) => a.id === this.#shownId()) ?? -1);
  protected readonly answer = computed((): QuizToGradeAnswer | undefined => this.page()?.answers[this.position()]);
  /** Nothing was handed in with a written answer. */
  protected readonly nothing = computed(() => !!this.page()?.questions.every((q) => !q.answers));
  protected readonly groupName = computed(() => {
    const page = this.page();
    return page?.groups.find((g) => g.id === page.classGroupId)?.name ?? '';
  });
  protected readonly backParams = computed(() => {
    const group = this.page()?.classGroupId;
    return { tab: 'results', ...(group && { group }) };
  });
  protected readonly positionText = computed(() =>
    this.t('grade.position', {
      position: this.#number(this.position() + 1),
      total: this.#number(this.page()?.answers.length ?? 0),
    }),
  );
  protected readonly gradedText = computed(() => {
    const { gradedAt, gradedBy } = this.answer() ?? {};
    if (!gradedAt) return '';
    const when = this.#formats.current().weekdayDateTime(gradedAt, { timeZone: this.timeZone() });
    return gradedBy ? this.t('grade.gradedBy', { name: gradedBy, when }) : this.t('grade.gradedWhen', { when });
  });

  protected readonly editor = scoreEditor({
    max: computed(() => this.shownQuestion()?.points ?? 0),
    reasonRequired: computed(() => !!this.answer()?.reasonRequired),
  });
  /** Saving, or reading the next question after it: nothing else moves meanwhile. */
  protected readonly busy = computed(() => this.editor.busy() || this.advancing());

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.#destroyed = true));
    effect(() => {
      const id = this.id();
      const place = { group: this.group(), question: this.question(), student: this.student() };
      untracked(() => this.#show(id, place));
    });
  }

  /** The address changed: another answer of what is here, or another reading. */
  #show(id: string, { group, question, student }: Place): void {
    const page = this.page();
    const here =
      page &&
      id === this.#quizId &&
      !this.loading() &&
      (!group || group === page.classGroupId) &&
      (!question || question === page.questionId);
    if (here) this.#select(student);
    else void this.#load(id, { group, question, student });
  }

  #read(id: string, { group, question }: Place): Promise<QuizToGrade> {
    return firstValueFrom(
      this.#http.get<QuizToGrade>(`/api/v1/quizzes/${id}/to-grade`, {
        params: { ...(group && { classGroupId: group }), ...(question && { questionId: question }) },
      }),
    );
  }

  async #load(id: string, place: Place): Promise<void> {
    const reading = ++this.#reading;
    this.#quizId = id;
    this.loading.set(true);
    this.failure.set(null);
    this.done.set(false);
    this.editor.reset(null);
    this.#shownId.set('');
    try {
      const page = await this.#read(id, place);
      if (reading !== this.#reading || this.#destroyed) return;
      this.page.set(page);
      this.loading.set(false);
      this.#select(place.student);
    } catch (error) {
      if (reading !== this.#reading) return;
      this.loading.set(false);
      this.failure.set(error as HttpErrorResponse);
    }
  }

  protected retry(): void {
    void this.#load(this.id(), { group: this.group(), question: this.question(), student: this.student() });
  }

  /** The student of the address, or else the first answer waiting. */
  #select(studentId: string | undefined): void {
    const answers = this.page()?.answers ?? [];
    const answer = answers.find((a) => a.student.id === studentId) ?? answers.find(waiting) ?? answers[0];
    if (answer && answer.id !== this.#shownId()) {
      this.done.set(false);
      this.#shownId.set(answer.id);
      this.editor.reset(answer);
      if (this.#moved) this.#focusHeading(`${this.nameOf(answer)}. ${this.positionText()}`);
      this.#moved = true;
    }
    this.#keepAddress();
  }

  /** The address names what is on the page, without adding to the browser's history. */
  #keepAddress(): void {
    const page = this.page();
    const answer = this.answer();
    if (!page?.classGroupId || !page.questionId) return;
    const place = { group: page.classGroupId, question: page.questionId, student: answer?.student.id };
    if (place.group === this.group() && place.question === this.question() && place.student === this.student()) return;
    void this.#goTo(place);
  }

  #goTo(place: Place): Promise<boolean> {
    return this.#router.navigate(['/quizzes', this.id(), 'grade'], { queryParams: place, replaceUrl: true });
  }

  #focusHeading(announcement: string): void {
    this.announcement.set('');
    afterNextRender(
      () => {
        this.announcement.set(announcement);
        this.#host.nativeElement.querySelector<HTMLElement>('[data-heading]')?.focus();
      },
      { injector: this.#injector },
    );
  }

  protected nameOf({ student }: QuizToGradeAnswer): string {
    return `${student.firstName} ${student.fatherName}`;
  }

  protected pointsText(points: number): string {
    return this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', { count: this.#number(points) });
  }

  protected questionLabel({ number, answers, leftToGrade }: QuizToGradeQuestion): string {
    const key = leftToGrade ? 'grade.chooserLeft' : answers ? 'grade.chooserGraded' : 'grade.chooserEmpty';
    return this.t(key, { number: this.#number(number), count: this.#number(leftToGrade) });
  }

  #number(value: number): string {
    return this.#formats.current().number(value);
  }

  protected async step(by: 1 | -1): Promise<void> {
    const next = this.page()?.answers[this.position() + by];
    if (!next || !(await this.#mayDiscard())) return;
    this.#discard();
    await this.#goTo(this.#placeOf(next));
  }

  protected async chooseGroup(group: string): Promise<void> {
    if (group === this.page()?.classGroupId || !(await this.#mayDiscard())) return;
    this.#discard();
    this.#moved = false;
    await this.#goTo({ group });
  }

  protected async chooseQuestion(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const question = select.value;
    if (!(await this.#mayDiscard())) {
      select.value = this.page()?.questionId ?? '';
      return;
    }
    this.#discard();
    this.#moved = false;
    await this.#goTo({ group: this.page()?.classGroupId ?? undefined, question });
  }

  #placeOf(answer: QuizToGradeAnswer): Place {
    const page = this.page();
    return {
      group: page?.classGroupId ?? undefined,
      question: page?.questionId ?? undefined,
      student: answer.student.id,
    };
  }

  /** What was typed is let go of, so that nothing asks about it again. */
  #discard(): void {
    this.editor.reset(this.editor.saved());
  }

  /** The answer as the server has it now. */
  readonly #reload = async () => {
    const page = this.page();
    const shown = this.#shownId();
    if (!page?.classGroupId || !page.questionId) return null;
    const fresh = await this.#read(this.id(), { group: page.classGroupId, question: page.questionId });
    if (shown !== this.#shownId()) return null;
    this.page.set(fresh);
    return fresh.answers.find((a) => a.id === shown) ?? null;
  };

  protected async saveAndNext(): Promise<void> {
    if (this.editor.busy() || this.advancing()) return;
    const sent = this.#shownId();
    /** With answers waiting, this is grading them; with none, going over what is graded. */
    const grading = !!this.page()?.leftToGrade;
    this.advancing.set(true);
    try {
      const graded = await this.editor.submit(this.#reload);
      if (graded === 'invalid') return this.fields()?.focusInvalid();
      // Gone to another answer, or away, while it was being saved.
      if (!graded || this.#destroyed || this.#shownId() !== sent) return;
      this.#keep(sent, graded);
      if (grading) await this.#advance(graded.leftToGrade.group);
      else await this.#goOver();
    } finally {
      this.advancing.set(false);
    }
  }

  /** What was saved, on the page. */
  #keep(id: string, graded: QuizGradedAnswer): void {
    const { points, comment, version, gradedAt, gradedBy, leftToGrade } = graded;
    this.page.update(
      (page) =>
        page && {
          ...page,
          leftToGrade: leftToGrade.group,
          questions: page.questions.map((q) =>
            q.id === page.questionId ? { ...q, leftToGrade: leftToGrade.question } : q,
          ),
          answers: page.answers.map((a) => (a.id === id ? { ...a, points, comment, version, gradedAt, gradedBy } : a)),
        },
    );
  }

  /** To the next answer of the question; the last one stays. */
  async #goOver(): Promise<void> {
    this.#toast.showSuccess(this.t('grade.saved'));
    const next = this.page()?.answers[this.position() + 1];
    if (next) await this.#goTo(this.#placeOf(next));
  }

  /**
   * To the next answer waiting: the following ones of this question, then the earlier ones, then the other
   * questions of the group. With none, the page says the group is done.
   */
  async #advance(left: number): Promise<void> {
    const page = this.page() as QuizToGrade;
    if (!left) return this.#finish();
    const at = this.position();
    const next = [...page.answers.slice(at + 1), ...page.answers.slice(0, at)].find(waiting);
    if (next) {
      await this.#goTo(this.#placeOf(next));
      return;
    }
    const here = page.questions.findIndex((q) => q.id === page.questionId);
    const others = [...page.questions.slice(here + 1), ...page.questions.slice(0, here)];
    const question = others.find((q) => q.leftToGrade)?.id;
    const reading = this.#reading;
    try {
      let fresh = await this.#read(this.id(), { group: page.classGroupId ?? undefined, question });
      // Someone else graded them, or new ones came in: the server says which question still waits.
      if (!fresh.answers.some(waiting) && fresh.leftToGrade) {
        fresh = await this.#read(this.id(), { group: page.classGroupId ?? undefined });
      }
      if (reading !== this.#reading || this.#destroyed) return;
      this.page.set(fresh);
      if (!fresh.leftToGrade) return this.#finish();
      this.#shownId.set('');
      this.#select(undefined);
    } catch (error) {
      if (reading === this.#reading) this.failure.set(error as HttpErrorResponse);
    }
  }

  #finish(): void {
    this.done.set(true);
    this.#focusHeading(this.t('grade.done', { group: this.groupName() }));
  }

  /** Asks before what was typed and not saved is lost. */
  async #mayDiscard(): Promise<boolean> {
    if (!this.editor.dirty()) return true;
    return !!(await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('grade.unsavedTitle'),
        message: this.t('grade.unsavedMessage'),
        confirmText: this.t('grade.discard'),
        cancelText: this.t('grade.stay'),
        severity: 'warning',
      }),
    ));
  }

  canLeave(): boolean | Observable<boolean> {
    return this.editor.dirty() ? from(this.#mayDiscard()) : true;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.editor.dirty()) return;
    event.preventDefault();
    event.returnValue = '';
  }
}
