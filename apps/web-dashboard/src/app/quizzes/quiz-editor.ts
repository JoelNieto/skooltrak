import {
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
  UiCheckbox,
  UiChoice,
  UiField,
  UiInput,
  UiRowAction,
  UiRowActions,
  UiTab,
  UiTabContent,
  UiTabList,
  UiTabPanel,
  UiTabs,
} from '#/ui';
import { Location } from '@angular/common';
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
import { applyEach, disabled, form, FormField, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import type { QuizCourseRef, QuizDetail, QuizGroup } from '@/api-client-dashboard';
import {
  cleanRichText,
  isQuizPoints,
  isQuizTimeLimit,
  QUIZ_LIMITS,
  quizQuestionIssues,
  QuizQuestionIssue,
  QuizQuestionKind,
} from '@/shared';
import { firstValueFrom, from, Observable } from 'rxjs';
import Auth from '../auth/auth';
import { apiErrorMessage } from '../core/api-error-message';
import { wallClockIn } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { loadErrorText } from '../core/load-error-text';
import { mediaQuery } from '../core/media-query';
import Store from '../core/store';
import { isValidId } from '../core/validators';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizCourseCombobox } from './quiz-course-combobox';
import type { QuizLeaveGuarded } from './quiz-editor-leave';
import {
  applyIds,
  blankQuestion,
  blankQuiz,
  duplicateQuestion,
  fromDetail,
  hasContent,
  moveQuestion,
  plainText,
  QuestionDraft,
  QuizDraftState,
  removeQuestion,
  savedIds,
  snapshot,
  toPaper,
  toPayload,
  totalPoints,
  updateQuestion,
  withKey,
} from './quiz-editor-state';
import { quizKeyCorrector } from './quiz-key';
import { quizCopier } from './quiz-copy';
import { QuizPreview } from './quiz-preview';
import { focusMoved, QuizQuestionForm } from './quiz-question-form';
import { QuizResultsTab } from './quiz-results-tab';
import { quizScheduler } from './quiz-schedule';
import { MissingItem, missingItems, nextWindow } from './quiz-schedule-state';
import { QuizScheduleTab } from './quiz-schedule-tab';
import { QuizStateBadge } from './quiz-state-badge';

/** The address of a quiz not saved yet. */
const NEW = 'new';

/** What `GET /api/v1/courses/:id` says of a course that a new quiz is asked for. */
type AskedCourse = { id: string; name: string; schoolId: string; viewer?: { kind: string } };

type Tab = 'questions' | 'schedule' | 'results';

