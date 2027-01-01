import {
  Alert,
  Badge,
  BadgeTone,
  Button,
  Card,
  CardBody,
  ChartPlaceholder,
  EmptyState,
  Icon,
  Meter,
  MeterTone,
  PageHeader,
  Spinner,
  StatCard,
  Formats,
} from '#/ui';
import { assignmentTypeOf, HomeAssignmentType, HomeWorkStatus, workStatusOf } from '@/shared';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import Auth from './auth/auth';
import { RecentChannelPosts } from './communication/recent-channel-posts';
import { atTime, capitalize, isoDayIn, oneDecimal, theTime } from './core/formatting';
import { I18n } from './core/i18n/i18n';
import { loaded } from './core/loaded';
import { HomeQuizzes } from './quizzes/home-quizzes';
import { STUDENT_TEXTS } from './students/i18n/student.texts';

type Ref = { id: string; name: string };

/** `GET /api/v1/home/student/today` (HOM-001 FR .12). */
type StudentSlot = {
  id: string;
  startTime: string;
  endTime: string;
  recess: boolean;
  remote: boolean;
  remoteLink: string;
  location: string;
  course: Ref;
  teacherName: string | null;
  state: 'LATER' | 'NOW' | 'PAST';
};
type StudentToday = {
  firstName: string;
  timezone: string;
  date: string;
  time: string;
  period: { id: string; name: string; endDate: string } | null;
  classGroup: Ref | null;
  now: StudentSlot | null;
  next: StudentSlot | null;
  slots: StudentSlot[];
};

/** `GET /api/v1/home/student/work` (HOM-001 FR .14). */
type StudentWorkItem = {
  assignmentId: string;
  title: string;
  type: HomeAssignmentType;
  requireSubmission: boolean;
  course: Ref;
  dueAt: string;
  status: HomeWorkStatus;
  /** The published score when CALIFICADA (FR-ACA-001.17). */
  score: number | null;
  submittedAt: string | null;
};
type StudentWork = { timezone: string; today: string; classGroup: Ref | null; items: StudentWorkItem[] };

type GradeBand = 'EXCELLENT' | 'PASSING' | 'BELOW';

/** `GET /api/v1/home/student/progress` (HOM-001 FR .13 .16 .17). */
type StudentProgress = {
  studentId: string;
  period: Ref | null;
  previousPeriod: Ref | null;
  scale: { maximum: number; minimumApproval: number; minimumExcellence: number } | null;
  average: { value: number | null; previous: number | null; delta: number | null };
  courses: { id: string; name: string; average: number | null; band: GradeBand | null }[];
  recentGrades: { id: string; title: string; course: Ref; score: number; band: GradeBand | null; date: string }[];
  attendance: { rate: number | null; absences: number; late: number } | null;
  /** COM-003: unread channel posts. */
  messages: { unread: number };
  habits: { total: number; satisfactory: number; flagged: { name: string; value: 'R' | 'X' }[] } | null;
};

/** Meter / badge tones per band; no band = neutral (BR-HOM-001.1). */
const BAND_METER: Record<GradeBand, MeterTone> = { EXCELLENT: 'success', PASSING: 'action', BELOW: 'danger' };
const BAND_BADGE: Record<GradeBand, BadgeTone> = { EXCELLENT: 'success', PASSING: 'action', BELOW: 'danger' };

