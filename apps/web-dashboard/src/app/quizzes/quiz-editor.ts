import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  Confirmation,
  Formats,
  Icon,
  Skeleton,
  TextEditor,
  Toast,
  UiField,
  UiInput,
  UiRowAction,
  UiRowActions,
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
import { applyEach, form, FormField, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import type { QuizCourseRef, QuizDetail } from '@/api-client-dashboard';
import { isQuizPoints, QUIZ_LIMITS, quizQuestionIssues, QuizQuestionIssue, QuizQuestionKind } from '@/shared';
import { firstValueFrom, from, Observable } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizCourseCombobox } from './quiz-course-combobox';
import type { QuizLeaveGuarded } from './quiz-editor-leave';
import {
  applyIds,
  blankQuestion,
  blankQuiz,
  fromDetail,
  hasContent,
  plainText,
  QuestionDraft,
  QuizDraftState,
  removeQuestion,
  savedIds,
  snapshot,
  toPayload,
  totalPoints,
  updateQuestion,
} from './quiz-editor-state';
import { QuizQuestionForm } from './quiz-question-form';

/** The address of a quiz not saved yet. */
const NEW = 'new';

/** Writing a quiz, new or saved (FR-ACA-004.2, .3). */
@Component({
  selector: 'app-quiz-editor',
  imports: [
    Badge,
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    FormField,
    Icon,
    QuizCourseCombobox,
    QuizQuestionForm,
    RouterLink,
    Skeleton,
    TextEditor,
    UiField,
    UiInput,
    UiRowActions,
  ],
  host: { class: 'block', '(window:beforeunload)': 'onBeforeUnload($event)' },
  template: `
    <ui-breadcrumbs
      [items]="[
        { label: t('home'), link: '/' },
        { label: t('title'), link: '/quizzes' },
        { label: ready() ? heading() : t('title') },
      ]"
    />
    @if (ready()) {
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <h1 class="min-w-0 text-2xl font-semibold [overflow-wrap:anywhere]">{{ heading() }}</h1>
        <span uiBadge>{{ t('draft') }}</span>
      </div>

      <div
        class="sticky top-0 z-30 -mx-4 mb-4 flex items-center gap-x-4 gap-y-1 border-b border-line bg-surface-0 px-4 py-2 sm:flex-wrap"
        data-testid="quiz-bar"
      >
        <!-- One column beside the buttons on a phone; from sm up both lines sit in the bar itself. -->
        <div class="flex min-w-0 flex-col sm:contents">
          <p class="text-sm font-medium" data-testid="quiz-totals">{{ totals() }}</p>
          <p class="text-sm text-ink-muted" data-testid="quiz-save-state">{{ saveState() }}</p>
        </div>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          @if (savedId()) {
            <ui-row-actions
              class="max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11"
              [actions]="actions()"
              [label]="t('editor.moreActions')"
              (action)="remove()"
            />
          }
          <button uiButton variant="primary" type="button" class="max-sm:min-h-11" [loading]="saving()" (click)="save()">
            {{ t('editor.save') }}
          </button>
        </div>
      </div>

      <section uiCard class="mb-4">
        <div uiCardBody class="flex flex-col gap-4">
          <h2 class="text-lg font-semibold">{{ t('editor.details') }}</h2>
          <ui-field [label]="t('editor.name')" [field]="quizForm.title" required>
            <input uiInput type="text" class="w-full max-sm:h-11" data-field="title" [formField]="quizForm.title" />
          </ui-field>
          <ui-field [label]="t('editor.course')" [field]="quizForm.courseId" required>
            <app-quiz-course-combobox
              data-field="course"
              [course]="course()"
              [formField]="quizForm.courseId"
              (only)="chooseOnlyCourse($event)"
            />
          </ui-field>
          <div class="flex flex-col gap-1.5">
            <span class="text-sm font-semibold text-ink-strong">
              {{ t('editor.instructions') }}
              <span class="font-normal text-ink-subtle">({{ t('editor.optional') }})</span>
            </span>
            <lib-text-editor
              [formField]="quizForm.details"
              [ariaLabel]="t('editor.instructions')"
              [bordered]="true"
            />
          </div>
        </div>
      </section>

      <section class="flex flex-col gap-3">
        <h2 class="text-lg font-semibold">{{ t('editor.questions') }}</h2>
        @if (incomplete().length) {
          <button
            uiButton
            type="button"
            class="self-start max-sm:min-h-11"
            data-testid="quiz-incomplete"
            (click)="open(incomplete()[0])"
          >
            <ui-icon name="circle-alert" />
            {{
              incomplete().length === 1
                ? t('editor.oneIncomplete')
                : t('editor.manyIncomplete', { count: incomplete().length })
            }}
          </button>
        }
        <ol class="flex flex-col gap-3">
          @for (question of model().questions; track question.key; let i = $index) {
            <li uiCard data-testid="quiz-question">
              <h3>
                <button
                  type="button"
                  class="flex min-h-11 w-full cursor-pointer items-start gap-2 p-4 text-left"
                  [id]="'quiz-question-' + question.key"
                  [attr.aria-expanded]="openKey() === question.key"
                  [attr.aria-controls]="openKey() === question.key ? 'quiz-panel-' + question.key : null"
                  (click)="toggle(question.key)"
                >
                  <ui-icon [name]="openKey() === question.key ? 'chevron-down' : 'chevron-right'" class="mt-1" />
                  <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span class="font-semibold">{{ t('question.number', { number: i + 1 }) }}</span>
                    <span class="text-sm text-ink-muted">
                      {{ typeText(question.type) }} · {{ pointsText(question.points) }}
                    </span>
                    @if (openKey() !== question.key) {
                      @if (preview(question); as text) {
                        <span class="truncate text-sm">{{ text }}</span>
                      }
                      @for (issue of issuesOf(question); track issue) {
                        <span class="text-sm font-medium text-warning">
                          {{ issueText(issue) }}
                        </span>
                      }
                    }
                  </span>
                </button>
              </h3>
              @if (openKey() === question.key) {
                <div uiCardBody class="pt-0" [id]="'quiz-panel-' + question.key">
                  <app-quiz-question-form
                    [field]="quizForm.questions[i]"
                    [number]="i + 1"
                    [issues]="issuesOf(question)"
                    (edit)="edit(question.key, $event)"
                    (remove)="removeQuestion(question, i)"
                  />
                </div>
              }
            </li>
          } @empty {
            <li class="text-sm text-ink-muted">{{ t('editor.noQuestions') }}</li>
          }
        </ol>
        @if (model().questions.length < limits.questions) {
          <button uiButton type="button" class="self-start max-sm:min-h-11" data-add-question (click)="addQuestion()">
            <ui-icon name="plus" /> {{ t('editor.addQuestion') }}
          </button>
        } @else {
          <button uiButton type="button" class="self-start max-sm:min-h-11" disabled>
            <ui-icon name="plus" /> {{ t('editor.addQuestion') }}
          </button>
          <p class="text-sm text-ink-muted">{{ t('editor.questionLimit', { max: limits.questions }) }}</p>
        }
      </section>
    } @else if (quiz.error()) {
      <div class="flex flex-col items-start gap-3 py-6" role="alert">
        <p class="text-lg font-semibold">{{ errorText() }}</p>
        <div class="flex flex-wrap gap-2">
          @if (!missing()) {
            <button uiButton type="button" class="max-sm:min-h-11" (click)="quiz.reload()">
              <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
            </button>
          }
          <a uiButton variant="ghost" routerLink="/quizzes" class="max-sm:min-h-11">{{ t('editor.back') }}</a>
        </div>
      </div>
    } @else {
      <div class="flex flex-col gap-3 py-4" role="status">
        <span class="sr-only">{{ t('editor.loading') }}</span>
        <span uiSkeleton class="h-8 w-1/2"></span>
        <span uiSkeleton class="h-40 w-full"></span>
        <span uiSkeleton class="h-24 w-full"></span>
      </div>
    }
  `,
})
export default class QuizEditor implements QuizLeaveGuarded {
  readonly id = input.required<string>();

  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #confirmation = inject(Confirmation);
  readonly #formats = inject(Formats);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly limits = QUIZ_LIMITS;

