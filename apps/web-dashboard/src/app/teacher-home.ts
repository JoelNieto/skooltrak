import {
  Alert,
  Badge,
  BadgeTone,
  Button,
  Card,
  CardBody,
  ChartPlaceholder,
  DayTrack,
  DayTrackBlock,
  EmptyState,
  Icon,
  Meter,
  Modal,
  Skeleton,
  Spinner,
  StatCard,
  TimeAgoPipe,
  UiIconName,
  Formats,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import AttendanceForm from './attendance/attendance-form';
import { CommandPalette } from './core/command-palette';
import Store from './core/store';
import { assignmentTypeOf } from '@/shared';
import { ATTENDANCE_TEXTS } from './attendance/i18n/attendance.texts';
import { capitalize, oneDecimal, sentence } from './core/formatting';
import { I18n } from './core/i18n/i18n';
import { keptValue, loaded } from './core/loaded';
import { TEACHER_HOME_TEXTS, TeacherHomeT } from './teacher-home/i18n/teacher-home.texts';

/** `GET /api/v1/home/teacher/today` (HOM-001 FR .6 .37 .38). */
type TeacherSlotState = 'DONE' | 'NOW' | 'LATER' | 'MISSED' | 'PAST';
export type TeacherSlot = {
  id: string;
  startTime: string;
  endTime: string;
  recess: boolean;
  remote: boolean;
  remoteLink: string;
  location: string;
  course: { id: string; name: string };
  classGroup: { id: string; name: string };
  state: TeacherSlotState;
  attendance: { sessionId: string; presentOrLate: number; total: number } | null;
  /** "Bloque N" of the school block the slot starts in; null for recess. */
  blockLabel: string | null;
  studentCount: number;
};
/** BR-HOM-001.25: the first class on a later day, when none is left today. */
export type TeacherNextClass = {
  date: string;
  weekday: string;
  slot: {
    startTime: string;
    endTime: string;
    location: string;
    remote: boolean;
    remoteLink: string;
    course: { id: string; name: string };
    classGroup: { id: string; name: string };
    blockLabel: string | null;
  };
};
export type TeacherToday = {
  firstName: string;
  timezone: string;
  date: string;
  time: string;
  period: { id: string; name: string; endDate: string } | null;
  slots: TeacherSlot[];
  /** The school's blocks for today (BR-HOM-001.21). */
  day: { blocks: { start: string; end: string; kind: 'class' | 'break'; label: string }[] };
  next: TeacherNextClass | null;
  pendingAttendance: number;
};

/** What "Tu día" shows (FR-HOM-001.37): one of four states of BR-HOM-001.25. */
/** `start` is the class's `HH:mm`, for the sentence about the next one. */
type TuDiaRow = { time: string; start?: string; title: string; meta: string; location: string; isClass: boolean };
type TuDia = {
  /** In class: the status dot is Runner Orange. */
  live: boolean;
  status: string;
  title: string;
  meta: string;
  /** The class the actions belong to. */
  slot: TeacherSlot | null;
  remoteLink: string;
  canTakeAttendance: boolean;
  /** "Asistencia tomada, 28 de 30" */
  taken: string;
  link: { label: string; route: string | string[] };
  heading: string;
  rows: TuDiaRow[];
  /** One sentence for phones, where the list is left out. */
  after: string;
};

/** How often the clock moves, and how many ticks pass between refetches. */
const TICK_MS = 60_000;
const REFETCH_EVERY_TICKS = 5;
const PHONE_QUERY = '(max-width: 639px)';
/** Up to which class of the day is counted in words ("Estás en la tercera."). */
const ORDINALS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const;

/** `GET /api/v1/home/teacher/summary` (HOM-001 FR .5 .7 .8). */
type TeacherSummary = {
  weekStart: string;
  weekEnd: string;
  attendance: { rate: number | null; lowestGroup: { id: string; name: string; rate: number } | null };
  toReview: {
    submissions: number;
    assignments: number;
    oldestSubmittedAt: string | null;
    top: { assignmentId: string; title: string; courseName: string; count: number } | null;
  };
  grades: {
    periodId: string;
    emptyCells: number;
    coursesWithEmptyCells: number;
    unpublished: number;
    coursesWithUnpublished: number;
    totalCourses: number;
    topCourseId: string | null;
  } | null;
  periodClose: { name: string; endDate: string; daysLeft: number } | null;
  average: {
    value: number | null;
    max: number | null;
    studentsBelowPass: number | null;
    coursesWithoutScale: number;
  } | null;
  familyMessages: { unanswered: number; stale: number };
  /** Null without `MANAGE_QUIZZES` (FR-ACA-004.20). */
  quizzes?: {
    answersToGrade: number;
    quizzesToGrade: number;
    top: { quizId: string; title: string; courseName: string; count: number } | null;
    unscheduled: number;
    unscheduledQuizId: string | null;
  } | null;
};

/** `GET /api/v1/home/teacher/attention` (HOM-001 FR .10 .11). */
type AttentionReason = {
  kind: 'BELOW_PASS' | 'DROP' | 'ABSENCES' | 'LATE';
  course: { id: string; name: string } | null;
  value: number;
};
type AttentionStudent = {
  id: string;
  name: string;
  classGroup: { id: string; name: string } | null;
  worstAverage: number | null;
  reasons: AttentionReason[];
};
type FamilyThread = {
  id: string;
  title: string;
  senderName: string;
  lastMessageAt: string;
  preview: string;
  unread: boolean;
  stale: boolean;
};
type TeacherAttention = { students: AttentionStudent[]; totalStudents: number; threads: FamilyThread[] };

type AssignmentType = 'HOMEWORK' | 'EXAM' | 'QUIZ' | 'PROJECT' | 'PAPER' | 'NEW';

/** `GET /api/v1/home/teacher/week` (HOM-001 FR .9). */
type TeacherWeekItem = {
  assignmentId: string;
  title: string;
  type: AssignmentType;
  requireSubmission: boolean;
  course: { id: string; name: string };
  classGroup: { id: string; name: string };
  dueAt: string;
  submitted: number;
  expected: number;
};
type TeacherWeek = { timezone: string; weekStart: string; weekEnd: string; items: TeacherWeekItem[] };

type PendingRow = {
  icon: UiIconName;
  iconClass: string;
  title: string;
  detail: string;
  link: (string | null)[] | string;
  query?: Record<string, string>;
};

@Component({
  selector: 'app-teacher-home',
  imports: [
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    ChartPlaceholder,
    DayTrack,
    EmptyState,
    RouterLink,
    Meter,
    Skeleton,
    Spinner,
    StatCard,
    TimeAgoPipe,
    Icon,
  ],
  template: `
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        @if (dateLine(); as line) {
          <p class="mb-1.5 text-sm text-ink-muted">{{ line }}</p>
        }
        <h1 class="type-heading-lg text-ink-strong">{{ greeting() }}</h1>
      </div>
      @if (palette.available()) {
        <button
          type="button"
          class="flex h-11 min-w-0 items-center gap-2.5 rounded-full border border-line-control bg-surface-1 pr-2 pl-4 text-sm text-ink-muted transition-colors duration-150 hover:bg-surface-2 sm:min-w-70"
          (click)="palette.show()"
        >
          <ui-icon name="search" class="text-base" />
          <span class="flex-1 text-left">{{ t('search') }}</span>
          <kbd class="type-caption rounded-full bg-surface-2 px-2 text-ink" aria-hidden="true">{{ palette.shortcutLabel }}</kbd>
        </button>
      }
    </header>

    <section uiCard class="mb-7" [attr.aria-label]="t('day.label')" [attr.aria-busy]="!today.hasValue() && !today.error()">
      <div class="px-4 pt-6 pb-5 sm:px-7 sm:pt-7">
        @if (today.error()) {
          <div uiAlert tone="danger" role="alert">
            <span>{{ t('day.loadFailed') }}</span>
            <button uiButton variant="ghost" size="sm" class="whitespace-nowrap" type="button" (click)="today.reload()">{{ t('retry') }}</button>
          </div>
        } @else if (tuDia(); as c) {
          <div class="flex flex-wrap items-start gap-x-12 gap-y-6">
            <div class="flex min-w-0 flex-[999_1_440px] flex-col gap-2.5">
              <p class="flex items-center gap-2 text-[15px] leading-[22px] font-medium text-ink" data-status>
                <span aria-hidden="true" class="size-2.5 shrink-0 rounded-full" [class]="c.live ? 'bg-new' : 'bg-ink-subtle'"></span>
                {{ c.status }}
              </p>
              <h2 class="font-display text-[1.875rem] leading-[2.125rem] font-bold tracking-[-0.015em] text-ink-strong sm:text-[2.5rem] sm:leading-[2.75rem]">
                {{ c.title }}
              </h2>
              @if (c.meta) {
                <p class="type-body text-ink-muted">{{ c.meta }}</p>
              }
              <div class="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
                @if (c.canTakeAttendance && c.slot) {
                  <button uiButton variant="primary" size="lg" type="button" class="w-full sm:w-auto" (click)="takeAttendance(c.slot)">
                    {{ t('day.takeAttendance') }}
                  </button>
                } @else if (c.taken) {
                  <p class="flex items-center gap-2 font-medium text-ink-strong">
                    <ui-icon name="check" class="text-xl text-success" />
                    {{ c.taken }}
                  </p>
                }
                <a class="link link-primary font-medium" [routerLink]="c.link.route">{{ c.link.label }}</a>
                @if (c.remoteLink) {
                  <a class="link link-primary font-medium" [href]="c.remoteLink" target="_blank" rel="noopener noreferrer">{{ t('day.openLink') }}</a>
                }
              </div>
            </div>

            @if (c.rows.length) {
              <div class="hidden min-w-0 flex-[1_1_280px] border-line sm:block sm:border-l sm:pl-7" data-after-list>
                <h3 class="mb-1.5 text-[15px] leading-[22px] font-medium text-ink-muted">{{ c.heading }}</h3>
                <ol>
                  @for (row of c.rows; track $index) {
                    <li class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 border-t border-line py-2.5">
                      <span class="type-num font-semibold text-ink-strong">{{ row.time }}</span>
                      <span class="font-semibold text-ink-strong">{{ row.title }}</span>
                      <span></span>
                      <span class="text-[13px] leading-[18px] text-ink-muted">{{ row.meta }}</span>
                    </li>
                  }
                </ol>
              </div>
            }
          </div>

          @if (trackBlocks().length) {
            <div class="mt-6 border-t border-line pt-5">
              <ui-day-track [blocks]="trackBlocks()" [now]="nowMinutes()" [compact]="phone()" />
            </div>
          }
          @if (c.after) {
            <p class="mt-3.5 text-sm text-ink-muted sm:hidden" data-after-sentence>{{ c.after }}</p>
          }
          @if (daySummary()) {
            <p class="mt-3.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-ink-muted" data-day-line>
              <span>{{ daySummary() }}</span>
              @if (missedSlots(); as missed) {
                @if (missed.length) {
                  <span class="font-medium text-warning">{{ t('day.missed', { count: missed.length }) }}</span>
                  @for (m of missed; track m.id) {
                    <button type="button" class="link link-primary font-medium" (click)="takeAttendance(m)">
                      {{ t('day.takeFor', { group: m.classGroup.name }) }}
                    </button>
                  }
                }
              }
            </p>
          }
        } @else {
          <div [attr.aria-label]="t('loading')">
            <span uiSkeleton class="block h-4 w-1/3"></span>
            <span uiSkeleton class="mt-3 block h-10 w-2/3"></span>
            <span uiSkeleton class="mt-3 block h-4 w-1/2"></span>
            <span uiSkeleton class="mt-6 block h-3.5 w-full rounded-full"></span>
          </div>
        }
      </div>
    </section>

    @if (summaryData()?.periodClose) {
      <div uiAlert tone="info" class="mb-4">
        <ui-icon name="calendar-clock" />
        <span class="flex-1">
          <strong>{{ periodCloseTitle() }}</strong>
          @if (summaryData()?.grades; as grades) {
            {{ missingGrades(grades) }}
          }
        </span>
        <a routerLink="/courses" class="link font-medium">{{ t('close.viewCourses') }}</a>
      </div>
    }

    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <lib-stat-card
        [label]="t('stats.toReview')"
        [value]="toReviewValue()"
        [helper]="toReviewHelper()"
        icon="inbox"
        color="warning"
      />
      <lib-stat-card
        [label]="t('stats.attendance')"
        [value]="attendanceValue()"
        [helper]="attendanceHelper()"
        icon="user-check"
        color="success"
      />
      <lib-stat-card
        [label]="t('stats.average')"
        [value]="averageValue()"
        [helper]="averageHelper()"
        icon="star"
        color="primary"
      />
      <lib-stat-card
        [label]="t('stats.messages')"
        [value]="messagesValue()"
        [helper]="messagesHelper()"
        icon="messages-square"
        color="info"
      />
    </div>

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="pending-title">
        <div uiCardBody>
          <h2 id="pending-title" class="text-base font-semibold text-ink-strong">{{ t('pending.title') }}</h2>
          @if (summary.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (summary.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('pending.loadFailed') }}</span>
              <button uiButton variant="ghost" size="sm" class="whitespace-nowrap" type="button" (click)="summary.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (pendingRows().length === 0) {
            <lib-empty-state
              [title]="t('pending.emptyTitle')"
              [description]="t('pending.emptyText')"
              icon="circle-check-big"
              color="success"
            />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (row of pendingRows(); track row.icon) {
                <li class="border-t border-line first:border-t-0">
                  <a
                    [routerLink]="row.link"
                    [queryParams]="row.query"
                    class="flex min-h-11 items-center gap-3 py-2.5 text-ink hover:no-underline"
                  >
                    <span class="flex size-9 shrink-0 items-center justify-center rounded-field" [class]="row.iconClass">
                      <ui-icon [name]="row.icon" class="text-xl" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block font-medium text-ink-strong">{{ row.title }}</span>
                      <span class="block text-xs text-ink-muted">{{ row.detail }}</span>
                    </span>
                    <ui-icon name="chevron-right" class="text-ink-subtle" />
                  </a>
                </li>
              }
            </ul>
          }
        </div>
      </section>
    </div>

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard bleed class="min-w-0 flex-[999_1_560px]" aria-labelledby="week-title">
        <div uiCardBody>
          <div class="flex items-center justify-between">
            <h2 id="week-title" class="text-base font-semibold text-ink-strong">{{ t('week.title') }}</h2>
            <a routerLink="/assignments" class="link link-primary text-sm">{{ t('week.viewAll') }}</a>
          </div>
          @if (week.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (week.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('week.loadFailed') }}</span>
              <button uiButton variant="ghost" size="sm" class="whitespace-nowrap" type="button" (click)="week.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (weekItems().length === 0) {
            <lib-empty-state
              [title]="t('week.emptyTitle')"
              [description]="t('week.emptyText')"
              icon="clipboard-list"
            />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (item of weekItems(); track item.assignmentId + item.classGroup.id) {
                <li class="border-t border-line first:border-t-0">
                  <a
                    [routerLink]="['/assignments', item.assignmentId]"
                    class="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-ink hover:no-underline"
                  >
                    <span class="min-w-56 flex-[1_1_240px]">
                      <span class="flex flex-wrap items-center gap-2">
                        <span uiBadge [tone]="typeOf(item).tone" size="sm">{{ typeOf(item).label }}</span>
                        <span class="font-medium text-ink-strong">{{ item.title }}</span>
                      </span>
                      <span class="mt-0.5 block text-xs text-ink-muted">
                        {{ item.course.name }} · {{ item.classGroup.name }} · {{ t('week.due', { date: dueLabel(item) }) }}
                      </span>
                    </span>
                    @if (item.requireSubmission) {
                      <ui-meter
                        class="flex-[0_1_220px]"
                        [value]="item.submitted"
                        [max]="item.expected"
                        [label]="t('week.handedIn', { submitted: item.submitted, expected: item.expected })"
                      />
                    } @else {
                      <span uiBadge tone="neutral">{{ t('week.notOnline') }}</span>
                    }
                  </a>
                </li>
              }
            </ul>
          }
        </div>
      </section>

      <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="attention-title">
        <div uiCardBody>
          <h2 id="attention-title" class="text-base font-semibold text-ink-strong">{{ t('attention.title') }}</h2>
          @if (attention.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (attention.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('attention.loadFailed') }}</span>
              <button uiButton variant="ghost" size="sm" class="whitespace-nowrap" type="button" (click)="attention.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (attentionStudents().length === 0) {
            <lib-empty-state
              [title]="t('attention.emptyTitle')"
              [description]="t('attention.emptyText')"
              icon="smile"
              color="success"
            />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (student of attentionStudents(); track student.id) {
                <li class="border-t border-line first:border-t-0">
                  <a
                    [routerLink]="['/students', student.id]"
                    class="flex min-h-11 flex-col gap-1 py-2.5 text-ink hover:no-underline"
                  >
                    <span>
                      <span class="font-medium text-ink-strong">{{ student.name }}</span>
                      @if (student.classGroup) {
                        <span class="text-xs text-ink-muted"> · {{ student.classGroup.name }}</span>
                      }
                    </span>
                    <span class="flex flex-wrap gap-1">
                      @for (reason of student.reasons; track $index) {
                        <span uiBadge size="sm" [tone]="reasonTone(reason)">{{ reasonLabel(reason) }}</span>
                      }
                    </span>
                  </a>
                </li>
              }
            </ul>
            @if ((attention.value()?.totalStudents ?? 0) > attentionStudents().length) {
              <p class="mt-2 text-xs text-ink-muted">
                {{ t('attention.more', { count: (attention.value()?.totalStudents ?? 0) - attentionStudents().length }) }}
              </p>
            }
          }
        </div>
      </section>
      @if (lowScores().length || lowScoresFailed()) {
        <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="low-scores-title">
          <div uiCardBody>
            <h2 id="low-scores-title" class="text-base font-semibold text-ink-strong">{{ t('alerts.title') }}</h2>
            @if (lowScoresFailed()) {
              <div uiAlert tone="danger" role="alert" class="mt-2">
                <span>{{ t('alerts.loadFailed') }}</span>
                <button uiButton variant="ghost" size="sm" class="whitespace-nowrap" type="button" (click)="lowScoreAlerts.reload()">{{ t('retry') }}</button>
              </div>
            } @else {
              <ul class="mt-3 flex flex-col gap-2" aria-labelledby="low-scores-title">
                @for (alert of lowScores(); track alert.id) {
                  <li class="text-sm text-ink">{{ alert.message }}</li>
                }
              </ul>
              <a routerLink="/notifications" class="link link-primary mt-3 inline-block text-sm">{{ t('alerts.viewAll') }}</a>
            }
          </div>
        </section>
      }
    </div>

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard class="min-w-0 flex-[999_1_560px]" aria-labelledby="distribution-title">
        <div uiCardBody>
          <h2 id="distribution-title" class="text-base font-semibold text-ink-strong">
            {{ t('distribution.title') }}
          </h2>
          <ui-chart-placeholder
            class="mt-2"
            [kind]="t('distribution.kind')"
            [description]="t('distribution.description')"
            source="student_grades / grade_metrics"
          />
        </div>
      </section>

      <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="family-title">
        <div uiCardBody>
          <div class="flex items-center justify-between">
            <h2 id="family-title" class="text-base font-semibold text-ink-strong">{{ t('family.title') }}</h2>
            <a routerLink="/communication/direct" class="link link-primary text-sm">{{ t('family.viewAll') }}</a>
          </div>
          @if (attention.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (attention.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('family.loadFailed') }}</span>
              <button uiButton variant="ghost" size="sm" class="whitespace-nowrap" type="button" (click)="attention.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (familyThreads().length === 0) {
            <lib-empty-state
              [title]="t('family.emptyTitle')"
              [description]="t('family.emptyText')"
              icon="message-circle-check"
            />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (thread of familyThreads(); track thread.id) {
                <li class="border-t border-line first:border-t-0">
                  <a
                    [routerLink]="['/communication/direct', thread.id]"
                    class="flex min-h-11 items-start gap-3 py-2.5 text-ink hover:no-underline"
                  >
                    <span
                      class="mt-1.5 size-2 shrink-0 rounded-full"
                      [class]="thread.unread ? 'bg-primary' : 'bg-transparent'"
                      [attr.aria-label]="thread.unread ? t('family.unread') : null"
                      [attr.role]="thread.unread ? 'img' : null"
                    ></span>
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center gap-x-2">
                        <span class="font-medium text-ink-strong">{{ thread.senderName }}</span>
                        <span class="text-xs text-ink-muted">{{ thread.lastMessageAt | timeAgo }}</span>
                        @if (thread.stale) {
                          <span uiBadge tone="warning" size="sm">{{ t('family.stale') }}</span>
                        }
                      </span>
                      <span class="block truncate text-xs text-ink-muted">{{ thread.title }}</span>
                      <span class="line-clamp-2 text-sm text-ink">{{ thread.preview }}</span>
                    </span>
                  </a>
                </li>
              }
            </ul>
          }
        </div>
      </section>
    </div>
  `,
})
export default class TeacherHome {
  protected readonly formats = inject(Formats);
  #store = inject(Store);
  #modal = inject(Modal);
  private readonly i18n = inject(I18n);
  protected readonly t: TeacherHomeT = this.i18n.area(TEACHER_HOME_TEXTS);
  readonly #attendanceT = this.i18n.area(ATTENDANCE_TEXTS);
  protected palette = inject(CommandPalette);

  // ── HOM-001-S01 / S13: "Tu día" + scoped attendance KPI ───────────────────
  public today = httpResource<TeacherToday>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return { url: '/api/v1/home/teacher/today', params: { schoolId } };
  });

  public summary = httpResource<TeacherSummary>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return { url: '/api/v1/home/teacher/summary', params: { schoolId } };
  });

  /** The summary, or nothing while loading or failed (reading `value()` in an error state throws). */
  protected readonly summaryData = computed(() => loaded(this.summary));

  /** When the day was last loaded and the latest clock tick, to move "now" between fetches. */
  #loadedAt = signal(Date.now());
  #tick = signal(Date.now());
  /** Phones get the compact track (FR-HOM-001.38). */
  protected phone = signal(false);

  constructor() {
    effect(() => {
      if (this.today.hasValue()) untracked(() => this.#loadedAt.set(Date.now()));
    });
    let ticks = 0;
    const timer = setInterval(() => {
      this.#tick.set(Date.now());
      if (++ticks % REFETCH_EVERY_TICKS === 0) this.today.reload();
    }, TICK_MS);
    const query = typeof window !== 'undefined' ? window.matchMedia?.(PHONE_QUERY) : undefined;
    const onChange = () => this.phone.set(!!query?.matches);
    onChange();
    query?.addEventListener?.('change', onChange);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      query?.removeEventListener?.('change', onChange);
    });
  }

  // ── HOM-001-S02: Pendientes, period banner, this week's assignments ──────
  public week = httpResource<TeacherWeek>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return { url: '/api/v1/home/teacher/week', params: { schoolId } };
  });

  public weekItems = computed(() => this.week.value()?.items ?? []);

  // ── HOM-001-S03: needing attention, family messages, average ─────────────
  public attention = httpResource<TeacherAttention>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return { url: '/api/v1/home/teacher/attention', params: { schoolId } };
  });

  public attentionStudents = computed(() => this.attention.value()?.students ?? []);

  /**
   * ASM-001-S08: unread alerts about the homeroom group's scores below the pass mark (BR-ASM-001.12). The API writes
   * them in the language on screen, so the language is read for a switch to ask again.
   */
  public lowScoreAlerts = httpResource<{ notifications: { id: string; message: string }[]; unread: number }>(() => {
    this.i18n.language();
    return { url: '/api/v1/notifications', params: { type: 'LOW_GRADE_HOMEROOM', unread: 'true', take: '5' } };
  });
  /** Stays on screen while it is asked again. */
  readonly #alerts = keptValue(this.lowScoreAlerts, () => 'alerts');
  public lowScores = computed(() => this.#alerts()?.notifications ?? []);
  protected readonly lowScoresFailed = computed(() => !!this.lowScoreAlerts.error());
  public familyThreads = computed(() => this.attention.value()?.threads ?? []);

  public averageValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    const average = this.summaryData()?.average;
    if (!average || average.value === null) return '—';
    return average.max !== null
      ? `${this.gradeText(average.value)} / ${this.gradeText(average.max)}`
      : this.gradeText(average.value);
  });

  public averageHelper = computed(() => {
    if (this.summary.error()) return this.t('loadFailed');
    const average = this.summaryData()?.average;
    if (!average) return this.t('stats.noPeriod');
    if (average.studentsBelowPass === null) return this.t('stats.noScale');
    return average.studentsBelowPass === 0
      ? this.t('stats.noneBelow')
      : this.#count(average.studentsBelowPass, 'stats.oneBelow', 'stats.manyBelow');
  });

  public messagesValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    return String(this.summaryData()?.familyMessages.unanswered ?? '—');
  });

  public messagesHelper = computed(() => {
    if (this.summary.error()) return this.t('loadFailed');
    const messages = this.summaryData()?.familyMessages;
    if (!messages || messages.unanswered === 0) return this.t('stats.nothingToAnswer');
    return messages.stale > 0 ? this.t('stats.unansweredStale', { count: messages.stale }) : this.t('stats.unanswered');
  });

  private gradeText(value: number): string {
    return oneDecimal(this.formats.current(), value);
  }

  reasonLabel(reason: AttentionReason): string {
    switch (reason.kind) {
      case 'BELOW_PASS':
        return this.t('attention.below', {
          course: reason.course?.name ?? this.t('attention.course'),
          value: this.gradeText(reason.value),
        });
      case 'DROP':
        return this.t('attention.drop', {
          value: this.gradeText(reason.value),
          course: reason.course?.name ?? this.t('attention.aCourse'),
        });
      case 'ABSENCES':
        return this.#count(reason.value, 'attention.oneAbsence', 'attention.manyAbsences');
      case 'LATE':
        return this.#count(reason.value, 'attention.oneLate', 'attention.manyLate');
    }
  }

  reasonTone(reason: AttentionReason): BadgeTone {
    return reason.kind === 'BELOW_PASS' || reason.kind === 'ABSENCES' ? 'danger' : 'warning';
  }

  /** The day, or nothing while loading or failed (reading `value()` in an error state throws). */
  #day = computed(() => (this.today.hasValue() ? this.today.value() : undefined));

  /** The school clock in minutes: the server's "now" plus the time since it answered. */
  public nowMinutes = computed(() => {
    const d = this.#day();
    if (!d) return null;
    const elapsed = Math.max(0, Math.floor((this.#tick() - this.#loadedAt()) / 60_000));
    return Math.min(24 * 60 - 1, toMinutes(d.time) + elapsed);
  });

  /** The teacher's classes today (no recess), each with where it stands at the minute. */
  #classes = computed(() => {
    const d = this.#day();
    const now = this.nowMinutes();
    if (!d || now === null) return [];
    return d.slots
      .filter((s) => !s.recess)
      .map((slot) => ({ slot, phase: phaseOf(slot, now) }))
      .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));
  });

  /** FR-HOM-001.37 / BR-HOM-001.25 */
  public tuDia = computed<TuDia | null>(() => {
    const d = this.#day();
    const now = this.nowMinutes();
    if (!d || now === null) return null;
    const formats = this.formats.current();
    const classes = this.#classes();
    const current = classes.find((c) => c.phase === 'now');
    const later = classes.filter((c) => c.phase === 'later');
    const lastEnd = classes.map((c) => c.slot.endTime).sort().pop() ?? '';
    const finish: TuDiaRow = {
      time: formats.clock(lastEnd),
      title: this.t('day.finishTitle'),
      meta: this.t('day.finishText'),
      location: '',
      isClass: false,
    };
    const rowOf = (slot: TeacherSlot): TuDiaRow => ({
      time: formats.clock(slot.startTime),
      start: slot.startTime,
      title: classTitle(slot),
      meta: this.#rowMeta(slot),
      location: slot.remote ? '' : slot.location,
      isClass: true,
    });
    const schedule = { label: this.t('day.viewSchedule'), route: '/teacher/schedule' };

    if (current) {
      const slot = current.slot;
      const rows = [...later.map((c) => rowOf(c.slot)), finish];
      return {
        live: true,
        status: this.#endsText(toMinutes(slot.endTime) - now, slot.endTime),
        title: slot.course.name,
        meta: this.#classMeta(slot),
        slot,
        remoteLink: slot.remote ? slot.remoteLink : '',
        canTakeAttendance: !slot.attendance,
        taken: this.#takenText(slot),
        link: { label: this.t('day.openClass'), route: ['/courses', slot.course.id] },
        heading: this.t('day.later'),
        rows,
        after: this.#afterSentence(rows),
      };
    }

    if (later.length) {
      const slot = later[0].slot;
      const rows = [...later.slice(1).map((c) => rowOf(c.slot)), finish];
      const wait = toMinutes(slot.startTime) - now;
      return {
        live: false,
        status: this.t(byHour('day.freeUntil', slot.startTime), { time: formats.clock(slot.startTime) }),
        title: slot.course.name,
        meta: this.#startsText(this.#classMeta(slot), wait),
        slot,
        remoteLink: slot.remote ? slot.remoteLink : '',
        canTakeAttendance: false,
        taken: '',
        link: { label: this.t('day.viewClass'), route: ['/courses', slot.course.id] },
        heading: this.t('day.andThen'),
        rows,
        after: this.#afterSentence(rows),
      };
    }

    // Done or no classes: point to the next one (BR-HOM-001.25).
    const next = d.next;
    const none = classes.length === 0;
    const nextRow: TuDiaRow[] = next
      ? [
          {
            time: formats.clock(next.slot.startTime),
            title: classTitle(next.slot),
            meta: this.#rowMeta(next.slot),
            location: '',
            isClass: true,
          },
        ]
      : [];
    const tomorrow = !!next && daysFrom(d.date, next.date) === 1;
    const weekday = next ? formats.weekdayName(next.date) : '';
    return {
      live: false,
      status: this.t(none ? 'day.noneStatus' : 'day.doneStatus'),
      title: this.t(none ? 'day.noneTitle' : 'day.doneTitle'),
      meta: next
        ? sentence(
            this.t(byHour(tomorrow ? 'day.nextTomorrow' : 'day.nextOn', next.slot.startTime), {
              class: classTitle(next.slot),
              weekday,
              time: formats.clock(next.slot.startTime),
            }),
          )
        : this.t('day.noNext'),
      slot: null,
      remoteLink: '',
      canTakeAttendance: false,
      taken: '',
      link: schedule,
      heading: !next ? '' : tomorrow ? this.t('day.tomorrow') : capitalize(this.t('day.onWeekday', { weekday })),
      rows: nextRow,
      after: '',
    };
  });

  #count(n: number, one: Parameters<TeacherHomeT>[0], many: Parameters<TeacherHomeT>[0]): string {
    return n === 1 ? this.t(one) : this.t(many, { count: n });
  }

  /** The API names a block "Bloque N" or "Recreo": written here in the language on screen. */
  #blockName(label: string | null): string {
    if (!label) return '';
    const number = /^Bloque (\d+)$/.exec(label)?.[1];
    if (number) return this.t('day.block', { number });
    return label === 'Recreo' ? this.t('day.recess') : label;
  }

  #rowMeta(slot: { blockLabel: string | null; remote: boolean; location: string }): string {
    return [this.#blockName(slot.blockLabel), slot.remote ? this.t('day.onlineClass') : slot.location]
      .filter(Boolean)
      .join(', ');
  }

  /** "Bloque 5, de 10:25 a 11:10. Aula 12, 32 estudiantes." */
  #classMeta(slot: TeacherSlot): string {
    const formats = this.formats.current();
    const params = {
      group: slot.classGroup.name,
      block: this.#blockName(slot.blockLabel),
      start: formats.clock(slot.startTime),
      end: formats.clock(slot.endTime),
    };
    const when = sentence(this.t(slot.blockLabel ? 'day.metaBlock' : 'day.metaTime', params));
    const where = [
      slot.remote ? this.t('day.onlineClassStart') : slot.location,
      slot.studentCount ? this.#count(slot.studentCount, 'day.oneStudent', 'day.manyStudents') : '',
    ]
      .filter(Boolean)
      .join(', ');
    return where ? `${when} ${where}.` : when;
  }

  /** In minutes, or the clock time when the end is an hour or more away. */
  #endsText(minutes: number, end: string): string {
    if (minutes < 60) return this.#count(Math.max(1, minutes), 'day.endsInOne', 'day.endsInMany');
    return this.t(byHour('day.endsAt', end), { time: this.formats.current().clock(end) });
  }

  #startsText(meta: string, wait: number): string {
    const minutes = Math.max(1, wait);
    if (minutes === 1) return this.t('day.startsInOne', { meta });
    if (minutes < 60) return this.t('day.startsInMany', { meta, count: minutes });
    const hours = Math.floor(minutes / 60);
    return minutes % 60
      ? this.t('day.startsInHoursMinutes', { meta, hours, minutes: minutes % 60 })
      : this.t('day.startsInHours', { meta, hours });
  }

  /** One sentence about what follows, for phones, where the list is left out. */
  #afterSentence(rows: TuDiaRow[]): string {
    const first = rows[0];
    if (!first?.isClass || !first.start) return this.t('day.thenDone');
    const stem = byHour('day.thenAt', first.start);
    const params = { class: first.title, time: first.time, location: first.location };
    return sentence(this.t(first.location ? `${stem}In` : stem, params));
  }

  #takenText(slot: TeacherSlot): string {
    const taken = slot.attendance;
    return taken ? this.t('day.taken', { present: taken.presentOrLate, total: taken.total }) : '';
  }

  /** FR-HOM-001.38: the school's blocks for today, the teacher's classes filled by state, the rest bare rail. */
  public trackBlocks = computed<DayTrackBlock[]>(() => {
    const d = this.#day();
    const classes = this.#classes();
    if (!d || !classes.length) return [];
    return d.day.blocks.map((block): DayTrackBlock => {
      const mine = block.kind === 'class' ? classes.filter((c) => c.slot.blockLabel === block.label) : [];
      if (!mine.length) {
        return { start: block.start, end: block.end, kind: block.kind, label: this.#blockName(block.label), status: 'free' };
      }
      const missed = mine.filter((c) => c.phase === 'past' && !c.slot.attendance).length;
      const status: DayTrackBlock['status'] = missed
        ? 'missed'
        : mine.some((c) => c.phase === 'now')
          ? 'now'
          : mine.some((c) => c.phase === 'later')
            ? 'upcoming'
            : 'done';
      return {
        start: block.start,
        end: block.end,
        kind: 'class',
        label: this.#blockName(block.label),
        status,
        caption: [...new Set(mine.map((c) => c.slot.classGroup.name))].join(', '),
        missedCount: missed,
        missedText: this.t('day.notTaken'),
      };
    });
  });

  /** The classes that ended without attendance, each one a way to take it (FR-HOM-001.38). */
  public missedSlots = computed(() => this.#classes().filter((c) => c.phase === 'past' && !c.slot.attendance).map((c) => c.slot));

  /** "4 clases hoy. Diste 2. Estás en la tercera." The classes without attendance follow as links. */
  public daySummary = computed(() => {
    if (!this.#day()) return '';
    const classes = this.#classes();
    if (!classes.length) return this.t('day.emptySchedule');
    const ended = classes.filter((c) => c.phase === 'past').length;
    const left = classes.filter((c) => c.phase === 'later').length;
    const index = classes.findIndex((c) => c.phase === 'now') + 1;
    const parts = [this.#count(classes.length, 'day.oneClassToday', 'day.manyClassesToday')];
    if (ended) parts.push(this.t('day.taught', { count: ended }));
    if (index) {
      const nth = ORDINALS[index - 1];
      parts.push(nth ? this.t(`day.nth.${nth}`) : this.t('day.nthNumber', { number: index }));
    } else if (left) parts.push(this.#count(left, 'day.oneLeft', 'day.manyLeft'));
    return parts.join(' ');
  });

  public greeting = computed(() => {
    const d = this.#day();
    if (!d) return this.t('hello');
    const hour = Number(d.time.slice(0, 2));
    return this.t(hour < 12 ? 'morning' : hour < 19 ? 'afternoon' : 'evening', { name: d.firstName });
  });

  /** "Lunes 7 de diciembre, Periodo 2" */
  public dateLine = computed(() => {
    const d = this.#day();
    if (!d) return '';
    const formats = this.formats.current();
    const day = formats.fullDay(d.date);
    // Spanish writes "Lunes 7 de diciembre": no comma before the period's.
    const date = capitalize(formats.language === 'es' ? day.replace(',', '') : day);
    return d.period ? `${date}, ${d.period.name}` : date;
  });

  public attendanceValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    const rate = this.summaryData()?.attendance.rate;
    return rate === null || rate === undefined ? '—' : this.formats.current().percent(rate, { maxFractionDigits: 0 });
  });

  public attendanceHelper = computed(() => {
    if (this.summary.error()) return this.t('loadFailed');
    const lowest = this.summaryData()?.attendance.lowestGroup;
    if (!lowest) return this.t('stats.thisWeek');
    const rate = this.formats.current().percent(lowest.rate, { maxFractionDigits: 0 });
    return this.t('stats.lowest', { group: lowest.name, rate });
  });

  public periodCloseTitle = computed(() => {
    const close = this.summaryData()?.periodClose;
    if (!close) return '';
    const period = close.name;
    if (close.daysLeft === 0) return this.t('close.today', { period });
    return this.t(close.daysLeft === 1 ? 'close.inOne' : 'close.inMany', { period, count: close.daysLeft });
  });

  protected missingGrades(grades: NonNullable<TeacherSummary['grades']>): string {
    const { coursesWithEmptyCells: missing, totalCourses: total } = grades;
    if (missing <= 0) return this.t('close.noneMissing');
    const key = total === 1 ? 'close.onlyMissing' : missing === 1 ? 'close.oneMissing' : 'close.manyMissing';
    return this.t(key, { missing, total });
  }

  public toReviewValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    return String(this.summaryData()?.toReview.submissions ?? '—');
  });

  public toReviewHelper = computed(() => {
    if (this.summary.error()) return this.t('loadFailed');
    const review = this.summaryData()?.toReview;
    if (!review || review.submissions === 0) return this.t('stats.nothingToReview');
    const parts = [this.#count(review.assignments, 'stats.fromOneAssignment', 'stats.fromManyAssignments')];
    if (review.oldestSubmittedAt) {
      const days = Math.floor((Date.now() - new Date(review.oldestSubmittedAt).getTime()) / 86_400_000);
      const when = this.formats.current().ago(review.oldestSubmittedAt);
      parts.push(days <= 0 ? this.t('stats.oldestToday') : this.t('stats.oldest', { when }));
    }
    return parts.join(' · ');
  });

  /** FR-HOM-001.8 rows with a non-zero count, each linking to where it is resolved. */
  public pendingRows = computed<PendingRow[]>(() => {
    const summary = this.summaryData();
    if (!summary) return [];
    const rows: PendingRow[] = [];
    const { toReview, grades, quizzes } = summary;
    if (toReview.submissions > 0) {
      const top = toReview.top;
      rows.push({
        icon: 'clipboard-check',
        iconClass: 'bg-warning/15 text-warning',
        title: this.#count(toReview.submissions, 'pending.reviewOne', 'pending.reviewMany'),
        detail: top ? this.t('pending.reviewDetail', { title: top.title, course: top.courseName, count: top.count }) : '',
        link: top ? ['/assignments', top.assignmentId] : '/assignments',
      });
    }
    if (grades && grades.emptyCells > 0) {
      rows.push({
        icon: 'notebook-pen',
        iconClass: 'bg-error/15 text-error',
        title: this.#count(grades.coursesWithEmptyCells, 'pending.gradesOne', 'pending.gradesMany'),
        detail: this.#count(grades.emptyCells, 'pending.emptyCellsOne', 'pending.emptyCellsMany'),
        link: grades.topCourseId ? ['/courses', grades.topCourseId] : '/courses',
      });
    }
    if (summary.familyMessages.unanswered > 0) {
      rows.push({
        icon: 'message-circle-warning',
        iconClass: 'bg-info/15 text-info',
        title: this.#count(summary.familyMessages.unanswered, 'pending.answerOne', 'pending.answerMany'),
        detail: this.t('pending.fromGuardians'),
        link: '/communication/direct',
      });
    }
    if (grades && grades.unpublished > 0) {
      rows.push({
        icon: 'send',
        iconClass: 'bg-action-subtle text-primary',
        title: this.#count(grades.unpublished, 'pending.publishOne', 'pending.publishMany'),
        detail: this.#count(grades.coursesWithUnpublished, 'pending.inOneCourse', 'pending.inManyCourses'),
        link: grades.topCourseId ? ['/courses', grades.topCourseId] : '/courses',
      });
    }
    // BR-HOM-001.23: the quizzes go last.
    if (quizzes?.top && quizzes.answersToGrade > 0) {
      const { top } = quizzes;
      rows.push({
        icon: 'list-checks',
        iconClass: 'bg-warning/15 text-warning',
        title: this.#count(quizzes.answersToGrade, 'pending.gradeOne', 'pending.gradeMany'),
        detail: this.t('pending.gradeDetail', { title: top.title, course: top.courseName, count: top.count }),
        link: ['/quizzes', top.quizId, 'grade'],
      });
    }
    if (quizzes && quizzes.unscheduled > 0) {
      const only = quizzes.unscheduledQuizId;
      rows.push({
        icon: 'calendar-clock',
        iconClass: 'bg-action-subtle text-primary',
        title: this.#count(quizzes.unscheduled, 'pending.scheduleOne', 'pending.scheduleMany'),
        detail: this.t('pending.noSchedule'),
        link: only ? ['/quizzes', only] : '/quizzes',
        query: only ? { tab: 'schedule' } : { state: 'DRAFT' },
      });
    }
    return rows;
  });

  typeOf(item: TeacherWeekItem) {
    return assignmentTypeOf(item, this.i18n.language());
  }

  dueLabel(item: TeacherWeekItem): string {
    const timeZone = this.week.value()?.timezone ?? 'UTC';
    return this.formats.current().weekdayDate(item.dueAt, { timeZone });
  }

  takeAttendance(slot: TeacherSlot) {
    const today = this.today.value();
    if (!today) return;
    this.#modal
      .open(AttendanceForm, {
        title: () => this.#attendanceT('form.newTitle'),
        size: 'large',
        data: {
          courseId: slot.course.id,
          groups: [slot.classGroup],
          classGroupId: slot.classGroup.id,
          date: today.date,
        },
      })
      .closed.subscribe(() => {
        this.today.reload();
        this.summary.reload();
      });
  }
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Where a class stands at `now` (minutes): not started, in progress, or over. */
function phaseOf(slot: { startTime: string; endTime: string }, now: number): 'later' | 'now' | 'past' {
  if (now < toMinutes(slot.startTime)) return 'later';
  return now < toMinutes(slot.endTime) ? 'now' : 'past';
}

/** "Matemáticas, 8.° A": a class named in a list or a sentence. */
const classTitle = (slot: { course: { name: string }; classGroup: { name: string } }) => `${slot.course.name}, ${slot.classGroup.name}`;

/** Spanish says "a la 1:00" and "a las 2:00": the key for the hour, `<stem>One` or `<stem>Many`. */
const byHour = <K extends string>(stem: K, time: string): `${K}One` | `${K}Many` =>
  Number(time.slice(0, 2)) % 12 === 1 ? `${stem}One` : `${stem}Many`;

const daysFrom = (today: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