/** Writing a quiz, new or saved (FR-ACA-004.2, .3), scheduling it (FR .6, .7) and its results (FR .15). */
@Component({
  selector: 'app-quiz-editor',
  imports: [
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    FormField,
    Icon,
    QuizCourseCombobox,
    QuizPreview,
    QuizQuestionForm,
    QuizResultsTab,
    QuizScheduleTab,
    QuizStateBadge,
    RouterLink,
    Skeleton,
    TextEditor,
    UiCheckbox,
    UiChoice,
    UiField,
    UiInput,
    UiRowActions,
    UiTab,
    UiTabContent,
    UiTabList,
    UiTabPanel,
    UiTabs,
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
      @if (previewing()) {
        <app-quiz-preview
          [quizTitle]="heading()"
          [course]="courseName()"
          [instructions]="instructions()"
          [totals]="totals()"
          [questions]="paper()"
          [oneAtATime]="model().oneAtATime"
          (back)="closePreview()"
        />
      }
      <!-- Hidden rather than removed while previewing: the editors, the scroll and the focus have somewhere to return. -->
      <div [hidden]="previewing()">
      <p class="sr-only" aria-live="polite" data-testid="quiz-announcement">{{ announcement() }}</p>
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <h1 class="min-w-0 text-2xl font-semibold [overflow-wrap:anywhere]">{{ heading() }}</h1>
        <app-quiz-state-badge [state]="detail()?.state ?? 'DRAFT'" />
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
          @if (!phone()) {
            <button uiButton type="button" data-preview-button (click)="openPreview()">
              <ui-icon name="eye" /> {{ t('preview.action') }}
            </button>
          }
          <ui-row-actions
            class="max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11"
            data-bar-menu
            [actions]="actions()"
            [label]="t('editor.moreActions')"
            (action)="onAction($event)"
          />
          <button uiButton variant="primary" type="button" class="max-sm:min-h-11" [loading]="saving()" (click)="save()">
            {{ t('editor.save') }}
          </button>
        </div>
      </div>

      <div uiTabs class="flex flex-col gap-4">
        <div
          uiTabList
          variant="line"
          class="[&_button]:min-h-11"
          [selectedTab]="activeTab()"
          (selectedTabChange)="selectTab($event)"
          [attr.aria-label]="t('tabs.label')"
        >
          <button uiTab value="questions">{{ t('tabs.questions') }}</button>
          <button uiTab value="schedule">{{ t('tabs.schedule') }}</button>
          <button uiTab value="results">{{ t('tabs.results') }}</button>
        </div>

        <!-- The panels of the draft are always rendered, outside their templates: the draft, the open question
             and the fields have somewhere to be while another tab shows. -->
        <div uiTabPanel value="questions">
          <ng-template uiTabContent />
          <section uiCard class="mb-4">
            <div uiCardBody class="flex flex-col gap-4">
              <h2 class="text-lg font-semibold">{{ t('editor.details') }}</h2>
              <ui-field [label]="t('editor.name')" [field]="quizForm.title" required>
                <input uiInput type="text" class="w-full max-sm:h-11" data-field="title" [formField]="quizForm.title" />
              </ui-field>
              <ui-field
                [label]="t('editor.course')"
                [field]="quizForm.courseId"
                [hint]="scheduled() ? t('schedule.courseLocked') : undefined"
                required
              >
                <!-- A scheduled quiz keeps its course (BR .4): its name, to read. -->
                @if (scheduled()) {
                  <input uiInput type="text" class="w-full max-sm:h-11" data-field="course" readonly [value]="courseName()" />
                } @else {
                  <app-quiz-course-combobox
                    data-field="course"
                    [course]="savedCourse()"
                    [formField]="quizForm.courseId"
                    (only)="chooseOnlyCourse($event)"
                  />
                }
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
              <!-- FR-ACA-004.24: part of the draft, also once the quiz is scheduled or started. -->
              <ui-choice
                class="[&_label]:flex [&_label]:min-h-11 [&_label]:items-center [&>input]:mt-3 [&>div]:pt-0"
                data-testid="quiz-share"
                [label]="t('editor.share')"
                [hint]="t('editor.shareHint')"
              >
                <input type="checkbox" uiCheckbox [formField]="quizForm.shared" />
              </ui-choice>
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
                  <div class="flex scroll-mt-20 items-start" [id]="'quiz-head-' + question.key">
                  <h3 class="min-w-0 flex-1">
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
                          @if (excerpt(question); as text) {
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
                  <div class="flex shrink-0 items-center pt-2 pr-2">
                    <button
                      uiButton
                      variant="ghost"
                      iconOnly
                      type="button"
                      class="size-11 max-sm:hidden disabled:opacity-40"
                      data-move="up"
                      [disabled]="i === 0"
                      [attr.aria-label]="t('question.moveUpOf', { number: i + 1 })"
                      (click)="move(question.key, i - 1, 'up')"
                    >
                      <ui-icon name="arrow-up" />
                    </button>
                    <button
                      uiButton
                      variant="ghost"
                      iconOnly
                      type="button"
                      class="size-11 max-sm:hidden disabled:opacity-40"
                      data-move="down"
                      [disabled]="i === model().questions.length - 1"
                      [attr.aria-label]="t('question.moveDownOf', { number: i + 1 })"
                      (click)="move(question.key, i + 1, 'down')"
                    >
                      <ui-icon name="arrow-down" />
                    </button>
                    <ui-row-actions
                      class="[&_button]:min-h-11 [&_button]:min-w-11"
                      [actions]="questionActions(i)"
                      [label]="t('question.actionsFor', { number: i + 1 })"
                      (action)="onQuestionAction($event, question, i)"
                    />
                  </div>
                  </div>
                  <!-- A started quiz keeps its questions, but its answer key can be fixed (BR .5). -->
                  @if (fixable().get(question.id); as stored) {
                    <div class="pr-4 pb-3 pl-10">
                      <button
                        uiButton
                        type="button"
                        class="max-sm:min-h-11"
                        data-fix-key
                        [disabled]="saving()"
                        [attr.aria-label]="t('key.actionFor', { number: i + 1 })"
                        (click)="fixKey(stored, i + 1)"
                      >
                        {{ t('key.action') }}
                      </button>
                    </div>
                  }
                  @if (openKey() === question.key) {
                    <div uiCardBody class="pt-0" [id]="'quiz-panel-' + question.key">
                      <app-quiz-question-form
                        [field]="quizForm.questions[i]"
                        [number]="i + 1"
                        [issues]="issuesOf(question)"
                        (edit)="edit(question.key, $event)"
                        (moved)="announceMove('question.optionMoved', $event.number, $event.position)"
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
        </div>

        <div uiTabPanel value="schedule">
          <ng-template uiTabContent />
          <app-quiz-schedule-tab
            [quiz]="detail()"
            [timeLimit]="quizForm.timeLimitMinutes"
            [oneAtATime]="quizForm.oneAtATime"
            [showAnswers]="quizForm.showAnswers"
            [written]="written()"
            [missing]="missing()"
            [courseChanged]="courseChanged()"
            [saving]="saving()"
            [grades]="grades()"
            [active]="activeTab() === 'schedule'"
            (save)="save()"
            (schedule)="openScheduler($event)"
            (remove)="unschedule($event)"
            (fix)="fix($event)"
          />
        </div>

        <div uiTabPanel value="results">
          <ng-template uiTabContent />
          <!-- Only while it shows, so that coming back to it reads the results again. -->
          @if (activeTab() === 'results') {
            <app-quiz-results-tab
              [quiz]="detail()"
              [groupId]="group()"
              [grades]="grades()"
              (groupChange)="selectGroup($event)"
              (schedule)="selectTab('schedule')"
              (changed)="reloadDetail()"
            />
          }
        </div>
      </div>
      </div>
    } @else if (quiz.error()) {
      <div class="flex flex-col items-start gap-3 py-6" role="alert">
        <p class="text-lg font-semibold">{{ errorText() }}</p>
        <div class="flex flex-wrap gap-2">
          @if (!notFound()) {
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
  /** `?preview=true`: the address of the preview, so that the browser's Back returns to writing. */
  readonly preview = input<string>();
  /** `?tab=schedule`: in the address, so that a reload and the browser's Back keep the place. */
  readonly tab = input<string>();
  /** `?group=`: the group of the results. */
  readonly group = input<string>();
  /** `?course=<id>` on a new quiz: the course it was asked for from. */
  readonly course = input<string>();
  readonly #store = inject(Store);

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
  private readonly courseField = viewChild(QuizCourseCombobox);
  private readonly previewPage = viewChild(QuizPreview);
  private readonly scheduleTab = viewChild(QuizScheduleTab);
  readonly #auth = inject(Auth);
  /** Who writes grades is offered to count the quiz for one (ACA-004 FR .18). */
  protected readonly grades = computed(() => this.#auth.hasPermission('MANAGE_GRADES'));
  readonly #scheduler = quizScheduler();
  readonly #location = inject(Location);
  readonly #copy = quizCopier();
  readonly #keys = quizKeyCorrector();
  /** Below Tailwind's `sm` the preview is in the bar's menu, not a button. */
  protected readonly phone = mediaQuery('(max-width: 639.98px)');
  /** A new quiz that was reloaded on its preview has nothing to show: its draft is gone. */
  readonly #stalePreview = signal(false);
  protected readonly previewing = computed(
    () => this.preview() === 'true' && this.ready() && !this.#stalePreview(),
  );
  protected readonly announcement = signal('');
  /** The preview's history entry was added by this page, so going back leaves it. */
  #openedPreview = false;
  #wasPreviewing = false;
  #scroll = 0;
  /** A first save that answered during the preview: the address changes once it is closed. */
  #pendingAddress: { id: string; holding: string } | null = null;
  #saveInFlight: Promise<void> | null = null;

  protected readonly courseName = computed(() =>
    this.scheduled() ? (this.detail()?.course.name ?? '') : (this.courseField()?.selectedName() ?? ''),
  );
  protected readonly instructions = computed(() => cleanRichText(this.model().details));
  protected readonly paper = computed(() => toPaper(this.model()));

  protected readonly model = signal<QuizDraftState>(blankQuiz());
  /** The draft as the server has it: what differs from it is unsaved. */
  readonly #baseline = signal<QuizDraftState>(this.model());
  protected readonly savedId = signal('');
  protected readonly savedCourse = signal<QuizCourseRef | null>(null);
  protected readonly openKey = signal<string | null>(null);
  /** Questions that have been left or saved: only they say what they are missing. */
  readonly #reviewed = signal<ReadonlySet<string>>(new Set());
  protected readonly saving = signal(false);
  /** The quiz as the server last answered it: its state, groups and locks. The draft is apart. */
  protected readonly detail = signal<QuizDetail | null>(null);
  protected readonly scheduled = computed(() => !!this.detail()?.groups.some((group) => group.schedule));
  /** The tab without `?tab=`: a quiz that had closed when it was read opens on its results. */
  readonly #defaultTab = signal<Tab>('questions');
  protected readonly activeTab = computed((): Tab => {
    const tab = this.tab();
    return tab === 'questions' || tab === 'schedule' || tab === 'results' ? tab : this.#defaultTab();
  });
  /** The closed questions whose answer key can be corrected: those of a quiz that has started. */
  protected readonly fixable = computed(() => {
    const quiz = this.detail();
    const closed = quiz?.started ? quiz.questions.filter((q) => q.type !== 'TEXT') : [];
    return new Map(closed.map((q) => [q.id, q]));
  });
  protected readonly written = computed(() => this.model().questions.some((q) => q.type === 'TEXT'));
  /** Where each tab was scrolled to when it was left. */
  #tabScroll: Partial<Record<Tab, number>> = {};
  #shownTab: Tab | null = null;
  protected readonly missing = computed(() => missingItems(this.model()));
  protected readonly courseChanged = computed(() => {
    const saved = this.detail();
    return !!saved && this.model().courseId !== saved.course.id;
  });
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
  readonly #askedCourse = httpResource<AskedCourse>(() => {
    const course = this.course();
    return this.id() === NEW && isValidId(course) ? `/api/v1/courses/${course}` : undefined;
  });
  protected readonly notFound = computed(() => (this.quiz.error() as HttpErrorResponse | undefined)?.status === 404);
  protected readonly errorText = loadErrorText(
    () => this.quiz.error(),
    this.#i18n.language,
    () => this.t(this.notFound() ? 'editor.notFound' : 'editor.loadFailed'),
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
    disabled(path.timeLimitMinutes, () => !!this.detail()?.started);
    validate(path.timeLimitMinutes, ({ value }) =>
      value() === null || isQuizTimeLimit(value())
        ? undefined
        : { kind: 'timeLimit', message: this.t('schedule.timeLimitInvalid', { max: QUIZ_LIMITS.maxTimeLimit }) },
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
    { id: 'preview', label: this.t('preview.action'), icon: 'eye', hidden: !this.phone() },
    { id: 'copy', label: this.t('copy.action'), icon: 'copy', hidden: !this.savedId() },
    { id: 'delete', label: this.t('remove.action'), icon: 'trash-2', tone: 'danger', hidden: !this.savedId() },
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
    effect(() => {
      const course = loaded(this.#askedCourse);
      if (course) untracked(() => this.#presetAsked(course));
    });
    effect(() => {
      const tab = this.activeTab();
      const ready = this.ready();
      untracked(() => ready && this.#showTab(tab));
    });
    effect(() => {
      const on = this.previewing();
      untracked(() => this.#showPreview(on));
    });
    effect(() => {
      if (this.preview() !== 'true') untracked(() => this.#stalePreview.set(false));
    });
  }

  /** Another address: an empty draft, or nothing until the quiz arrives. */
  #start(id: string): void {
    if (id === this.#holding) return;
    this.#holding = id;
    this.#leaving = false;
    this.#created.set('');
    this.savedId.set('');
    this.savedCourse.set(null);
    this.ready.set(false);
    this.#copy.close();
    this.#keys.close();
    this.announcement.set('');
    this.#pendingAddress = null;
    this.#openedPreview = false;
    this.#wasPreviewing = false;
    this.#scroll = 0;
    this.#scheduler.close();
    this.detail.set(null);
    this.#defaultTab.set('questions');
    this.#tabScroll = {};
    this.#shownTab = null;
    if (id !== NEW) return;
    if (this.preview() === 'true') {
      this.#stalePreview.set(true);
      void this.#router.navigate(['/quizzes', NEW], { replaceUrl: true });
    }
    const draft = { ...blankQuiz(), courseId: this.#onlyCourse };
    this.#hold(draft, draft.questions[0].key, new Set());
  }

  /** Once per address: a later answer must not overwrite what is being typed. */
  #load(quiz: QuizDetail): void {
    if (this.ready() || quiz.id !== this.id()) return;
    const draft = fromDetail(quiz);
    this.savedId.set(quiz.id);
    this.savedCourse.set(quiz.course);
    this.detail.set(quiz);
    this.#defaultTab.set(quiz.state === 'CLOSED' || quiz.state === 'PUBLISHED' ? 'results' : 'questions');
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

  protected excerpt(question: QuestionDraft): string {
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
    this.#preset(courseId);
  }

  /** A course chosen for the teacher, so it isn't a change of theirs. */
  #preset(courseId: string): void {
    if (this.id() !== NEW || this.model().courseId) return;
    this.model.update((m) => ({ ...m, courseId }));
    this.#baseline.update((m) => ({ ...m, courseId }));
  }

  /** Only one the teacher could choose here: one they work on, of the school on screen. */
  #presetAsked({ id, name, schoolId, viewer }: AskedCourse): void {
    if (viewer?.kind !== 'STAFF' || schoolId !== this.#store.currentSchoolId() || this.model().courseId) return;
    // The list may not bring it: its name is shown anyway.
    this.savedCourse.set({ id, name });
    this.#preset(id);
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

  protected questionActions(index: number): UiRowAction[] {
    const first = index === 0;
    const last = index === this.model().questions.length - 1;
    const full = this.model().questions.length >= QUIZ_LIMITS.questions;
    return [
      { id: 'up', label: this.t('question.moveUp'), icon: 'arrow-up', disabled: first },
      { id: 'down', label: this.t('question.moveDown'), icon: 'arrow-down', disabled: last },
      { id: 'top', label: this.t('question.moveTop'), icon: 'arrow-up', disabled: first },
      { id: 'bottom', label: this.t('question.moveBottom'), icon: 'arrow-down', disabled: last },
      { id: 'duplicate', label: this.t('question.duplicate'), icon: 'copy', disabled: full },
      { id: 'delete', label: this.t('question.remove'), icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onQuestionAction(action: string, question: QuestionDraft, index: number): void {
    const { key } = question;
    if (action === 'up') this.move(key, index - 1, null);
    if (action === 'down') this.move(key, index + 1, null);
    if (action === 'top') this.move(key, 0, null);
    if (action === 'bottom') this.move(key, this.model().questions.length - 1, null);
    if (action === 'duplicate') this.#duplicate(key, index);
    if (action === 'delete') void this.removeQuestion(question, index);
  }

  protected move(key: string, to: number, used: 'up' | 'down' | null): void {
    const from = this.model().questions.findIndex((q) => q.key === key);
    this.model.update((m) => moveQuestion(m, key, to));
    this.announceMove('question.moved', from + 1, to + 1);
    this.#afterRender(() => {
      const head = this.#host.nativeElement.querySelector(`#quiz-head-${key}`);
      head?.scrollIntoView?.({ block: 'nearest' });
      focusMoved(head, used);
    });
  }

  protected announceMove(text: 'question.moved' | 'question.optionMoved', number: number, position: number): void {
    this.#announce(() => this.t(text, { number, position }));
  }

  #announce(text: () => string): void {
    // Emptied first: a live region says nothing when the same words are written again.
    this.announcement.set('');
    this.#afterRender(() => this.announcement.set(text()));
  }

  #duplicate(key: string, index: number): void {
    const next = duplicateQuestion(this.model(), key);
    if (next === this.model()) return;
    this.model.set(next);
    this.open(next.questions[index + 1].key);
  }

  protected onAction(action: string): void {
    if (action === 'preview') this.openPreview();
    if (action === 'copy') this.#openCopy();
    if (action === 'delete') void this.remove();
  }

  protected openPreview(): void {
    this.#scroll = this.#scroller()?.scrollTop ?? 0;
    this.#openedPreview = true;
    void this.#router.navigate(['/quizzes', this.id()], {
      queryParams: { ...this.#tabParams(this.activeTab()), preview: true },
    });
  }

  protected closePreview(): void {
    if (this.#openedPreview) this.#location.back();
    // Reloaded on the preview: there is no earlier entry of this page to go back to.
    else {
      void this.#router.navigate(['/quizzes', this.id()], {
        queryParams: this.#tabParams(this.activeTab()),
        replaceUrl: true,
      });
    }
  }

  protected selectTab(tab: string | undefined): void {
    const next: Tab = tab === 'schedule' || tab === 'results' ? tab : 'questions';
    if (next !== this.activeTab()) void this.#goToTab(next);
  }

  protected selectGroup(group: string): void {
    void this.#router.navigate(['/quizzes', this.id()], {
      queryParams: { ...this.#tabParams('results'), group },
      replaceUrl: true,
    });
  }

  /** Reads the quiz's state and locks again. The draft stays as it is. */
  protected async reloadDetail(): Promise<void> {
    const holding = this.#holding;
    const quiz = await firstValueFrom(this.#http.get<QuizDetail>(`/api/v1/quizzes/${this.savedId()}`)).catch(
      () => null,
    );
    if (quiz && this.#holding === holding) this.detail.set(quiz);
  }

  #tabParams(tab: Tab): { tab?: Tab; group?: string } {
    const group = this.group();
    return { ...(tab !== this.#defaultTab() && { tab }), ...(tab === 'results' && group && { group }) };
  }

  async #goToTab(tab: Tab): Promise<void> {
    if (tab === this.activeTab()) return;
    // Read before the tab list hides the panel, which may shorten the page.
    this.#tabScroll[this.activeTab()] = this.#scroller()?.scrollTop ?? 0;
    this.#shownTab = null;
    await this.#router.navigate(['/quizzes', this.id()], { queryParams: this.#tabParams(tab) });
  }

  /** Back to where the tab was, also when the browser's Back changes it. */
  #showTab(tab: Tab): void {
    if (this.#shownTab && this.#shownTab !== tab) this.#tabScroll[this.#shownTab] = this.#scroller()?.scrollTop ?? 0;
    this.#shownTab = tab;
    const top = this.#tabScroll[tab];
    if (top === undefined) return;
    this.#afterRender(() => {
      const scroller = this.#scroller();
      if (scroller) scroller.scrollTop = top;
    });
  }

  /** To what stops the quiz from being scheduled, in the questions tab. */
  protected async fix({ key, codes }: MissingItem): Promise<void> {
    if (key) this.#reviewed.update((seen) => new Set([...seen, key]));
    await this.#goToTab('questions');
    if (key) return this.open(key);
    this.#focusField(codes.includes('NO_TITLE') ? '[data-field="title"]' : '[data-add-question]');
  }

  /** From the main button (`null`) or from one group's row. */
  protected openScheduler(group: QuizGroup | null): void {
    const saved = this.detail();
    // What can't be saved can't be scheduled.
    if (!saved || (this.dirty() && !this.#checkFields())) return;
    const holding = this.#holding;
    const groups = saved.groups.filter((each) => each.inCourse);
    const current = group?.schedule;
    const times = current
      ? {
          opensAt: wallClockIn(new Date(current.opensAt), saved.timezone),
          closesAt: wallClockIn(new Date(current.closesAt), saved.timezone),
        }
      : nextWindow(new Date(), saved.timezone);
    this.#scheduler.open(
      {
        quizId: saved.id,
        groups: groups.map(({ id, name, schedule }) => ({ id, name, schedule })),
        selected: group ? [group.id] : groups.filter((each) => !each.schedule).map((each) => each.id),
        // Published results keep their group's times until an administrator takes them back.
        published: groups.filter((each) => this.written() && each.schedule?.published).map((each) => each.id),
        answersShown: saved.showAnswers,
        // ISO instants: they sort as the times they stand for.
        lastClosing: saved.groups.flatMap((each) => each.schedule?.closesAt ?? []).sort().reverse()[0] ?? null,
        fixed: !!group,
        ...times,
        timezone: saved.timezone,
        openingLocked: !!current?.started,
        dirty: this.dirty,
        save: () => this.#saveUnsaved(),
      },
      (quiz) => {
        this.#toast.showSuccess(this.t('dialog.done'));
        if (this.#holding !== holding) return;
        this.detail.set(quiz);
        this.#announce(() => this.t('dialog.done'));
        this.#focusSchedule(group?.id ?? 'all');
      },
    );
  }

  protected async unschedule(group: QuizGroup): Promise<void> {
    const confirmed = await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('schedule.removeTitle'),
        message: this.t('schedule.removeConfirm', { group: group.name }),
        confirmText: this.t('schedule.remove'),
      }),
    );
    if (!confirmed) return;
    const holding = this.#holding;
    try {
      const quiz = await firstValueFrom(
        this.#http.delete<QuizDetail>(`/api/v1/quizzes/${this.savedId()}/schedules/${group.id}`),
      );
      this.#toast.showSuccess(this.t('schedule.removed'));
      if (this.#holding !== holding) return;
      this.detail.set(quiz);
      this.#announce(() => this.t('schedule.removed'));
      this.#focusSchedule(group.id);
    } catch (error) {
      this.#toast.showError(apiErrorMessage(error, this.t('schedule.removeFailed')));
    }
  }

  /** The group's button, or the main one when the group has none now. */
  #focusSchedule(target: string): void {
    this.#afterRender(() => {
      const host = this.#host.nativeElement;
      (
        host.querySelector<HTMLElement>(`[data-schedule="${target}"]`) ??
        host.querySelector<HTMLElement>('[data-schedule]')
      )?.focus();
    });
  }

  protected fixKey(question: QuizDetail['questions'][number], number: number): void {
    const holding = this.#holding;
    this.#keys.open({ quizId: this.savedId(), question }, number, (correct) => {
      this.#toast.showSuccess(this.t('key.done'));
      if (this.#holding !== holding) return;
      const ids = new Set(correct);
      // Only the key moves, in the draft and in what it is compared with: the rest stays as typed, and a
      // later save sends the key the server has.
      this.model.update((m) => withKey(m, question.id, ids));
      this.#baseline.update((m) => withKey(m, question.id, ids));
      this.detail.update(
        (quiz) =>
          quiz && {
            ...quiz,
            questions: quiz.questions.map((q) =>
              q.id === question.id
                ? { ...q, options: q.options.map((o) => ({ ...o, isCorrect: ids.has(o.id) })) }
                : q,
            ),
          },
      );
      this.#announce(() => this.t('key.done'));
    });
  }

  /** Focus and scroll on the way in and out of the preview. */
  #showPreview(on: boolean): void {
    if (on === this.#wasPreviewing) return;
    this.#wasPreviewing = on;
    if (!on) {
      const pending = this.#pendingAddress;
      this.#pendingAddress = null;
      if (pending) void this.#moveTo(pending.id, pending.holding);
    }
    this.#afterRender(() => {
      const scroller = this.#scroller();
      if (scroller) scroller.scrollTop = on ? 0 : this.#scroll;
      if (on) return this.previewPage()?.focus();
      const host = this.#host.nativeElement;
      (
        host.querySelector<HTMLElement>('[data-preview-button]') ??
        host.querySelector<HTMLElement>('[data-bar-menu] button')
      )?.focus({ preventScroll: true });
    });
  }

  /** The app's page scrolls inside `main`, not the document. */
  #scroller(): HTMLElement | null {
    return this.#host.nativeElement.closest('main');
  }

  #openCopy(): void {
    // What can't be saved can't be copied: the first wrong field gets the focus, as when saving.
    if (this.dirty() && !this.#checkFields()) return;
    const { title, courseId } = this.model();
    this.#copy.open({
      id: this.savedId(),
      title: title.trim(),
      courseId,
      course: this.savedCourse(),
      dirty: this.dirty,
      save: () => this.#saveUnsaved(),
    });
  }

  /** For a dialog that needs the quiz saved. A save already on its way goes first. */
  async #saveUnsaved(): Promise<void> {
    await this.#saveInFlight?.catch(() => undefined);
    if (this.dirty()) await this.#persist();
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
    if (this.openKey() === question.key) this.openKey.set(null);
    this.model.update((m) => removeQuestion(m, question.key));
    const next = this.model().questions[Math.min(index, this.model().questions.length - 1)];
    this.#afterRender(() =>
      this.#host.nativeElement
        .querySelector<HTMLElement>(next ? `#quiz-question-${next.key}` : '[data-add-question]')
        ?.focus(),
    );
  }

  protected async save(): Promise<void> {
    if (this.saving() || !this.ready() || !this.#checkFields()) return;
    try {
      await this.#persist();
    } catch (error) {
      this.#toast.showError(apiErrorMessage(error, this.t('editor.saveFailed')));
    }
  }

  /** Whether the fields allow a save; the first that doesn't gets the focus. */
  #checkFields(): boolean {
    this.quizForm().markAsTouched();
    if (!this.quizForm().invalid()) return true;
    this.#focusInvalid();
    return false;
  }

  /** Writes the draft as it is now. Rejects when the API does. */
  #persist(): Promise<void> {
    const write = this.#write()
      .catch((error: unknown) => {
        // The API lists what a scheduled quiz would be missing: every question says so.
        if (error instanceof HttpErrorResponse && error.error?.issues) {
          this.#reviewed.set(new Set(this.model().questions.map((q) => q.key)));
        }
        throw error;
      })
      .finally(() => {
        this.saving.set(false);
        this.#saveInFlight = null;
      });
    this.#saveInFlight = write;
    return write;
  }

  async #write(): Promise<void> {
    const sent = this.model();
    const id = this.savedId();
    const holding = this.#holding;
    this.saving.set(true);
    const { shared: chosen, ...content } = toPayload(sent);
    // A saved quiz's sharing is sent only when changed here: a page left open mustn't undo what was done elsewhere.
    const body = id && chosen === this.#baseline().shared ? content : { ...content, shared: chosen };
    const saved = await firstValueFrom(
      id
        ? this.#http.patch<QuizDetail>(`/api/v1/quizzes/${id}`, body)
        : this.#http.post<QuizDetail>('/api/v1/quizzes', body),
    );
    // The person has gone on to another quiz: what is on the page isn't this one.
    if (this.#holding !== holding) return this.#toast.showSuccess(this.t('editor.saved'));
    // Ids only: what was typed meanwhile, the open question and the focus stay.
    const ids = savedIds(sent, saved);
    // A move to another school's course ends private, whatever was sent (BR .21).
    const shared = !!saved.shared;
    this.model.update((m) => ({ ...applyIds(m, ids), ...(m.shared === sent.shared && { shared }) }));
    this.#baseline.set({ ...applyIds(sent, ids), shared });
    this.#reviewed.update((seen) => new Set([...seen, ...sent.questions.map((q) => q.key)]));
    this.savedCourse.set(saved.course);
    this.detail.set(saved);
    this.savedId.set(saved.id);
    this.#toast.showSuccess(this.t('editor.saved'));
    if (!id) await this.#moveTo(saved.id, holding);
  }

  /** The new quiz takes its address, unless the person is leaving. */
  async #moveTo(id: string, holding: string): Promise<void> {
    // A second navigation would replace theirs while they answer.
    if (this.#asked && (await this.#asked)) return;
    if (this.#destroyed || this.#holding !== holding) return;
    // Changing it under the preview would leave the entry behind it at the address of an empty quiz.
    if (this.preview() === 'true') {
      this.#pendingAddress = { id, holding };
      return;
    }
    this.#holding = id;
    this.#created.set(id);
    await this.#router.navigate(['/quizzes', id], { queryParams: this.#tabParams(this.activeTab()), replaceUrl: true });
  }

  /** To the first field that stops the save, in its tab, opening its question if it is in one. */
  #focusInvalid(): void {
    const questionsFine = this.quizForm.title().valid() && this.quizForm.courseId().valid() && this.quizForm.questions().valid();
    if (questionsFine && this.quizForm.timeLimitMinutes().invalid()) {
      void this.#goToTab('schedule').then(() => this.#focusField('[data-field="time-limit"]'));
      return;
    }
    void this.#goToTab('questions').then(() => this.#focusQuestions());
  }

  #focusQuestions(): void {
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

  /** The draft, or a choice in the grade card, which saves apart. */
  #unsaved(): boolean {
    return this.dirty() || !!this.scheduleTab()?.gradeDirty();
  }

  /** Leaving with unsaved changes asks first; closing or reloading the tab is covered by `beforeunload`. */
  canLeave(nextUrl = ''): boolean | Observable<boolean> {
    // The address of the quiz on the page, which a new one takes after its first save: nothing is left.
    if (nextUrl.split(/[?#]/)[0] === `/quizzes/${this.#holding}`) return true;
    if (this.#leaving || !this.ready() || !this.#unsaved()) return true;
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
    if (this.#leaving || !this.ready() || !this.#unsaved()) return;
    event.preventDefault();
    event.returnValue = '';
  }
}