  private readonly questionForm = viewChild(QuizQuestionForm);

  protected readonly model = signal<QuizDraftState>(blankQuiz());
  /** The draft as the server has it: what differs from it is unsaved. */
  readonly #baseline = signal<QuizDraftState>(this.model());
  protected readonly savedId = signal('');
  protected readonly course = signal<QuizCourseRef | null>(null);
  protected readonly openKey = signal<string | null>(null);
  /** Questions that have been left or saved: only they say what they are missing. */
  readonly #reviewed = signal<ReadonlySet<string>>(new Set());
  protected readonly saving = signal(false);
  protected readonly ready = signal(false);
  /** The address whose content is on the page. */
  #holding = '';
  /** A quiz this page created: it has its content, so there is nothing to ask for. */
  readonly #created = signal('');
  #leaving = false;
  #destroyed = false;
  /** The answer to "leave without saving?", while it is being asked. */
  #asked: Promise<boolean> | null = null;
  /** Remembered so that another new quiz on this same page has it too. */
  #onlyCourse = '';

  protected readonly quiz = httpResource<QuizDetail>(() => {
    const id = this.id();
    return id === NEW || id === this.#created() ? undefined : `/api/v1/quizzes/${id}`;
  });
  protected readonly missing = computed(() => (this.quiz.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly errorText = loadErrorText(
    () => this.quiz.error(),
    this.#i18n.language,
    () => this.t(this.missing() ? 'editor.notFound' : 'editor.loadFailed'),
  );

  protected readonly quizForm = form(this.model, (path) => {
    validate(path.title, ({ value }) => {
      const title = value().trim();
      if (!title) return { kind: 'required', message: this.t('editor.titleRequired') };
      return title.length > QUIZ_LIMITS.titleLength
        ? { kind: 'tooLong', message: this.t('editor.titleTooLong', { max: QUIZ_LIMITS.titleLength }) }
        : undefined;
    });
    validate(path.courseId, ({ value }) =>
      value() ? undefined : { kind: 'required', message: this.t('editor.courseRequired') },
    );
    applyEach(path.questions, (question) => {
      validate(question.points, ({ value }) =>
        value() === null || isQuizPoints(value())
          ? undefined
          : { kind: 'points', message: this.t('question.pointsInvalid') },
      );
      applyEach(question.options, (option) => {
        validate(option.option, ({ value }) =>
          value().trim().length <= QUIZ_LIMITS.optionLength
            ? undefined
            : { kind: 'tooLong', message: this.t('question.optionTooLong', { max: QUIZ_LIMITS.optionLength }) },
        );
      });
    });
  });

  protected readonly dirty = computed(() => snapshot(this.model()) !== snapshot(this.#baseline()));
  protected readonly heading = computed(() => this.model().title.trim() || this.t('newQuiz'));
  protected readonly saveState = computed(() => {
    if (this.dirty()) return this.t('editor.unsaved');
    return this.savedId() ? this.t('editor.allSaved') : '';
  });
  protected readonly totals = computed(() => {
    const count = this.model().questions.length;
    const questions = this.t(count === 1 ? 'count.oneQuestion' : 'count.manyQuestions', { count });
    return `${questions} · ${this.#points(totalPoints(this.model()))}`;
  });
  /** The keys of the reviewed questions that are missing something, in order. */
  protected readonly incomplete = computed(() =>
    this.model()
      .questions.filter((q) => this.issuesOf(q).length)
      .map((q) => q.key),
  );
  protected readonly actions = computed((): UiRowAction[] => [
    { id: 'delete', label: this.t('remove.action'), icon: 'trash-2', tone: 'danger' },
  ]);

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.#destroyed = true));
    effect(() => {
      const id = this.id();
      untracked(() => this.#start(id));
    });
    effect(() => {
      if (!this.quiz.hasValue()) return;
      const quiz = this.quiz.value();
      untracked(() => this.#load(quiz));
    });
  }

  /** Another address: an empty draft, or nothing until the quiz arrives. */
  #start(id: string): void {
    if (id === this.#holding) return;
    this.#holding = id;
    this.#leaving = false;
    this.#created.set('');
    this.savedId.set('');
    this.course.set(null);
    this.ready.set(false);
    if (id !== NEW) return;
    const draft = { ...blankQuiz(), courseId: this.#onlyCourse };
    this.#hold(draft, draft.questions[0].key, new Set());
  }

  /** Once per address: a later answer must not overwrite what is being typed. */
  #load(quiz: QuizDetail): void {
    if (this.ready() || quiz.id !== this.id()) return;
    const draft = fromDetail(quiz);
    this.savedId.set(quiz.id);
    this.course.set(quiz.course);
    this.#hold(draft, null, new Set(draft.questions.map((q) => q.key)));
  }

  #hold(draft: QuizDraftState, openKey: string | null, reviewed: ReadonlySet<string>): void {
    this.quizForm().reset(draft);
    this.#baseline.set(draft);
    this.openKey.set(openKey);
    this.#reviewed.set(reviewed);
    this.ready.set(true);
  }

  protected typeText(type: QuizQuestionKind): string {
    return this.t(`type.${type}`);
  }

  protected issueText(issue: QuizQuestionIssue): string {
    return this.t(`issue.${issue}`);
  }

  protected issuesOf(question: QuestionDraft): QuizQuestionIssue[] {
    return this.#reviewed().has(question.key) ? quizQuestionIssues(question) : [];
  }

  protected preview(question: QuestionDraft): string {
    return plainText(question.question);
  }

  protected pointsText(points: number | null): string {
    return points === null ? this.t('count.noPoints') : this.#points(points);
  }

  #points(points: number): string {
    return this.t(points === 1 ? 'count.onePoint' : 'count.manyPoints', {
      count: this.#formats.current().number(points),
    });
  }

  protected chooseOnlyCourse(courseId: string): void {
    this.#onlyCourse = courseId;
    if (this.id() !== NEW || this.model().courseId) return;
    this.model.update((m) => ({ ...m, courseId }));
    // Chosen for the teacher, so it isn't a change of theirs.
    this.#baseline.update((m) => ({ ...m, courseId }));
  }

  protected edit(key: string, change: (question: QuestionDraft) => QuestionDraft): void {
    this.model.update((m) => updateQuestion(m, key, change));
  }

  /** Opens a question (closing the open one), or closes it. */
  protected toggle(key: string): void {
    this.#leaveOpen();
    this.openKey.set(this.openKey() === key ? null : key);
  }

  /** Opens a question and takes the person to its text. */
  protected open(key: string): void {
    if (this.openKey() !== key) this.toggle(key);
    this.#afterRender(() => {
      this.#host.nativeElement.querySelector(`#quiz-question-${key}`)?.scrollIntoView?.({ block: 'center' });
      this.questionForm()?.focusText();
    });
  }

  #leaveOpen(): void {
    const key = this.openKey();
    if (key) this.#reviewed.update((seen) => new Set([...seen, key]));
  }