@Component({
  selector: 'app-student-home',
  imports: [
    Alert,
    Badge,
    Button,
    Spinner,
    Card,
    CardBody,
    ChartPlaceholder,
    Meter,
    RouterLink,
    PageHeader,
    EmptyState,
    HomeQuizzes,
    RecentChannelPosts,
    StatCard,
    Icon,
  ],
  template: `
    <lib-page-header [title]="greeting()" [subtitle]="headerSubtitle()" />

    <section uiCard bleed aria-labelledby="today-title">
      <div uiCardBody>
        <h2 id="today-title" class="sr-only">{{ t('home.today') }}</h2>
        @if (today.isLoading()) {
          <div class="flex justify-center py-6"><span uiSpinner></span></div>
        } @else if (today.error()) {
          <div uiAlert tone="danger" role="alert">
            <span>{{ t('home.todayFailed') }}</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="today.reload()">{{ t('retry') }}</button>
          </div>
        } @else if (!todayData()?.classGroup) {
          <lib-empty-state [title]="t('home.noGroup')" [description]="t('home.noGroupText')" icon="users" />
        } @else if (classes().length === 0) {
          <lib-empty-state
            [title]="t('home.noClasses')"
            [description]="t('home.noClassesText')"
            icon="calendar-check"
          />
        } @else {
          <div class="flex flex-wrap items-center gap-4">
            @if (highlight(); as main) {
              <ui-icon
                name="presentation"
                class="flex size-12 shrink-0 items-center justify-center rounded-field bg-action-subtle text-2xl text-primary"
              />
              <div class="min-w-0 flex-[1_1_280px]">
                <p class="flex items-center gap-2 text-sm text-ink-muted">
                  @if (main.state === 'NOW') {
                    <span uiBadge tone="action" size="sm">{{ t('home.now') }}</span> {{ untilText(main.endTime) }}
                  } @else {
                    <span uiBadge tone="neutral" size="sm">{{ t('home.next') }}</span> {{ atText(main.startTime) }}
                  }
                </p>
                <p class="mt-0.5 text-xl font-semibold text-ink-strong">{{ main.course.name }}</p>
                <p class="text-sm text-ink-muted">{{ slotWhere(main) }}</p>
              </div>
              @if (main.remote && main.remoteLink) {
                <a
                  uiButton
                  variant="primary"
                  size="sm"
                  [href]="main.remoteLink"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ui-icon name="video" />
                  {{ t('home.openLink') }}
                </a>
              }
              @if (main.state === 'NOW' && todayData()?.next; as next) {
                <div class="min-w-0 flex-[0_1_260px] rounded-field bg-surface-2 px-4 py-3">
                  <p class="text-xs font-medium text-ink-muted">
                    {{ t('home.nextAt', { time: clock(next.startTime) }) }}
                  </p>
                  <p class="font-semibold text-ink-strong">{{ next.course.name }}</p>
                  <p class="text-xs text-ink-muted">{{ slotWhere(next) }}</p>
                </div>
              }
            } @else {
              <p class="text-ink-muted">{{ t('home.classesOver') }}</p>
            }
          </div>

          <ol class="mt-4 flex flex-wrap gap-2" [attr.aria-label]="t('home.todayClasses')">
            @for (slot of classes(); track slot.id) {
              <li
                class="flex min-w-28 flex-[1_1_120px] flex-col rounded-field border px-3 py-2"
                [class]="
                  slot.state === 'NOW'
                    ? 'border-primary bg-action-subtle'
                    : slot.state === 'PAST'
                      ? 'border-line opacity-60'
                      : 'border-line'
                "
                [attr.aria-current]="slot.state === 'NOW' ? 'time' : null"
              >
                <span
                  class="text-xs type-num"
                  [class]="slot.state === 'NOW' ? 'font-semibold text-primary' : 'text-ink-muted'"
                  >{{ clock(slot.startTime) }}</span
                >
                <span class="flex items-center gap-1 text-sm font-medium text-ink-strong">
                  {{ slot.course.name }}
                  @if (slot.remote) {
                    <ui-icon
                      name="video"
                      class="text-base text-ink-muted"
                      [attr.aria-label]="t('home.onlineClass')"
                      role="img"
                    />
                  }
                </span>
              </li>
            }
          </ol>
        }
      </div>
    </section>

    <div class="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <lib-stat-card
        [label]="t('home.periodAverage')"
        [value]="averageValue()"
        [helper]="averageHelper()"
        icon="star"
        color="primary"
      />
      <lib-stat-card
        [label]="t('home.attendance')"
        [value]="attendanceValue()"
        [helper]="attendanceHelper()"
        icon="user-check"
        color="success"
      />
      <lib-stat-card
        [label]="t('home.toHandIn')"
        [value]="toDoValue()"
        [helper]="toDoHelper()"
        icon="clipboard-list"
        color="warning"
      />
      <lib-stat-card
        [label]="t('home.newPosts')"
        [value]="messagesValue()"
        [helper]="messagesHelper()"
        icon="megaphone"
        color="info"
      />
    </div>

    @if (takesQuizzes()) {
      <app-home-quizzes />
    }

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard bleed class="min-w-0 flex-[999_1_560px]" aria-labelledby="work-title">
        <div uiCardBody>
          <div class="flex items-center justify-between gap-3">
            <h2 id="work-title" class="min-w-0 text-base font-semibold text-ink-strong">{{ t('home.upcoming') }}</h2>
            <a routerLink="/assignments" class="link link-primary shrink-0 text-sm">{{ t('home.viewAll') }}</a>
          </div>
          @if (work.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (work.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('home.workFailed') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="work.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (workItems().length === 0) {
            <lib-empty-state
              [title]="t('home.nothingSoon')"
              [description]="t('home.nothingSoonText')"
              icon="clipboard-list"
            />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (item of workItems(); track item.assignmentId) {
                <li
                  class="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-2.5 first:border-t-0"
                >
                  <div class="min-w-56 flex-[1_1_240px]">
                    <p class="flex flex-wrap items-center gap-2">
                      <span uiBadge [tone]="typeOf(item).tone" size="sm">{{ typeOf(item).label }}</span>
                      <a [routerLink]="['/assignments', item.assignmentId]" class="font-medium text-ink-strong">{{
                        item.title
                      }}</a>
                    </p>
                    <p class="mt-0.5 text-xs text-ink-muted">
                      {{ item.course.name }} ·
                      <span [class]="item.status === 'VENCIDA' ? 'font-medium text-error' : ''">{{
                        dueLabel(item)
                      }}</span>
                    </p>
                  </div>
                  <span uiBadge [tone]="statusOf(item).tone">{{ statusOf(item).label }}</span>
                  @if (item.status === 'PENDIENTE' || item.status === 'VENCIDA') {
                    <a
                      uiButton
                      [variant]="item.status === 'PENDIENTE' ? 'primary' : 'secondary'"
                      size="sm"
                      [routerLink]="['/assignments', item.assignmentId]"
                    >
                      {{ t('home.handIn') }}
                    </a>
                  } @else if (item.submittedAt) {
                    <a uiButton variant="ghost" size="sm" [routerLink]="['/assignments', item.assignmentId]">{{
                      t('home.viewSubmission')
                    }}</a>
                  }
                </li>
              }
            </ul>
          }
        </div>
      </section>

      <div class="min-w-0 flex-[1_1_340px]">
        <app-recent-channel-posts />
      </div>
    </div>

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard bleed class="min-w-0 flex-[999_1_560px]" aria-labelledby="grades-title">
        <div uiCardBody>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="grades-title" class="text-base font-semibold text-ink-strong">
              {{ t('home.myGrades') }}{{ progressData()?.period ? ' · ' + progressData()?.period?.name : '' }}
            </h2>
            @if (progressData()?.studentId; as studentId) {
              <a [routerLink]="['/students', studentId, 'grade-report']" class="link link-primary text-sm">{{
                t('home.fullReport')
              }}</a>
            }
          </div>
          @if (progress.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (progress.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('home.gradesFailed') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="progress.reload()">
                {{ t('retry') }}
              </button>
            </div>
          } @else if (!progressData()?.period) {
            <lib-empty-state
              [title]="t('home.noActivePeriod')"
              [description]="t('home.noActivePeriodText')"
              icon="calendar-x"
            />
          } @else if (courseRows().length === 0) {
            <lib-empty-state [title]="t('home.noCourses')" [description]="t('home.noCoursesText')" icon="book-open" />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (course of courseRows(); track course.id) {
                <li class="flex min-h-11 items-center gap-3 border-t border-line py-2 first:border-t-0">
                  <span class="w-36 shrink-0 truncate font-medium text-ink-strong">{{ course.name }}</span>
                  @if (course.average !== null && scaleMax(); as max) {
                    <ui-meter
                      class="flex-1"
                      [value]="course.average"
                      [max]="max"
                      [label]="
                        t('home.courseGrade', {
                          course: course.name,
                          grade: gradeText(course.average),
                          max: gradeText(max),
                        })
                      "
                      [tone]="course.band ? bandMeter[course.band] : 'action'"
                      [showLabel]="false"
                    />
                  } @else {
                    <span class="flex-1"></span>
                  }
                  <strong class="w-10 text-right type-num text-ink-strong">{{
                    course.average === null ? '—' : gradeText(course.average)
                  }}</strong>
                </li>
              }
            </ul>
            @if (progressData()?.scale; as scale) {
              <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span class="inline-flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-sm bg-success" aria-hidden="true"></span
                  >{{ t('home.excellent', { grade: gradeText(scale.minimumExcellence) }) }}</span
                >
                <span class="inline-flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-sm bg-primary" aria-hidden="true"></span
                  >{{ t('home.passing', { grade: gradeText(scale.minimumApproval) }) }}</span
                >
                <span class="inline-flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-sm bg-error" aria-hidden="true"></span
                  >{{ t('home.belowPassing') }}</span
                >
                <span>{{ t('home.scaleNote') }}</span>
              </p>
            } @else {
              <p class="mt-2 text-xs text-ink-muted">{{ t('home.noScale') }}</p>
            }
            @if (recentGrades().length > 0) {
              <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <span class="text-xs font-medium text-ink-muted">{{ t('home.recentGrades') }}</span>
                @for (g of recentGrades(); track g.id) {
                  <span uiBadge [tone]="g.band ? bandBadge[g.band] : 'neutral'"
                    >{{ g.course.name }} · {{ g.title }} · {{ gradeText(g.score) }}</span
                  >
                }
              </div>
            }
          }
        </div>
      </section>

      <section uiCard class="min-w-0 flex-[1_1_340px]" aria-labelledby="progress-title">
        <div uiCardBody>
          <h2 id="progress-title" class="text-base font-semibold text-ink-strong">{{ t('home.progress') }}</h2>
          <ui-chart-placeholder
            class="mt-2 h-56"
            shape="line"
            [kind]="t('home.line')"
            [description]="t('home.lineText')"
            source="grade-report"
          />
          <div class="mt-3 flex items-center gap-3 rounded-field bg-surface-2 p-3">
            <ui-icon
              name="brain"
              class="flex size-9 shrink-0 items-center justify-center rounded-field bg-success/15 text-success"
            />
            <span class="min-w-0 flex-1">
              <span class="block font-medium text-ink-strong">{{ t('home.habits') }}</span>
              <span class="block text-xs text-ink-muted">{{ habitsText() }}</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  `,
})
export default class StudentHome {
  protected readonly formats = inject(Formats);
  readonly #auth = inject(Auth);
  protected readonly takesQuizzes = computed(() => this.#auth.hasPermission('VIEW_QUIZZES'));
  protected readonly t = inject(I18n).area(STUDENT_TEXTS);
  // ── HOM-001-S04: now / next, today's classes, upcoming and overdue work ──
  public today = httpResource<StudentToday>(() => '/api/v1/home/student/today');
  public work = httpResource<StudentWork>(() => '/api/v1/home/student/work');

  protected readonly todayData = computed(() => loaded(this.today));
  private readonly workData = computed(() => loaded(this.work));
  public classes = computed(() => (this.todayData()?.slots ?? []).filter((s) => !s.recess));
  public workItems = computed(() => this.workData()?.items ?? []);

  // ── HOM-001-S05: KPIs, course averages on the study plan scale, habits ───
  public progress = httpResource<StudentProgress>(() => '/api/v1/home/student/progress');
  protected readonly progressData = computed(() => loaded(this.progress));

  protected readonly bandMeter = BAND_METER;
  protected readonly bandBadge = BAND_BADGE;
  public courseRows = computed(() => this.progressData()?.courses ?? []);
  public recentGrades = computed(() => this.progressData()?.recentGrades ?? []);
  public scaleMax = computed(() => this.progressData()?.scale?.maximum ?? null);

  public averageValue = computed(() => {
    if (this.progress.isLoading()) return '…';
    const p = this.progressData();
    if (!p || p.average.value === null) return '—';
    return p.scale
      ? `${this.gradeText(p.average.value)} / ${this.gradeText(p.scale.maximum)}`
      : this.gradeText(p.average.value);
  });

  public averageHelper = computed(() => {
    if (this.progress.error()) return this.t('home.loadFailed');
    const p = this.progressData();
    if (!p?.period) return this.t('home.noPeriod');
    const { delta } = p.average;
    if (delta === null || !p.previousPeriod) return p.period.name;
    if (delta === 0) return this.t('home.sameAs', { period: p.previousPeriod.name });
    const signed = `${delta > 0 ? '+' : '−'}${this.gradeText(Math.abs(delta))}`;
    return this.t('home.versus', { delta: signed, period: p.previousPeriod.name });
  });

  public attendanceValue = computed(() => {
    if (this.progress.isLoading()) return '…';
    const rate = this.progressData()?.attendance?.rate;
    return rate === null || rate === undefined ? '—' : this.formats.current().percent(rate, { maxFractionDigits: 0 });
  });

  public attendanceHelper = computed(() => {
    if (this.progress.error()) return this.t('home.loadFailed');
    const a = this.progressData()?.attendance;
    if (!a) return this.t('home.noPeriod');
    return this.t('home.inPeriod', {
      absences: this.t(a.absences === 1 ? 'home.oneAbsence' : 'home.manyAbsences', { count: a.absences }),
      late: this.t(a.late === 1 ? 'home.oneLate' : 'home.manyLate', { count: a.late }),
    });
  });

  public toDoValue = computed(() => {
    if (this.work.isLoading()) return '…';
    if (!this.work.hasValue()) return '—';
    return String(this.workItems().filter((i) => i.status === 'PENDIENTE' || i.status === 'VENCIDA').length);
  });

  public toDoHelper = computed(() => {
    if (this.work.error()) return this.t('home.loadFailed');
    const items = this.workItems();
    const overdue = items.filter((i) => i.status === 'VENCIDA').length;
    if (overdue > 0) return this.t(overdue === 1 ? 'home.oneOverdue' : 'home.manyOverdue', { count: overdue });
    const today = this.workData()?.today;
    const tz = this.workData()?.timezone ?? 'UTC';
    if (!today) return this.t('home.nextTwoWeeks');
    const tomorrow = new Date(`${today}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowKey = tomorrow.toISOString().slice(0, 10);
    const dueTomorrow = items.filter(
      (i) => i.status === 'PENDIENTE' && isoDayIn(new Date(i.dueAt), tz) === tomorrowKey,
    ).length;
    if (dueTomorrow === 0) return this.t('home.nextTwoWeeks');
    return this.t(dueTomorrow === 1 ? 'home.oneDueTomorrow' : 'home.manyDueTomorrow', { count: dueTomorrow });
  });

  public messagesValue = computed(() => {
    if (this.progress.isLoading()) return '…';
    return String(this.progressData()?.messages.unread ?? '—');
  });

  public messagesHelper = computed(() => {
    if (this.progress.error()) return this.t('home.loadFailed');
    const m = this.progressData()?.messages;
    if (!m || m.unread === 0) return this.t('home.upToDate');
    return this.t(m.unread === 1 ? 'home.onePost' : 'home.manyPosts', { count: m.unread });
  });

  public habitsText = computed(() => {
    if (this.progress.error()) return this.t('home.loadFailed');
    const h = this.progressData()?.habits;
    if (!h || h.total === 0) return this.t('home.noHabits');
    const flagged = h.flagged.map((f) =>
      this.t('home.flaggedHabit', {
        name: f.name,
        value: this.t(f.value === 'R' ? 'home.fair' : 'home.needsImprovement'),
      }),
    );
    return [this.t('home.satisfactory', { satisfactory: h.satisfactory, total: h.total }), ...flagged].join(' · ');
  });

  protected clock(time: string): string {
    return this.formats.current().clock(time);
  }

  /** Spanish says "hasta las 8:40 a. m."; English takes the bare time. */
  protected untilText(time: string): string {
    const spanish = this.formats.language() === 'es';
    return this.t('home.until', { time: spanish ? theTime(this.formats.current(), time) : this.clock(time) });
  }

  protected atText(time: string): string {
    if (this.formats.language() === 'es') return atTime(this.formats.current(), time);
    return this.t('home.at', { time: this.clock(time) });
  }

  gradeText(n: number): string {
    return oneDecimal(this.formats.current(), n);
  }
  /** The class in progress, else the next one today. */
  public highlight = computed(() => this.todayData()?.now ?? this.todayData()?.next ?? null);

  public greeting = computed(() => {
    const name = this.todayData()?.firstName;
    return name ? this.t('home.greeting', { name }) : this.t('home.greetingNoName');
  });

  public headerSubtitle = computed(() => {
    const today = this.todayData();
    if (!today) return this.t('home.subtitle');
    const date = capitalize(this.formats.current().fullDay(today.date));
    const parts = [today.classGroup ? `${date} · ${today.classGroup.name}` : date];
    const items = this.workItems();
    const overdue = items.filter((i) => i.status === 'VENCIDA').length;
    const pending = items.filter((i) => i.status === 'PENDIENTE').length;
    if (overdue > 0) {
      parts.push(this.t(overdue === 1 ? 'home.oneOverdueWork' : 'home.manyOverdueWork', { count: overdue, pending }));
    } else if (pending > 0) {
      parts.push(this.t(pending === 1 ? 'home.onePending' : 'home.manyPending', { count: pending }));
    } else if (this.work.hasValue()) {
      parts.push(this.t('home.nothingPending'));
    }
    return parts.join(' · ');
  });

  slotWhere(slot: StudentSlot): string {
    const where = slot.remote ? this.t('home.onlineClass') : slot.location || this.t('home.noRoom');
    return slot.teacherName ? this.t('home.taughtBy', { teacher: slot.teacherName, where }) : where;
  }

  typeOf(item: StudentWorkItem) {
    return assignmentTypeOf(item, this.formats.language());
  }

  statusOf(item: StudentWorkItem) {
    // The score is written here, rounded as the rest of this page writes grades.
    const status = workStatusOf({ status: item.status, score: null }, this.formats.language());
    return item.status === 'CALIFICADA' && item.score !== null
      ? { ...status, label: `${status.label} · ${this.gradeText(item.score)}` }
      : status;
  }

  dueLabel(item: StudentWorkItem): string {
    const timeZone = this.workData()?.timezone ?? 'UTC';
    const when = this.formats.current().weekdayDateTime(item.dueAt, { timeZone });
    return this.t(item.status === 'VENCIDA' ? 'home.wasDue' : 'home.due', { when });
  }
}
