import {
  Alert,
  Badge,
  BadgeTone,
  Button,
  Card,
  CardBody,
  Confirmation,
  EmptyState,
  Formats,
  Icon,
  Meter,
  Skeleton,
  Toast,
  UiIconName,
  UiTable,
} from '#/ui';
import { NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { QuizDetail, QuizResults, QuizResultsQuestion, QuizResultsStudent } from '@/api-client-dashboard';
import type { QuizPublishReason, QuizStudentProgress } from '@/shared';
import { firstValueFrom } from 'rxjs';
import Auth from '../auth/auth';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { keptValue } from '../core/loaded';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { actionTitle, ExtensionAction, extensionAction, groupOf } from './quiz-extension';
import { QuizExtensionFlow } from './quiz-extension-flow';
import { QuizGradebookCard } from './quiz-gradebook-card';
import { plainText } from './quiz-editor-state';
import { differsFromReader } from './quiz-schedule-state';
import { scorePercent, scoreText } from './quiz-score';
import { QuizStateBadge } from './quiz-state-badge';
import { QuizStudentNotes } from './quiz-student-notes';

const PROGRESS_LOOK: Record<QuizStudentProgress, { tone: BadgeTone; icon: UiIconName }> = {
  HANDED_IN: { tone: 'success', icon: 'circle-check' },
  IN_PROGRESS: { tone: 'info', icon: 'pencil' },
  NOT_STARTED: { tone: 'neutral', icon: 'circle-minus' },
  MISSED: { tone: 'warning', icon: 'circle-alert' },
};

/** FR-ACA-004.15, .17: the *Resultados* tab, one scheduled group at a time, and publishing. */
@Component({
  selector: 'app-quiz-results-tab',
  imports: [
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    EmptyState,
    Icon,
    Meter,
    NgTemplateOutlet,
    QuizGradebookCard,
    QuizStateBadge,
    QuizStudentNotes,
    RouterLink,
    Skeleton,
    UiTable,
  ],
  host: { class: 'flex flex-col gap-4', '(document:visibilitychange)': 'onVisibility()' },
  providers: [QuizExtensionFlow],
  template: `
    <p class="sr-only" aria-live="polite" data-testid="results-announcement">{{ announcement() }}</p>
    @if (!scheduled()) {
      <div class="flex flex-col items-center gap-3">
        <lib-empty-state
          class="w-full"
          icon="chart-column"
          [title]="t('results.notScheduled')"
          [description]="t('results.notScheduledHint')"
        />
        <button uiButton variant="primary" type="button" class="min-h-11" (click)="schedule.emit()">
          {{ t('results.goSchedule') }}
        </button>
      </div>
    } @else {
      @if (data(); as data) {
        @if (data.groups.length > 1) {
          <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('results.group')">
            @for (each of data.groups; track each.id) {
              <button
                uiButton
                type="button"
                class="h-auto min-h-11 max-w-full flex-wrap py-1 aria-pressed:ring-2 aria-pressed:ring-action"
                [attr.aria-pressed]="each.id === selected()"
                (click)="groupChange.emit(each.id)"
              >
                <span class="min-w-0 [overflow-wrap:anywhere]">{{ each.name }}</span>
                <app-quiz-state-badge size="sm" [state]="each.state" />
              </button>
            }
          </div>
        }
      }
      @if (shown(); as data) {
        <section class="flex flex-col gap-3" data-testid="results-summary">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{{ groupName() }}</h2>
            @if (group()?.state === 'OPEN') {
              <button uiButton type="button" class="min-h-11" [loading]="results.isLoading()" (click)="refresh()">
                <ui-icon name="refresh-cw" /> {{ t('results.refresh') }}
              </button>
            }
          </div>
          @if (elsewhere()) {
            <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: quiz()!.timezone }) }}</p>
          }
          <dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            @for (figure of figures(); track figure.label) {
              <div class="rounded-lg border border-line bg-surface-1 p-3">
                <dt class="text-sm text-ink-muted">{{ figure.label }}</dt>
                <dd class="text-lg font-semibold">{{ figure.value }}</dd>
                @if (figure.note) {
                  <dd class="text-sm text-ink-muted" data-testid="results-graded">{{ figure.note }}</dd>
                }
              </div>
            }
          </dl>
        </section>

        <section uiCard data-testid="results-publishing">
          <div uiCardBody class="flex flex-col items-start gap-3">
            @if (!data.hasWritten) {
              <h2 class="text-lg font-semibold">{{ t('publish.automaticTitle') }}</h2>
              <p>
                {{ t('publish.automatic') }}
                {{ t(quiz()!.showAnswers ? 'publish.automaticShown' : 'publish.automaticHidden') }}
              </p>
            } @else if (data.publish.published) {
              <h2 class="flex items-center gap-2 text-lg font-semibold">
                <ui-icon name="circle-check-big" class="text-base text-success" /> {{ t('publish.publishedTitle') }}
              </h2>
              <p data-testid="results-published-by">{{ publishedText() }}</p>
              @if (isAdmin()) {
                <button uiButton type="button" class="min-h-11" [loading]="busy()" (click)="withdraw()">
                  <ui-icon name="undo-2" /> {{ t('publish.withdraw') }}
                </button>
              }
            } @else {
              <h2 class="text-lg font-semibold">{{ t('publish.title') }}</h2>
              <p>
                {{ t('publish.willShow', { group: groupName() }) }}
                {{ t(quiz()!.showAnswers ? 'publish.answersToo' : 'publish.noAnswers') }}
                {{ t('publish.final') }}
              </p>
              @if (reasons().length) {
                <div uiAlert tone="info" class="flex w-full flex-col items-start gap-1" id="results-publish-why">
                  <p class="font-semibold">{{ t('publish.why') }}</p>
                  <ul class="list-disc pl-5">
                    @for (reason of reasons(); track reason) {
                      <li>{{ reason }}</li>
                    }
                  </ul>
                </div>
              }
            }
            <!-- While answers wait, grading them comes first. -->
            @if (data.totals.leftToGrade) {
              <a
                uiButton
                variant="primary"
                class="min-h-11"
                data-testid="results-grade"
                [routerLink]="['/quizzes', quiz()!.id, 'grade']"
                [queryParams]="{ group: selected() }"
              >
                <ui-icon name="pencil" class="text-sm" /> {{ t('grade.action') }}
              </a>
            }
            @if (data.hasWritten && !data.publish.published) {
              <button
                uiButton
                variant="primary"
                type="button"
                class="min-h-11"
                [loading]="busy()"
                [disabled]="!data.publish.canPublish"
                [attr.aria-describedby]="reasons().length ? 'results-publish-why' : null"
                (click)="publish()"
              >
                {{ t('publish.action') }}
              </button>
            }
            @if (!data.totals.leftToGrade && answeredWritten()) {
              <a
                uiButton
                class="min-h-11"
                data-testid="results-grade"
                [routerLink]="['/quizzes', quiz()!.id, 'grade']"
                [queryParams]="{ group: selected() }"
              >
                {{ t('grade.review') }}
              </a>
            }
          </div>
        </section>

        @if (grades()) {
          <app-quiz-gradebook-card
            [quizId]="quiz()!.id"
            [courseId]="quiz()!.course.id"
            [secondary]="
              !!data.totals.leftToGrade || (data.hasWritten && !data.publish.published && data.publish.canPublish)
            "
            [version]="gradebookVersion()"
            (schedule)="schedule.emit()"
          />
        }

        <section class="flex flex-col gap-3" data-testid="results-students">
          <h2 class="text-lg font-semibold">{{ t('results.students') }}</h2>
          @if (data.students.length) {
            <div uiCard class="overflow-x-auto">
              <table uiTable>
                <thead>
                  <tr>
                    <th>{{ t('results.name') }}</th>
                    <th class="max-sm:hidden">{{ t('results.status') }}</th>
                    <th class="max-sm:hidden">{{ t('results.submitted') }}</th>
                    <th class="max-sm:hidden">{{ t('results.score') }}</th>
                    <th class="max-sm:hidden">
                      <span class="sr-only">{{ t('list.actions') }}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of rows(); track row.student.studentId) {
                    @let student = row.student;
                    <tr
                      data-testid="results-student"
                      [class]="opens(student) ? 'cursor-pointer hover:bg-surface-2' : ''"
                      (click)="openRow($event, student)"
                    >
                      <td class="max-sm:w-full max-sm:[overflow-wrap:anywhere]">
                        @if (opens(student)) {
                          <a
                            class="link link-primary inline-flex min-h-11 items-center"
                            [routerLink]="['/quizzes', quiz()!.id, 'attempts', student.attemptId]"
                            >{{ student.firstName }} {{ student.fatherName }}</a
                          >
                        } @else {
                          <span class="inline-flex min-h-11 items-center">
                            {{ student.firstName }} {{ student.fatherName }}
                          </span>
                        }
                        <div class="flex flex-col items-start gap-1 pb-1 text-sm text-ink-muted sm:hidden">
                          <span uiBadge size="sm" class="gap-1" [tone]="look[student.status].tone">
                            <ui-icon [name]="look[student.status].icon" class="text-xs" />
                            {{ statusText(student.status) }}
                          </span>
                          @if (student.submittedAt) {
                            <span>{{ date(student.submittedAt) }}</span>
                            @if (student.autoSubmitted) {
                              <span>{{ t('results.byTime') }}</span>
                            }
                          }
                          @if (scoreOf(student); as score) {
                            <span class="font-medium">{{ score }}</span>
                          }
                          <app-quiz-student-notes
                            [student]="student"
                            [quizId]="quiz()!.id"
                            [groupClosesAt]="groupClosesAt()"
                            [timeZone]="data.timezone"
                            [totalPoints]="data.totalPoints"
                          />
                          <ng-container *ngTemplateOutlet="extend; context: { $implicit: row }" />
                        </div>
                      </td>
                      <td class="max-sm:hidden">
                        <span uiBadge class="gap-1 whitespace-nowrap" [tone]="look[student.status].tone">
                          <ui-icon [name]="look[student.status].icon" class="text-sm" />
                          {{ statusText(student.status) }}
                        </span>
                        <app-quiz-student-notes
                          class="mt-1"
                          [student]="student"
                          [quizId]="quiz()!.id"
                          [groupClosesAt]="groupClosesAt()"
                          [timeZone]="data.timezone"
                          [totalPoints]="data.totalPoints"
                        />
                      </td>
                      <td class="max-sm:hidden">
                        @if (student.submittedAt) {
                          {{ date(student.submittedAt) }}
                          @if (student.autoSubmitted) {
                            <span class="block text-sm text-ink-muted">{{ t('results.byTime') }}</span>
                          }
                        } @else {
                          —
                        }
                      </td>
                      <td class="max-sm:hidden">{{ scoreOf(student) || '—' }}</td>
                      <td class="text-right max-sm:hidden">
                        <ng-container *ngTemplateOutlet="extend; context: { $implicit: row }" />
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <ng-template #extend let-row>
              @if (row.action) {
                <button
                  uiButton
                  type="button"
                  class="min-h-11 text-ink-strong"
                  [attr.data-extend]="row.student.studentId"
                  [attr.aria-label]="row.label"
                  (click)="giveTime(row.student.studentId)"
                >
                  {{
                    t(
                      row.action.change
                        ? 'extension.change'
                        : row.action.kind === 'time'
                          ? 'extension.time'
                          : 'extension.chance'
                    )
                  }}
                </button>
              }
            </ng-template>
          } @else {
            <p class="text-ink-muted">{{ t('results.noStudents') }}</p>
          }
        </section>

        <section class="flex flex-col gap-3" data-testid="results-questions">
          <h2 class="text-lg font-semibold">{{ t('results.questions') }}</h2>
          <ol class="flex flex-col gap-2">
            @for (question of questionRows(); track question.id) {
              <li uiCard data-testid="results-question">
                <div uiCardBody class="flex flex-col gap-1">
                  <h3 class="font-semibold">{{ t('question.number', { number: question.number }) }}</h3>
                  <p class="truncate text-sm">{{ question.excerpt || t('paper.noText') }}</p>
                  @if (question.share !== null) {
                    <ui-meter
                      class="max-w-sm"
                      [value]="question.share"
                      [max]="1"
                      [label]="question.label"
                      [showLabel]="false"
                    />
                  }
                  <p class="text-sm font-medium">{{ question.result }}</p>
                  <p class="text-sm text-ink-muted">{{ question.answers }}</p>
                </div>
              </li>
            }
          </ol>
        </section>
      } @else if (results.error()) {
        <div class="flex flex-col items-start gap-3" role="alert">
          <p class="font-semibold">{{ errorText() }}</p>
          <button uiButton type="button" class="min-h-11" (click)="results.reload()">
            <ui-icon name="refresh-cw" /> {{ t('editor.retry') }}
          </button>
        </div>
      } @else {
        <div class="flex flex-col gap-3" role="status">
          <span class="sr-only">{{ t('results.loading') }}</span>
          <span uiSkeleton class="h-24 w-full"></span>
          <span uiSkeleton class="h-48 w-full"></span>
        </div>
      }
    }
  `,
})
export class QuizResultsTab {
  /** The quiz as the server has it; null until the first save. */
  readonly quiz = input.required<QuizDetail | null>();
  /** `?group=`: the group whose results show; without one, the API's first. */
  readonly groupId = input<string>();
  /** The person writes grades, so the scores can go to the gradebook (ACA-004 FR .18). */
  readonly grades = input(false);

  /** To the *Programación* tab. */
  readonly schedule = output<void>();
  readonly groupChange = output<string>();
  /** Publishing, or taking it back, changes what the quiz's page says. */
  readonly changed = output<void>();

  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #confirmation = inject(Confirmation);
  readonly #formats = inject(Formats);
  readonly #auth = inject(Auth);
  readonly #i18n = inject(I18n);
  readonly #extensions = inject(QuizExtensionFlow);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);
  protected readonly look = PROGRESS_LOOK;
  protected readonly busy = signal(false);
  protected readonly announcement = signal('');
  /** Goes up when what the gradebook card says may have changed. */
  protected readonly gradebookVersion = signal(0);
  protected readonly isAdmin = computed(() => this.#auth.isAdmin());

  protected readonly scheduled = computed(() => !!this.quiz()?.groups.some((group) => group.schedule));
  /** The address may name anything; only a scheduled group is asked for. */
  readonly #asked = computed(() => {
    const asked = this.groupId();
    return this.quiz()?.groups.some((group) => group.id === asked && group.schedule) ? asked : undefined;
  });
  readonly #quizId = computed(() => this.quiz()?.id);

  protected readonly results = httpResource<QuizResults>(() => {
    const id = this.#quizId();
    if (!id || !this.scheduled()) return undefined;
    const classGroupId = this.#asked();
    const url = `/api/v1/quizzes/${id}/results`;
    return classGroupId ? { url, params: { classGroupId } } : { url };
  });
  /** Kept while another group loads, so that the choice of groups stays. */
  protected readonly data = keptValue(this.results, this.#quizId);
  protected readonly selected = computed(() => this.#asked() ?? this.data()?.classGroupId);
  /** The results of the chosen group, once they are here. */
  protected readonly shown = computed(() => {
    const data = this.data();
    return data && data.classGroupId === this.selected() ? data : undefined;
  });
  protected readonly errorText = loadErrorText(
    () => this.results.error(),
    this.#i18n.language,
    () => this.t('results.loadFailed'),
  );

  protected readonly group = computed(() => this.data()?.groups.find((each) => each.id === this.selected()));
  protected readonly groupName = computed(() => this.group()?.name ?? '');
  protected readonly elsewhere = computed(() => {
    const zone = this.quiz()?.timezone;
    return !!zone && differsFromReader(zone);
  });

  protected readonly groupClosesAt = computed(() => {
    const data = this.shown();
    return (data && groupOf(data)?.closesAt) ?? '';
  });
  protected readonly rows = computed(() => {
    const now = Date.now();
    const closesAt = this.groupClosesAt();
    return (this.shown()?.students ?? []).map((student) => {
      const action: ExtensionAction | null = extensionAction(student, closesAt, now);
      const name = `${student.firstName} ${student.fatherName}`;
      return { student, action, label: action ? this.t(actionTitle(action), { name }) : '' };
    });
  });

  /** Some student handed in a written question with a row: there is something to read again. */
  protected readonly answeredWritten = computed(
    () => !!this.shown()?.questions.some((q) => q.type === 'TEXT' && q.answered),
  );

  protected readonly figures = computed(() => {
    const data = this.shown();
    if (!data) return [];
    const { totals, average, totalPoints } = data;
    const formats = this.#formats.current();
    const number = (value: number) => formats.number(value);
    const closed = this.group()?.state === 'CLOSED' || this.group()?.state === 'PUBLISHED';
    // The average counts only the attempts that have a score: says so while some don't.
    const scored = data.students.filter((s) => s.status === 'HANDED_IN' && s.score !== null).length;
    const partly = average !== null && scored < totals.handedIn;
    return [
      {
        label: this.t('results.handedIn'),
        value: this.t('results.of', { count: number(totals.handedIn), total: number(totals.students) }),
        note: '',
      },
      { label: this.t('progress.IN_PROGRESS'), value: number(totals.inProgress), note: '' },
      {
        label: this.t(closed ? 'progress.MISSED' : 'progress.NOT_STARTED'),
        // Once closed, who has a chance ahead hasn't missed it.
        value: number(closed ? data.students.filter((s) => s.status === 'MISSED').length : totals.notStarted),
        note: '',
      },
      {
        label: this.t('results.average'),
        value:
          average === null
            ? this.t(totals.handedIn ? 'results.waiting' : 'results.noData')
            : `${scoreText(formats, average, totalPoints)} · ${scorePercent(formats, average, totalPoints)}`,
        note: partly
          ? this.t(scored === 1 ? 'results.oneGraded' : 'results.manyGraded', {
              count: number(scored),
              total: number(totals.handedIn),
            })
          : '',
      },
    ];
  });

  protected readonly questionRows = computed(() => {
    const data = this.shown();
    if (!data) return [];
    return data.questions.map((question) => this.#questionRow(question, data.totals.handedIn));
  });

  protected readonly reasons = computed(() => (this.shown()?.publish.reasons ?? []).map((r) => this.#reason(r)));

  protected readonly publishedText = computed(() => {
    const publish = this.shown()?.publish;
    if (!publish?.publishedAt) return '';
    const when = this.date(publish.publishedAt);
    return publish.publishedBy
      ? this.t('publish.when', { when, name: publish.publishedBy })
      : this.t('publish.whenOnly', { when });
  });

  /** Said once the refresh that was asked for has arrived. */
  #refreshing = false;

  constructor() {
    effect(() => {
      if (this.results.status() !== 'resolved' || !this.#refreshing) return;
      this.#refreshing = false;
      untracked(() => this.announcement.set(this.t('results.refreshed')));
    });
  }

  protected date(instant: string): string {
    return this.#formats.current().weekdayDateTime(instant, { timeZone: this.quiz()?.timezone });
  }

  protected statusText(status: QuizStudentProgress): string {
    return this.t(`progress.${status}`);
  }

  protected opens(student: QuizResultsStudent): boolean {
    return student.status === 'HANDED_IN' && !!student.attemptId;
  }

  /** The whole row of a handed-in attempt opens it; its link does so by itself. */
  protected openRow(event: Event, student: QuizResultsStudent): void {
    if (!this.opens(student) || (event.target as HTMLElement).closest('a, button')) return;
    void this.#router.navigate(['/quizzes', this.quiz()?.id, 'attempts', student.attemptId]);
  }

  /** '' for who hasn't handed it in. */
  protected scoreOf({ status, score, leftToGrade }: QuizResultsStudent): string {
    if (status !== 'HANDED_IN') return '';
    if (score === null) {
      if (!leftToGrade) return this.t('results.waiting');
      return this.t(leftToGrade === 1 ? 'results.oneWaiting' : 'results.manyWaiting', { count: leftToGrade });
    }
    const formats = this.#formats.current();
    const total = this.shown()?.totalPoints ?? 0;
    return `${scoreText(formats, score, total)} · ${scorePercent(formats, score, total)}`;
  }

  protected giveTime(studentId: string): void {
    const quiz = this.quiz();
    const results = this.shown();
    if (!quiz || !results) return;
    this.announcement.set('');
    this.#extensions.open({
      quizId: quiz.id,
      studentId,
      results,
      showAnswers: quiz.showAnswers,
      updated: (fresh) => {
        // Another group may be on screen by now.
        if (this.selected() === fresh.classGroupId) this.results.set(fresh);
      },
      saved: (message) => {
        this.announcement.set(message);
        this.gradebookVersion.update((v) => v + 1);
      },
      closed: () => this.#focusAction(studentId),
    });
  }

  /** The row has its button twice, one per width: the one on screen. */
  #focusAction(studentId: string): void {
    afterNextRender(
      () => {
        const buttons = [...this.#host.nativeElement.querySelectorAll<HTMLElement>('[data-extend]')].filter(
          (button) => button.dataset['extend'] === studentId,
        );
        (buttons.find((b) => b.checkVisibility?.() ?? true) ?? buttons[0])?.focus();
      },
      { injector: this.#injector },
    );
  }

  protected refresh(): void {
    this.announcement.set('');
    this.#refreshing = true;
    this.results.reload();
    this.gradebookVersion.update((v) => v + 1);
  }

  protected onVisibility(): void {
    if (!document.hidden && this.scheduled()) this.results.reload();
  }

  protected async publish(): Promise<void> {
    const group = this.group();
    if (!group || this.busy() || !this.shown()?.publish.canPublish) return;
    const confirmed = await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('publish.title'),
        message: this.t('publish.confirm', { group: group.name }),
        confirmText: this.t('publish.action'),
        severity: 'warning',
      }),
    );
    if (confirmed) await this.#write('post', group.id, 'publish.done', 'publish.failed');
  }

  protected async withdraw(): Promise<void> {
    const group = this.group();
    if (!group || this.busy()) return;
    const confirmed = await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('publish.withdraw'),
        message: this.t('publish.withdrawConfirm', { group: group.name }),
        confirmText: this.t('publish.withdraw'),
      }),
    );
    if (confirmed) await this.#write('delete', group.id, 'publish.withdrawn', 'publish.withdrawFailed');
  }

  async #write(
    method: 'post' | 'delete',
    classGroupId: string,
    done: 'publish.done' | 'publish.withdrawn',
    failed: 'publish.failed' | 'publish.withdrawFailed',
  ): Promise<void> {
    const url = `/api/v1/quizzes/${this.quiz()?.id}/schedules/${classGroupId}/publish`;
    this.busy.set(true);
    try {
      const results = await firstValueFrom(
        method === 'post' ? this.#http.post<QuizResults>(url, {}) : this.#http.delete<QuizResults>(url),
      );
      // Another group may be on screen by now.
      if (this.selected() === results.classGroupId) this.results.set(results);
      this.#toast.showSuccess(this.t(done));
      this.announcement.set(this.t(done));
      this.gradebookVersion.update((v) => v + 1);
      this.changed.emit();
    } catch (error) {
      this.#toast.showError(apiErrorMessage(error, this.t(failed)));
      if ((error as HttpErrorResponse).status === 409) this.results.reload();
    } finally {
      this.busy.set(false);
    }
  }

  #reason(reason: QuizPublishReason): string {
    const totals = this.shown()?.totals;
    if (reason === 'NOT_CLOSED') {
      const closes = this.group()?.closesAt;
      return this.t('publish.notClosed', { when: closes ? this.date(closes) : '' });
    }
    if (reason === 'IN_PROGRESS') {
      // Who has more time than the group isn't waited for.
      const count = this.shown()?.publish.answering ?? 0;
      return this.t(count === 1 ? 'publish.stillOne' : 'publish.stillMany', { count });
    }
    if (reason === 'LEFT_TO_GRADE') {
      const count = totals?.leftToGrade ?? 0;
      if (!count) return this.t('publish.gradePending');
      return this.t(count === 1 ? 'publish.gradeOne' : 'publish.gradeMany', { count });
    }
    return this.t('publish.automatic');
  }

  #questionRow(question: QuizResultsQuestion, handedIn: number) {
    const { id, number, type, text, points, correctShare, answered } = question;
    const formats = this.#formats.current();
    const written = type === 'TEXT';
    let result = this.t(written && handedIn ? 'results.waiting' : 'results.noData');
    let label = '';
    if (correctShare !== null) {
      const percent = formats.percent(correctShare, { maxFractionDigits: 0 });
      const average = formats.number(correctShare * points, { maxFractionDigits: 1 });
      const total = formats.number(points);
      result = written
        ? this.t('results.averagePoints', { points: average, total })
        : this.t('results.correct', { percent });
      label = written
        ? this.t('results.averageLabel', { number, points: average, total })
        : this.t('results.correctLabel', { number, percent });
    }
    return {
      id,
      number,
      excerpt: plainText(text),
      share: correctShare,
      result,
      label,
      answers: this.t(answered === 1 ? 'results.oneAnswer' : 'results.manyAnswers', {
        count: formats.number(answered),
      }),
    };
  }
}