  protected addQuestion(): void {
    if (this.model().questions.length >= QUIZ_LIMITS.questions) return;
    const question = blankQuestion();
    this.model.update((m) => ({ ...m, questions: [...m.questions, question] }));
    this.open(question.key);
  }

  protected async removeQuestion(question: QuestionDraft, index: number): Promise<void> {
    if (hasContent(question)) {
      const confirmed = await firstValueFrom(
        this.#confirmation.confirm({
          title: this.t('question.removeTitle'),
          message: this.t('question.removeConfirm', { number: index + 1 }),
          confirmText: this.t('question.remove'),
        }),
      );
      if (!confirmed) return;
    }
    this.openKey.set(null);
    this.model.update((m) => removeQuestion(m, question.key));
    const next = this.model().questions[Math.min(index, this.model().questions.length - 1)];
    this.#afterRender(() =>
      this.#host.nativeElement
        .querySelector<HTMLElement>(next ? `#quiz-question-${next.key}` : '[data-add-question]')
        ?.focus(),
    );
  }

  protected async save(): Promise<void> {
    if (this.saving() || !this.ready()) return;
    this.quizForm().markAsTouched();
    if (this.quizForm().invalid()) {
      this.#focusInvalid();
      return;
    }
    const sent = this.model();
    const id = this.savedId();
    const holding = this.#holding;
    this.saving.set(true);
    try {
      const body = toPayload(sent);
      const saved = await firstValueFrom(
        id
          ? this.#http.patch<QuizDetail>(`/api/v1/quizzes/${id}`, body)
          : this.#http.post<QuizDetail>('/api/v1/quizzes', body),
      );
      // The person has gone on to another quiz: what is on the page isn't this one.
      if (this.#holding !== holding) return this.#toast.showSuccess(this.t('editor.saved'));
      // Ids only: what was typed meanwhile, the open question and the focus stay.
      const ids = savedIds(sent, saved);
      this.model.update((m) => applyIds(m, ids));
      this.#baseline.set(applyIds(sent, ids));
      this.#reviewed.update((seen) => new Set([...seen, ...sent.questions.map((q) => q.key)]));
      this.course.set(saved.course);
      this.savedId.set(saved.id);
      this.#toast.showSuccess(this.t('editor.saved'));
      if (!id) await this.#moveTo(saved.id, holding);
    } catch (error) {
      this.#toast.showError(apiErrorMessage(error, this.t('editor.saveFailed')));
    } finally {
      this.saving.set(false);
    }
  }

  /** The new quiz takes its address, unless the person is leaving. */
  async #moveTo(id: string, holding: string): Promise<void> {
    // A second navigation would replace theirs while they answer.
    if (this.#asked && (await this.#asked)) return;
    if (this.#destroyed || this.#holding !== holding) return;
    this.#holding = id;
    this.#created.set(id);
    await this.#router.navigate(['/quizzes', id], { replaceUrl: true });
  }

  /** To the first field that stops the save, opening its question if it is in one. */
  #focusInvalid(): void {
    if (this.quizForm.title().invalid()) return this.#focusField('[data-field="title"]');
    if (this.quizForm.courseId().invalid()) return this.#focusField('[data-field="course"] input');
    for (const [i, question] of this.model().questions.entries()) {
      const field = this.quizForm.questions[i];
      const option = question.options.findIndex((_, j) => field.options[j].option().invalid());
      const target = field.points().invalid()
        ? `points-${question.key}`
        : option >= 0
          ? `option-${question.options[option].key}`
          : null;
      if (!target) continue;
      if (this.openKey() !== question.key) this.toggle(question.key);
      return this.#focusField(`[data-field="${target}"]`);
    }
  }

  #focusField(selector: string): void {
    this.#afterRender(() => this.#host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }

  #afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.#injector });
  }

  protected async remove(): Promise<void> {
    const confirmed = await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('remove.title'),
        message: this.t('remove.confirm', { title: this.#baseline().title }),
        confirmText: this.t('remove.action'),
      }),
    );
    if (!confirmed) return;
    try {
      await firstValueFrom(this.#http.delete(`/api/v1/quizzes/${this.savedId()}`));
      this.#leaving = true;
      this.#toast.showSuccess(this.t('remove.done'));
      await this.#router.navigate(['/quizzes']);
    } catch (error) {
      this.#toast.showError(apiErrorMessage(error, this.t('remove.failed')));
    }
  }

  /** Leaving with unsaved changes asks first; closing or reloading the tab is covered by `beforeunload`. */
  canLeave(nextUrl = ''): boolean | Observable<boolean> {
    // The address of the quiz on the page, which a new one takes after its first save: nothing is left.
    if (nextUrl.split(/[?#]/)[0] === `/quizzes/${this.#holding}`) return true;
    if (this.#leaving || !this.ready() || !this.dirty()) return true;
    const answer = firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('editor.leaveTitle'),
        message: this.t('editor.leaveMessage'),
        confirmText: this.t('editor.leave'),
        cancelText: this.t('editor.stay'),
        severity: 'warning',
      }),
    ).then(Boolean);
    this.#asked = answer;
    void answer.finally(() => {
      if (this.#asked === answer) this.#asked = null;
    });
    return from(answer);
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.#leaving || !this.ready() || !this.dirty()) return;
    event.preventDefault();
    event.returnValue = '';
  }
}
