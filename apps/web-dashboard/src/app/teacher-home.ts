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
import { LanguageFormats } from '@/shared';
import { atTime, capitalize, oneDecimal, sentence, theTime } from './core/formatting';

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
/** `at` is "a las 8:40 a. m.", for the sentence about the next class. */
type TuDiaRow = { time: string; at?: string; title: string; meta: string; location: string; isClass: boolean };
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
const ORDINALS = ['primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava', 'novena', 'décima'];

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

/** Labels as in the assignment form. */
const ASSIGNMENT_TYPES: Record<AssignmentType, { label: string; tone: BadgeTone }> = {
  NEW: { label: 'Nuevo', tone: 'neutral' },
  HOMEWORK: { label: 'Tarea', tone: 'info' },
  EXAM: { label: 'Examen', tone: 'warning' },
  PROJECT: { label: 'Proyecto', tone: 'action' },
  QUIZ: { label: 'Quiz', tone: 'neutral' },
  PAPER: { label: 'Ensayo', tone: 'success' },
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
          <span class="flex-1 text-left">Buscar o ir a…</span>
          <kbd class="type-caption rounded-full bg-surface-2 px-2 text-ink" aria-hidden="true">{{ palette.shortcutLabel }}</kbd>
        </button>
      }
    </header>

    <section uiCard class="mb-7" aria-label="Tu día" [attr.aria-busy]="!today.hasValue() && !today.error()">
      <div class="px-4 pt-6 pb-5 sm:px-7 sm:pt-7">
        @if (today.error()) {
          <div uiAlert tone="danger" role="alert">
            <span>No se pudo cargar tu horario de hoy.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="today.reload()">Reintentar</button>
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
                    Tomar asistencia
                  </button>
                } @else if (c.taken) {
                  <p class="flex items-center gap-2 font-medium text-ink-strong">
                    <ui-icon name="check" class="text-xl text-success" />
                    {{ c.taken }}
                  </p>
                }
                <a class="link link-primary font-medium" [routerLink]="c.link.route">{{ c.link.label }}</a>
                @if (c.remoteLink) {
                  <a class="link link-primary font-medium" [href]="c.remoteLink" target="_blank" rel="noopener noreferrer">Abrir enlace</a>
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
                  <span class="font-medium text-warning">{{ missed.length }} sin asistencia:</span>
                  @for (m of missed; track m.id) {
                    <button type="button" class="link link-primary font-medium" (click)="takeAttendance(m)">
                      Tomar asistencia de {{ m.classGroup.name }}
                    </button>
                  }
                }
              }
            </p>
          }
        } @else {
          <div aria-label="Cargando">
            <span uiSkeleton class="block h-4 w-1/3"></span>
            <span uiSkeleton class="mt-3 block h-10 w-2/3"></span>
            <span uiSkeleton class="mt-3 block h-4 w-1/2"></span>
            <span uiSkeleton class="mt-6 block h-3.5 w-full rounded-full"></span>
          </div>
        }
      </div>
    </section>

    @if (summary.value()?.periodClose; as close) {
      <div uiAlert tone="info" class="mb-4">
        <ui-icon name="calendar-clock" />
        <span class="flex-1">
          <strong>{{ periodCloseTitle() }}</strong>
          @if (summary.value()?.grades; as grades) {
            @if (grades.coursesWithEmptyCells > 0) {
              · faltan notas en {{ grades.coursesWithEmptyCells }} de tus {{ grades.totalCourses }} cursos.
            } @else {
              · tus cursos tienen todas las notas.
            }
          }
        </span>
        <a routerLink="/courses" class="link font-medium">Ver mis cursos</a>
      </div>
    }

    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <lib-stat-card
        label="Entregas por revisar"
        [value]="toReviewValue()"
        [helper]="toReviewHelper()"
        icon="inbox"
        color="warning"
      />
      <lib-stat-card
        label="Asistencia de mis grupos"
        [value]="attendanceValue()"
        [helper]="attendanceHelper()"
        icon="user-check"
        color="success"
      />
      <lib-stat-card
        label="Promedio de mis cursos"
        [value]="averageValue()"
        [helper]="averageHelper()"
        icon="star"
        color="primary"
      />
      <lib-stat-card
        label="Mensajes de acudientes"
        [value]="messagesValue()"
        [helper]="messagesHelper()"
        icon="messages-square"
        color="info"
      />
    </div>

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="pending-title">
        <div uiCardBody>
          <h2 id="pending-title" class="text-base font-semibold text-ink-strong">Pendientes</h2>
          @if (summary.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (summary.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>No se pudieron cargar tus pendientes.</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="summary.reload()">Reintentar</button>
            </div>
          } @else if (pendingRows().length === 0) {
            <lib-empty-state
              title="Todo al día"
              description="No tienes entregas ni notas pendientes."
              icon="circle-check-big"
              color="success"
            />
          } @else {
            <ul class="mt-1 flex flex-col">
              @for (row of pendingRows(); track row.title) {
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
            <h2 id="week-title" class="text-base font-semibold text-ink-strong">Asignaciones de la semana</h2>
            <a routerLink="/assignments" class="link link-primary text-sm">Ver todas</a>
          </div>
          @if (week.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (week.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>No se pudieron cargar las asignaciones de la semana.</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="week.reload()">Reintentar</button>
            </div>
          } @else if (weekItems().length === 0) {
            <lib-empty-state
              title="Sin asignaciones esta semana"
              description="Las asignaciones de tus cursos con fecha esta semana aparecerán aquí."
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
                        {{ item.course.name }} · {{ item.classGroup.name }} · vence {{ dueLabel(item) }}
                      </span>
                    </span>
                    @if (item.requireSubmission) {
                      <ui-meter
                        class="flex-[0_1_220px]"
                        [value]="item.submitted"
                        [max]="item.expected"
                        [label]="item.submitted + '/' + item.expected + ' entregaron'"
                      />
                    } @else {
                      <span uiBadge tone="neutral">Sin entrega en línea</span>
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
          <h2 id="attention-title" class="text-base font-semibold text-ink-strong">Necesitan atención</h2>
          @if (attention.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (attention.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>No se pudo cargar el seguimiento.</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="attention.reload()">Reintentar</button>
            </div>
          } @else if (attentionStudents().length === 0) {
            <lib-empty-state
              title="Nadie en riesgo"
              description="Aquí aparecen estudiantes con notas bajo la mínima, ausencias o tardanzas frecuentes."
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
                y {{ (attention.value()?.totalStudents ?? 0) - attentionStudents().length }} más
              </p>
            }
          }
        </div>
      </section>
      @if (lowScores().length) {
        <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="low-scores-title">
          <div uiCardBody>
            <h2 id="low-scores-title" class="text-base font-semibold text-ink-strong">Notas bajo la nota mínima en tu grupo</h2>
            <ul class="mt-3 flex flex-col gap-2" aria-labelledby="low-scores-title">
              @for (alert of lowScores(); track alert.id) {
                <li class="text-sm text-ink">{{ alert.message }}</li>
              }
            </ul>
            <a routerLink="/notifications" class="link link-primary mt-3 inline-block text-sm">Ver notificaciones</a>
          </div>
        </section>
      }
    </div>

    <div class="mt-6 flex flex-wrap gap-6">
      <section uiCard class="min-w-0 flex-[999_1_560px]" aria-labelledby="distribution-title">
        <div uiCardBody>
          <h2 id="distribution-title" class="text-base font-semibold text-ink-strong">
            Distribución de calificaciones
          </h2>
          <ui-chart-placeholder
            class="mt-2"
            kind="Histograma"
            description="Notas del curso elegido por rango en la escala de su plan de estudio, con líneas en aprobación y excelencia y comparación con el periodo anterior"
            source="student_grades / grade_metrics"
          />
        </div>
      </section>

      <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="family-title">
        <div uiCardBody>
          <div class="flex items-center justify-between">
            <h2 id="family-title" class="text-base font-semibold text-ink-strong">Mensajes de acudientes</h2>
            <a routerLink="/communication/direct" class="link link-primary text-sm">Ir a mensajes</a>
          </div>
          @if (attention.isLoading()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (attention.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>No se pudieron cargar los mensajes.</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="attention.reload()">Reintentar</button>
            </div>
          } @else if (familyThreads().length === 0) {
            <lib-empty-state
              title="Sin mensajes por responder"
              description="Los mensajes de acudientes que esperan tu respuesta aparecerán aquí."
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
                      [attr.aria-label]="thread.unread ? 'Sin leer' : null"
                      [attr.role]="thread.unread ? 'img' : null"
                    ></span>
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center gap-x-2">
                        <span class="font-medium text-ink-strong">{{ thread.senderName }}</span>
                        <span class="text-xs text-ink-muted">{{ thread.lastMessageAt | timeAgo }}</span>
                        @if (thread.stale) {
                          <span uiBadge tone="warning" size="sm">Más de 48 h</span>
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

  /** ASM-001-S08: unread alerts about the homeroom group's scores below the pass mark (BR-ASM-001.12). */
  public lowScoreAlerts = httpResource<{ notifications: { id: string; message: string }[]; unread: number }>(() => ({
    url: '/api/v1/notifications',
    params: { type: 'LOW_GRADE_HOMEROOM', unread: 'true', take: '5' },
  }));
  public lowScores = computed(() => this.lowScoreAlerts.value()?.notifications ?? []);
  public familyThreads = computed(() => this.attention.value()?.threads ?? []);

  public averageValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    const average = this.summary.value()?.average;
    if (!average || average.value === null) return '—';
    return average.max !== null
      ? `${this.gradeText(average.value)} / ${this.gradeText(average.max)}`
      : this.gradeText(average.value);
  });

  public averageHelper = computed(() => {
    if (this.summary.error()) return 'No se pudo cargar';
    const average = this.summary.value()?.average;
    if (!average) return 'Sin periodo activo';
    if (average.studentsBelowPass === null) return 'Escala de notas no configurada';
    return average.studentsBelowPass === 0
      ? 'Nadie bajo la nota mínima'
      : `${plural(average.studentsBelowPass, 'estudiante', 'estudiantes')} bajo la nota mínima`;
  });

  public messagesValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    return String(this.summary.value()?.familyMessages.unanswered ?? '—');
  });

  public messagesHelper = computed(() => {
    if (this.summary.error()) return 'No se pudo cargar';
    const messages = this.summary.value()?.familyMessages;
    if (!messages || messages.unanswered === 0) return 'Nada por responder';
    return messages.stale > 0 ? `Sin responder · ${messages.stale} desde hace más de 48 h` : 'Sin responder';
  });

  private gradeText(value: number): string {
    return oneDecimal(this.formats.current(), value);
  }

  reasonLabel(reason: AttentionReason): string {
    switch (reason.kind) {
      case 'BELOW_PASS':
        return `${reason.course?.name ?? 'Curso'} ${this.gradeText(reason.value)}`;
      case 'DROP':
        return `Bajó ${this.gradeText(reason.value)} en ${reason.course?.name ?? 'un curso'}`;
      case 'ABSENCES':
        return plural(reason.value, 'ausencia', 'ausencias');
      case 'LATE':
        return plural(reason.value, 'tardanza', 'tardanzas');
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
    const finish: TuDiaRow = { time: formats.clock(lastEnd), title: 'Terminas por hoy', meta: 'No tienes más clases', location: '', isClass: false };
    const rowOf = (slot: TeacherSlot): TuDiaRow => ({
      time: formats.clock(slot.startTime),
      at: atTime(formats, slot.startTime),
      title: classTitle(slot),
      meta: [slot.blockLabel, slot.remote ? 'clase virtual' : slot.location].filter(Boolean).join(', '),
      location: slot.remote ? '' : slot.location,
      isClass: true,
    });
    const afterSentence = (rows: TuDiaRow[]) => {
      const first = rows[0];
      if (!first?.isClass) return 'Después, terminas por hoy.';
      return sentence(`Después, ${first.title} ${first.at}${first.location ? ` en ${first.location}` : ''}`);
    };
    const schedule = { label: 'Ver mi horario', route: '/teacher/schedule' };

    if (current) {
      const slot = current.slot;
      const rows = [...later.map((c) => rowOf(c.slot)), finish];
      return {
        live: true,
        status: `En clase, termina ${inMinutes(toMinutes(slot.endTime) - now, slot.endTime, formats)}`,
        title: slot.course.name,
        meta: classMeta(slot, formats),
        slot,
        remoteLink: slot.remote ? slot.remoteLink : '',
        canTakeAttendance: !slot.attendance,
        taken: takenText(slot),
        link: { label: 'Abrir la clase', route: ['/courses', slot.course.id] },
        heading: 'Después',
        rows,
        after: afterSentence(rows),
      };
    }

    if (later.length) {
      const slot = later[0].slot;
      const rows = [...later.slice(1).map((c) => rowOf(c.slot)), finish];
      const wait = toMinutes(slot.startTime) - now;
      return {
        live: false,
        status: `Estás libre hasta ${theTime(formats, slot.startTime)}`,
        title: slot.course.name,
        meta: `${classMeta(slot, formats)} Empieza en ${duration(wait)}.`,
        slot,
        remoteLink: slot.remote ? slot.remoteLink : '',
        canTakeAttendance: false,
        taken: '',
        link: { label: 'Ver la clase', route: ['/courses', slot.course.id] },
        heading: 'Y luego',
        rows,
        after: afterSentence(rows),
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
            meta: [next.slot.blockLabel, next.slot.remote ? 'clase virtual' : next.slot.location].filter(Boolean).join(', '),
            location: '',
            isClass: true,
          },
        ]
      : [];
    return {
      live: false,
      status: none ? 'Hoy no tienes clases' : 'Sin más clases hoy',
      title: none ? 'Un día para ponerte al día' : 'Terminaste tus clases de hoy',
      meta: next
        ? sentence(`Tu próxima clase es ${classTitle(next.slot)}, ${dayPhrase(d.date, next.date, formats)} ${atTime(formats, next.slot.startTime)}`)
        : 'No tienes clases en los próximos 7 días.',
      slot: null,
      remoteLink: '',
      canTakeAttendance: false,
      taken: '',
      link: schedule,
      heading: next ? capitalize(dayPhrase(d.date, next.date, formats)) : '',
      rows: nextRow,
      after: '',
    };
  });

  /** FR-HOM-001.38: the school's blocks for today, the teacher's classes filled by state, the rest bare rail. */
  public trackBlocks = computed<DayTrackBlock[]>(() => {
    const d = this.#day();
    const classes = this.#classes();
    if (!d || !classes.length) return [];
    return d.day.blocks.map((block): DayTrackBlock => {
      const mine = block.kind === 'class' ? classes.filter((c) => c.slot.blockLabel === block.label) : [];
      if (!mine.length) return { start: block.start, end: block.end, kind: block.kind, label: block.label, status: 'free' };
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
        label: block.label,
        status,
        caption: [...new Set(mine.map((c) => c.slot.classGroup.name))].join(', '),
        missedCount: missed,
        missedText: 'Sin tomar',
      };
    });
  });

  /** The classes that ended without attendance, each one a way to take it (FR-HOM-001.38). */
  public missedSlots = computed(() => this.#classes().filter((c) => c.phase === 'past' && !c.slot.attendance).map((c) => c.slot));

  /** "4 clases hoy. Diste 2. Estás en la tercera." The classes without attendance follow as links. */
  public daySummary = computed(() => {
    if (!this.#day()) return '';
    const classes = this.#classes();
    if (!classes.length) return 'Hoy no hay clases en tu horario.';
    const ended = classes.filter((c) => c.phase === 'past').length;
    const left = classes.filter((c) => c.phase === 'later').length;
    const index = classes.findIndex((c) => c.phase === 'now') + 1;
    const parts = [`${plural(classes.length, 'clase', 'clases')} hoy.`];
    if (ended) parts.push(`Diste ${ended}.`);
    if (index) parts.push(index <= ORDINALS.length ? `Estás en la ${ORDINALS[index - 1]}.` : `Estás en la clase ${index}.`);
    else if (left) parts.push(`Te ${left === 1 ? 'queda 1' : `quedan ${left}`}.`);
    return parts.join(' ');
  });

  public greeting = computed(() => {
    const d = this.#day();
    if (!d) return 'Hola';
    const hour = Number(d.time.slice(0, 2));
    const salutation = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
    return `${salutation}, ${d.firstName}`;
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
    const rate = this.summary.value()?.attendance.rate;
    return rate === null || rate === undefined ? '—' : this.formats.current().percent(rate, { maxFractionDigits: 0 });
  });

  public attendanceHelper = computed(() => {
    if (this.summary.error()) return 'No se pudo cargar';
    const lowest = this.summary.value()?.attendance.lowestGroup;
    return lowest ? `Esta semana · ${lowest.name} es el más bajo (${this.formats.current().percent(lowest.rate, { maxFractionDigits: 0 })})` : 'Esta semana';
  });

  public periodCloseTitle = computed(() => {
    const close = this.summary.value()?.periodClose;
    if (!close) return '';
    if (close.daysLeft === 0) return `Hoy cierra el ${close.name}`;
    return `Cierre del ${close.name} en ${close.daysLeft} ${close.daysLeft === 1 ? 'día' : 'días'}`;
  });

  public toReviewValue = computed(() => {
    if (this.summary.isLoading()) return '…';
    return String(this.summary.value()?.toReview.submissions ?? '—');
  });

  public toReviewHelper = computed(() => {
    if (this.summary.error()) return 'No se pudo cargar';
    const review = this.summary.value()?.toReview;
    if (!review || review.submissions === 0) return 'Nada por revisar';
    const parts = [review.assignments === 1 ? 'De 1 asignación' : `De ${review.assignments} asignaciones`];
    if (review.oldestSubmittedAt) {
      const days = Math.floor((Date.now() - new Date(review.oldestSubmittedAt).getTime()) / 86_400_000);
      parts.push(
        days <= 0 ? 'la más antigua es de hoy' : `la más antigua ${this.formats.current().ago(review.oldestSubmittedAt)}`,
      );
    }
    return parts.join(' · ');
  });

  /** FR-HOM-001.8 rows with a non-zero count, each linking to where it is resolved. */
  public pendingRows = computed<PendingRow[]>(() => {
    const summary = this.summary.value();
    if (!summary) return [];
    const rows: PendingRow[] = [];
    const { toReview, grades, quizzes } = summary;
    if (toReview.submissions > 0) {
      rows.push({
        icon: 'clipboard-check',
        iconClass: 'bg-warning/15 text-warning',
        title: `Revisar ${plural(toReview.submissions, 'entrega', 'entregas')}`,
        detail: toReview.top
          ? `${toReview.top.title} (${toReview.top.courseName}) · ${toReview.top.count} por revisar`
          : '',
        link: toReview.top ? ['/assignments', toReview.top.assignmentId] : '/assignments',
      });
    }
    if (grades && grades.emptyCells > 0) {
      rows.push({
        icon: 'notebook-pen',
        iconClass: 'bg-error/15 text-error',
        title: `Completar notas en ${plural(grades.coursesWithEmptyCells, 'curso', 'cursos')}`,
        detail: `${plural(grades.emptyCells, 'casilla vacía', 'casillas vacías')} en el periodo`,
        link: grades.topCourseId ? ['/courses', grades.topCourseId] : '/courses',
      });
    }
    if (summary.familyMessages.unanswered > 0) {
      rows.push({
        icon: 'message-circle-warning',
        iconClass: 'bg-info/15 text-info',
        title: `Responder ${plural(summary.familyMessages.unanswered, 'mensaje', 'mensajes')}`,
        detail: 'De acudientes',
        link: '/communication/direct',
      });
    }
    if (grades && grades.unpublished > 0) {
      rows.push({
        icon: 'send',
        iconClass: 'bg-action-subtle text-primary',
        title: `Publicar ${plural(grades.unpublished, 'calificación', 'calificaciones')}`,
        detail: `En ${plural(grades.coursesWithUnpublished, 'curso', 'cursos')}`,
        link: grades.topCourseId ? ['/courses', grades.topCourseId] : '/courses',
      });
    }
    // BR-HOM-001.23: the quizzes go last.
    if (quizzes?.top && quizzes.answersToGrade > 0) {
      const { top } = quizzes;
      rows.push({
        icon: 'list-checks',
        iconClass: 'bg-warning/15 text-warning',
        title: `Calificar ${plural(quizzes.answersToGrade, 'respuesta', 'respuestas')}`,
        detail: `${top.title} (${top.courseName}) · ${top.count} por calificar`,
        link: ['/quizzes', top.quizId, 'grade'],
      });
    }
    if (quizzes && quizzes.unscheduled > 0) {
      const only = quizzes.unscheduledQuizId;
      rows.push({
        icon: 'calendar-clock',
        iconClass: 'bg-action-subtle text-primary',
        title: `Programar ${plural(quizzes.unscheduled, 'quiz', 'quizzes')}`,
        detail: 'Sin horario',
        link: only ? ['/quizzes', only] : '/quizzes',
        query: only ? { tab: 'schedule' } : { state: 'DRAFT' },
      });
    }
    return rows;
  });

  typeOf(item: TeacherWeekItem) {
    return ASSIGNMENT_TYPES[item.type] ?? ASSIGNMENT_TYPES.NEW;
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
        title: 'Nueva asistencia',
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

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Where a class stands at `now` (minutes): not started, in progress, or over. */
function phaseOf(slot: { startTime: string; endTime: string }, now: number): 'later' | 'now' | 'past' {
  if (now < toMinutes(slot.startTime)) return 'later';
  return now < toMinutes(slot.endTime) ? 'now' : 'past';
}

/** "20 minutos", "1 h 5 min". */
function duration(minutes: number) {
  const m = Math.max(1, minutes);
  if (m < 60) return plural(m, 'minuto', 'minutos');
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/** "en 20 minutos", or the clock time when it is far off. */
function inMinutes(minutes: number, end: string, formats: LanguageFormats) {
  return minutes < 60 ? `en ${duration(minutes)}` : atTime(formats, end);
}

/** "Matemáticas, 8.° A": a class named in a list or a sentence. */
const classTitle = (slot: { course: { name: string }; classGroup: { name: string } }) => `${slot.course.name}, ${slot.classGroup.name}`;

/** "Bloque 5, de 10:25 a 11:10. Aula 12, 32 estudiantes." */
function classMeta(slot: TeacherSlot, formats: LanguageFormats) {
  const time = `de ${formats.clock(slot.startTime)} a ${formats.clock(slot.endTime)}`;
  const when = sentence(`${slot.classGroup.name}. ${slot.blockLabel ? `${slot.blockLabel}, ${time}` : capitalize(time)}`);
  const where = [slot.remote ? 'Clase virtual' : slot.location, slot.studentCount ? plural(slot.studentCount, 'estudiante', 'estudiantes') : '']
    .filter(Boolean)
    .join(', ');
  return where ? `${when} ${where}.` : when;
}

const takenText = (slot: TeacherSlot) =>
  slot.attendance ? `Asistencia tomada, ${slot.attendance.presentOrLate} de ${slot.attendance.total}` : '';

/** "mañana", or "el martes" for any other day. */
function dayPhrase(today: string, date: string, formats: LanguageFormats) {
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days === 1 ? 'mañana' : `el ${formats.weekdayName(date)}`;
}
