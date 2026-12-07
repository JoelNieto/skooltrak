import { Alert } from '#/ui/alert';
import { Badge, BadgeTone } from '#/ui/badge';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { courseColorVar } from '#/ui/course-cover';
import { Icon } from '#/ui/icon';
import { UI_ICONS, UiIconName } from '#/ui/icons';
import { Skeleton } from '#/ui/skeleton';
import {
  ATTENDANCE_STATUS_LABELS,
  ChannelSummary,
  DEFAULT_SUBJECT_ICON,
  gradeText,
  HomeTone,
  HomeWorkItem,
  isCourseColor,
  ParentAttendanceStatus,
  ParentCourseDetailResponse,
  ParentCourseGrade,
  scheduleText,
  workDueLabel,
  workStatusOf,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { teacherAvatar } from '../messages/message-rows';
import { NewMessageSheet } from '../messages/new-message-sheet';
import { RowAvatar } from '../messages/row-avatar';
import { ChannelFeed } from '../messages/channel-feed';
import { channelResource } from '../messages/channel-resource';
import { refreshable } from '../core/screen-refresh';
import { goBack } from '../core/back-button';

type Tab = 'work' | 'grades' | 'attendance' | 'channel';

const TABS: { id: Tab; label: string }[] = [
  { id: 'work', label: 'Tareas' },
  { id: 'grades', label: 'Notas' },
  { id: 'attendance', label: 'Asistencia' },
  { id: 'channel', label: 'Canal' },
];

/** The order the Asistencia tab lists statuses in. */
const ATTENDANCE_ORDER: ParentAttendanceStatus[] = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'SICK_LEAVE'];

const percent = new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 0 });
const gradeDay = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * MOB-003-S04, FR-MOB-003.13: one course of one child, for a period, as in the design's course page:
 * a header in the course's color with its icon, name and weekly times; the teacher's card over its
 * edge; three figures (average, attendance in this course, entregas); and the Tareas / Notas /
 * Asistencia tabs over edge-to-edge lists. Published grades only (BR-MOB-003.7). The course's channel
 * lives here too, on a *Canal* tab: its posts, confirmations and replies, as in Mensajes.
 */
@Component({
  selector: 'mob-course-detail',
  imports: [Alert, Badge, Button, ChannelFeed, EmptyState, Icon, NewMessageSheet, RouterLink, RowAvatar, Skeleton],
  template: `
    <div class="page" data-testid="course-detail">
      @if (detail.value(); as d) {
        <header class="head" [style.background-color]="heroDeep()" [style.color]="heroInk()">
          <ui-icon [name]="iconName()" class="head-art" aria-hidden="true" />
          <div class="head-bar">
            <button type="button" class="head-btn" aria-label="Volver" data-testid="course-back" (click)="back()">
              <ui-icon name="chevron-left" />
            </button>
            <span class="head-caption">{{ d.student.name }}{{ d.student.classGroup ? ' · ' + d.student.classGroup.name : '' }}</span>
            <span class="head-spacer"></span>
          </div>
          <div class="head-body">
            <span class="head-tile" [style.color]="heroColor()"><ui-icon [name]="iconName()" /></span>
            <div>
              <h1 class="title">{{ d.course.subjectName }}</h1>
              @if (schedule(); as when) {
                <a
                  class="head-sub head-link type-num"
                  routerLink="/schedule"
                  [queryParams]="{ child: studentId() }"
                  [attr.aria-label]="when + ', ver horario'"
                  data-testid="course-schedule-link"
                >
                  {{ when }}
                  <ui-icon name="chevron-right" aria-hidden="true" />
                </a>
              } @else {
                <p class="head-sub">Sin horario</p>
              }
            </div>
          </div>
        </header>

        <div class="mx lift">
          <div class="box teacher">
            <mob-row-avatar [avatar]="avatarOf(d.course.teacherName)" [imageUrl]="d.teacherImageUrl" data-testid="teacher-avatar" />
            <span class="teacher-text">
              <span class="strong">{{ d.course.teacherName ?? 'Sin docente asignado' }}</span>
              <span class="sub">Docente de la materia</span>
            </span>
            @if (d.canWrite && d.teacherUserId) {
              <!-- FR-MOB-005.10: the sheet opens with this child and this teacher already chosen. -->
              <button uiButton variant="secondary" size="sm" type="button" data-testid="course-write" (click)="writing.set(true)">
                <ui-icon name="message-circle" />
                Escribir
              </button>
              <mob-new-message-sheet [(open)]="writing" [forChild]="d.student.id" [toTeacher]="d.teacherUserId" />
            }
          </div>
        </div>

        <section class="mx figures" aria-label="Resumen del curso">
          <div class="figure">
            @if (d.average === null) {
              <span class="empty">sin notas</span>
            } @else {
              <span class="value type-num" [attr.data-band]="d.band">{{ score(d.average) }}</span>
            }
            <span class="caption">Promedio</span>
          </div>
          <div class="figure">
            @if (d.attendance.rate === null) {
              <span class="empty">sin registros</span>
            } @else {
              <span class="value type-num">{{ pct(d.attendance.rate) }}</span>
            }
            <span class="caption">Asistencia</span>
          </div>
          <div class="figure">
            @if (d.submissions.total) {
              <span class="value type-num">{{ d.submissions.handedIn }}/{{ d.submissions.total }}</span>
            } @else {
              <span class="empty">sin entregas</span>
            }
            <span class="caption">Entregas</span>
          </div>
        </section>

        <div role="tablist" aria-label="Secciones del curso" class="mx seg">
          @for (t of visibleTabs(); track t.id) {
            <button
              type="button"
              role="tab"
              class="seg-btn tap"
              [class.seg-on]="activeTab() === t.id"
              [attr.aria-selected]="activeTab() === t.id"
              [attr.data-testid]="t.id === 'channel' ? 'course-channel-tab' : null"
              (click)="activeTab.set(t.id)"
            >
              {{ t.label }}
              @if (t.id === 'channel' && channelUnread() > 0) {
                <span class="seg-count" [attr.aria-label]="channelUnread() + ' sin leer'">{{ channelUnread() }}</span>
              }
            </button>
          }
        </div>

        <div class="sect">
          <h2 class="h">{{ tabLabel() }}</h2>
          @if (activeTab() === 'channel') {
            @if (openChannel(); as c) {
              <span class="caption">{{ c.name }}</span>
            }
          } @else if (activeTab() === 'work') {
            <a class="sect-link tap" routerLink="/tareas" [queryParams]="{ child: studentId() }" data-testid="course-calendar">
              <ui-icon name="calendar-days" />Calendario
            </a>
          } @else if (d.period) {
            <span class="caption">{{ d.period.name }}</span>
          }
        </div>

        @switch (activeTab()) {
          @case ('work') {
            <section role="tabpanel" aria-label="Tareas">
              @if (d.work.length) {
                <ul class="inset-list rows with-icon" role="list">
                  @for (item of d.work; track item.assignmentId) {
                    <li>
                      <a class="row link-row" [routerLink]="['/courses', studentId(), courseId(), 'assignments', item.assignmentId]">
                        <span class="row-icon" [attr.data-tone]="statusOf(item).tone"><ui-icon [name]="workIcon(item)" /></span>
                        <span class="row-main">
                          <span class="strong">{{ item.title }}</span>
                          <span class="sub type-num">{{ due(item) }}</span>
                        </span>
                        <span uiBadge [tone]="tone(statusOf(item).tone)">{{ statusOf(item).label }}</span>
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <div class="mx">
                  <lib-empty-state title="Sin tareas" description="No hay tareas para este periodo." icon="clipboard-list" />
                </div>
              }
            </section>
          }
          @case ('grades') {
            <section role="tabpanel" aria-label="Notas">
              @if (d.grades.length) {
                <ul class="inset-list rows" role="list">
                  @for (g of d.grades; track g.id) {
                    <li class="row">
                      <span class="row-main">
                        <span class="strong">{{ g.title }}</span>
                        <span class="sub type-num">{{ gradeSub(g) }}</span>
                      </span>
                      @if (g.excused) {
                        <span uiBadge tone="neutral">Exenta</span>
                      } @else {
                        <span class="grade type-num" [attr.data-band]="g.band">{{ score(g.score) }}</span>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <div class="mx">
                  <lib-empty-state
                    title="Sin notas publicadas"
                    description="Las notas aparecen aquí cuando el docente las publica."
                    icon="star"
                  />
                </div>
              }
            </section>
          }
          @case ('attendance') {
            <section role="tabpanel" aria-label="Asistencia">
              @if (attendanceRows().length) {
                <ul class="inset-list rows" role="list">
                  @for (row of attendanceRows(); track row.status) {
                    <li class="row">
                      <span class="row-main strong">{{ row.label }}</span>
                      <span class="grade type-num">{{ row.count }}</span>
                    </li>
                  }
                </ul>
              } @else {
                <div class="mx">
                  <lib-empty-state
                    title="Sin registros de asistencia"
                    description="Aún no hay asistencia tomada en este curso para el periodo."
                    icon="clipboard-check"
                  />
                </div>
              }
            </section>
          }
          @case ('channel') {
            <!-- The course's channels (COM-003, COURSE scope) the guardian is in through this child. -->
            <section role="tabpanel" aria-label="Canal" data-testid="course-channel">
              @if (courseChannels().length > 1) {
                <div role="group" aria-label="Canales del curso" class="chips">
                  @for (c of courseChannels(); track c.id) {
                    <button type="button" class="chip" [attr.aria-pressed]="openChannelId() === c.id" (click)="openChannelId.set(c.id)">
                      {{ c.name }}
                      @if (c.unread > 0 && !read().has(c.id)) {
                        <span class="chip-dot" aria-label="Sin leer"></span>
                      }
                    </button>
                  }
                </div>
              }
              @if (channels.error()) {
                <div uiAlert tone="danger" class="mx">
                  <ui-icon name="circle-alert" />
                  <span>No se pudo cargar el canal del curso.</span>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="channels.reload()">Reintentar</button>
                </div>
              } @else if (channels.value() && !courseChannels().length) {
                <div class="mx">
                  <lib-empty-state
                    title="Sin canal"
                    description="Cuando el docente abra un canal para este curso, sus avisos aparecerán aquí."
                    icon="messages-square"
                  />
                </div>
              } @else if (feed.error()) {
                <div uiAlert tone="danger" class="mx">
                  <ui-icon name="circle-alert" />
                  <span>No se pudo abrir el canal.</span>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="feed.reload()">Reintentar</button>
                </div>
              } @else if (feed.value(); as c) {
                <mob-channel-feed [channel]="c" />
              } @else {
                <div class="mx skeletons" aria-busy="true" aria-label="Cargando canal">
                  <div uiSkeleton class="block h-24 w-full"></div>
                </div>
              }
            </section>
          }
        }
      } @else {
        <header class="plain-bar">
          <button type="button" class="back" aria-label="Volver" (click)="back()"><ui-icon name="chevron-left" /></button>
        </header>
        @if (detail.error()) {
          <div uiAlert tone="danger" class="mx">
            <ui-icon name="circle-alert" />
            <span>{{ errorText() }}</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="detail.reload()">Reintentar</button>
          </div>
        } @else {
          <div class="mx skeletons" aria-busy="true" aria-label="Cargando curso">
            <div uiSkeleton class="block h-40 w-full"></div>
            <div uiSkeleton class="block h-16 w-full"></div>
            <div uiSkeleton class="block h-32 w-full"></div>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      padding-bottom: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    /* The design's course header: the course's color, under the status bar, rounded at the bottom. */
    .head {
      position: relative;
      overflow: hidden;
      margin-top: calc(-1 * env(safe-area-inset-top));
      padding: env(safe-area-inset-top) 0 3rem;
      border-radius: 0 0 1.75rem 1.75rem;
    }
    .head-art {
      position: absolute;
      right: -1.875rem;
      bottom: -2.125rem;
      font-size: 12.5rem;
      opacity: 0.14;
      pointer-events: none;
    }
    .head-bar {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 3.75rem;
      padding: 1rem 1rem 0.25rem;
    }
    .head-btn,
    .head-spacer {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
    }
    .head-btn {
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 9999px;
      background: color-mix(in oklab, currentColor 16%, transparent);
      color: inherit;
      font-size: 1.5rem;
    }
    .head-caption {
      flex: 1;
      text-align: center;
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.02em;
    }
    .head-body {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.875rem;
      padding: 0.5rem 1.25rem 0;
    }
    .head-body > div {
      min-width: 0;
    }
    .head-tile {
      flex: none;
      width: 3.5rem;
      height: 3.5rem;
      display: grid;
      place-items: center;
      border-radius: 1rem;
      background: var(--ui-surface-1);
      font-size: 1.75rem;
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.625rem;
      line-height: 2rem;
      font-weight: 700;
      color: inherit;
    }
    .head-sub {
      margin: 0.125rem 0 0;
      font-size: 0.875rem;
      line-height: 1.25rem;
      opacity: 0.9;
    }
    .head-link {
      display: inline-flex;
      align-items: center;
      gap: 0.125rem;
      min-height: 2.75rem;
      margin: -0.5rem 0 -0.5rem;
      color: inherit;
      text-decoration: none;
    }
    .lift {
      position: relative;
      margin-top: -1.875rem;
      margin-bottom: 1rem;
    }
    .box {
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .teacher {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 0.75rem 0.75rem 0.875rem;
      box-shadow: 0 6px 16px color-mix(in oklab, var(--ui-ink-strong) 8%, transparent);
    }
    .teacher-text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .figures {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      margin-bottom: 1.25rem;
    }
    .figure {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      gap: 0.125rem;
      padding: 0.25rem 0.75rem;
    }
    .figure {
      position: relative;
    }
    /* Hairline between the figures; drawn, not a border, so the items themselves have none. */
    .figure + .figure::before {
      content: '';
      position: absolute;
      inset-block: 0.25rem;
      inset-inline-start: 0;
      width: 1px;
      background: var(--ui-line);
    }
    .empty {
      font-size: 0.8125rem;
      line-height: 2rem;
      color: var(--ui-ink-muted);
    }
    .value {
      font-family: var(--font-display);
      font-size: 1.75rem;
      line-height: 2rem;
      font-weight: 700;
    }
    .value[data-band='BELOW'],
    .grade[data-band='BELOW'] {
      color: var(--color-error);
    }
    .seg {
      display: flex;
      gap: 0.25rem;
      padding: 0.25rem;
      margin-bottom: 1rem;
      border-radius: 9999px;
      background: var(--ui-surface-2);
    }
    .seg-btn {
      flex: 1;
      min-height: 2.25rem;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: var(--ui-ink-muted);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
    }
    .seg-on {
      background: var(--ui-surface-1);
      color: var(--ui-ink-strong);
      box-shadow: 0 0 0 1px var(--ui-line);
    }
    .seg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.25rem;
    }
    .seg-count {
      min-width: 1.125rem;
      height: 1.125rem;
      padding: 0 0.3125rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-action);
      color: var(--ui-action-content);
      font-size: 0.6875rem;
      font-weight: 700;
    }
    .chips {
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      padding: 0 1rem 0.75rem;
      scrollbar-width: none;
    }
    .chip {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      min-height: 2.25rem;
      padding: 0 0.875rem;
      border-radius: 9999px;
      border: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: inherit;
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .chip[aria-pressed='true'] {
      border-color: var(--ui-ink-strong);
      background: var(--ui-ink-strong);
      color: var(--ui-surface-1);
    }
    .chip-dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 9999px;
      background: var(--ui-action);
    }
    .chip[aria-pressed='true'] .chip-dot {
      background: var(--ui-surface-1);
    }
    .sect {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0 2rem 0.5rem;
    }
    .h {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.125rem;
      line-height: 1.5rem;
      font-weight: 500;
    }
    .rows {
      margin: 0 1rem;
    }
    .with-icon {
      /* The icon (2.5rem) after the row's padding and gap. */
      --inset-divider-start: 4.25rem;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.5rem;
      padding: 0.75rem 1rem;
    }
    .sect-link {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--color-primary);
      text-decoration: none;
    }
    .link-row {
      color: inherit;
      text-decoration: none;
    }
    .row-icon {
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-surface-2);
      color: var(--ui-ink-strong);
      font-size: 1.125rem;
    }
    .row-icon[data-tone='danger'] {
      background: color-mix(in oklab, var(--color-error) 12%, transparent);
      color: var(--color-error);
    }
    .row-icon[data-tone='warning'] {
      background: color-mix(in oklab, var(--color-warning) 16%, transparent);
      color: var(--color-warning-content);
    }
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .strong {
      font-weight: 600;
    }
    .sub {
      margin: 0;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .caption {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--ui-ink-muted);
    }
    .grade {
      font-family: var(--font-display);
      font-size: 1.125rem;
      font-weight: 700;
    }
    .plain-bar {
      display: flex;
      align-items: center;
      padding: 0.5rem;
    }
    .back {
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: inherit;
      font-size: 1.5rem;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class CourseDetail {
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);

  /** FR-MOB-005.10: the teacher card's *Escribir* sheet is open. */
  protected readonly writing = signal(false);

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.detail, this.channels, this.feed);
    effect(() => {
      const opened = this.feed.error() ? undefined : this.feed.value();
      if (opened) untracked(() => this.read.update((ids) => new Set([...ids, opened.id])));
    });
  }

  /** Route parameters (`courses/:studentId/:courseId?periodId=&tab=`). */
  readonly studentId = input.required<string>();
  readonly courseId = input.required<string>();
  readonly periodId = input<string>();
  /** `?tab=`: the tab to open on, e.g. from a notification (MOB-003-S05) or Mensajes: `grades`, `attendance` or `channel`. */
  readonly tab = input<string | undefined>();
  /** `?channel=`: with `tab=channel`, which of the course's channels to open (from its row in Mensajes). */
  readonly channel = input<string | undefined>();
  protected readonly activeTab = linkedSignal<Tab>(() => {
    const asked = this.tab();
    return TABS.some((t) => t.id === asked) ? (asked as Tab) : 'work';
  });

  /** Back where the course was opened from (Cursos, Inicio, Horario, Notificaciones…), or to Cursos. */
  protected back(): void {
    goBack(this.#router, '/courses');
  }

  protected readonly detail = rxResource({
    params: () => ({ studentId: this.studentId(), courseId: this.courseId(), periodId: this.periodId() }),
    stream: ({ params }) =>
      this.#http.get<ParentCourseDetailResponse>(
        `/api/v1/home/parent/child/${params.studentId}/courses/${params.courseId}`,
        { params: params.periodId ? { periodId: params.periodId } : {} },
      ),
  });

  /** The design's header takes the course's color, with its readable ink. */
  readonly #colorKey = computed(() => {
    const color = this.detail.value()?.course.color;
    return isCourseColor(color) ? color : 'SLATE';
  });
  protected readonly heroColor = computed(() => courseColorVar(this.#colorKey()));
  /** The header band is the course's deep shade, so white text keeps 7:1 on it (DSG-001-S05). */
  protected readonly heroDeep = computed(() => `var(--color-course-${this.#colorKey().toLowerCase()}-deep)`);
  protected readonly heroInk = computed(() => `var(--color-course-${this.#colorKey().toLowerCase()}-content)`);
  protected readonly iconName = computed<UiIconName>(() => {
    const icon = this.detail.value()?.course.icon;
    return icon && icon in UI_ICONS ? (icon as UiIconName) : (DEFAULT_SUBJECT_ICON as UiIconName);
  });
  // ── Canal: the course's channels, inside the course ──
  /** The guardian's channels (cached for offline reading like the rest of Mensajes, FR .11). */
  protected readonly channels = rxResource({
    stream: () => this.#http.get<ChannelSummary[]>('/api/v1/communication/channels'),
  });
  /** COURSE channels of this course that reach the guardian through this child (BR-MOB-003.6). */
  protected readonly courseChannels = computed(() =>
    (this.channels.error() ? [] : (this.channels.value() ?? [])).filter(
      (c) =>
        c.scope === 'COURSE' && c.courseId === this.courseId() && (c.children ?? []).some((k) => k.id === this.studentId()),
    ),
  );
  /** The tab shows once the course has a channel, or when it was asked for. */
  protected readonly visibleTabs = computed(() =>
    TABS.filter((t) => t.id !== 'channel' || this.courseChannels().length > 0 || this.activeTab() === 'channel'),
  );
  protected readonly openChannelId = linkedSignal<string | null>(() => {
    const list = this.courseChannels();
    const asked = this.channel();
    return list.find((c) => c.id === asked)?.id ?? list[0]?.id ?? null;
  });
  protected readonly openChannel = computed(() => this.courseChannels().find((c) => c.id === this.openChannelId()) ?? null);
  /** Opened only while its tab is: opening marks it read (FR .7). */
  protected readonly feed = channelResource(() =>
    this.activeTab() === 'channel' ? (this.openChannelId() ?? undefined) : undefined,
  );
  /** Channels opened here since the list loaded: they no longer count as unread. */
  protected readonly read = signal<ReadonlySet<string>>(new Set());
  protected readonly channelUnread = computed(() =>
    this.courseChannels()
      .filter((c) => !this.read().has(c.id))
      .reduce((n, c) => n + c.unread, 0),
  );

  protected readonly tabLabel = computed(() => TABS.find((t) => t.id === this.activeTab())?.label ?? '');

  protected readonly avatarOf = teacherAvatar;
  protected readonly schedule = computed(() => scheduleText(this.detail.value()?.schedule ?? []));

  protected readonly attendanceRows = computed(() => {
    const counts = this.detail.value()?.attendance.counts ?? {};
    return ATTENDANCE_ORDER.filter((s) => (counts[s] ?? 0) > 0).map((status) => ({
      status,
      label: ATTENDANCE_STATUS_LABELS[status],
      count: counts[status] ?? 0,
    }));
  });

  /** 404: the course or period isn't this child's (BR-MOB-003.7, .8); 403: not your child. */
  protected readonly errorText = computed(() => {
    const status = (this.detail.error() as { status?: number } | undefined)?.status;
    if (status === 404) return 'Este curso no está disponible para tu hijo.';
    if (status === 403) return 'No puedes ver la información de este estudiante.';
    return 'No se pudo cargar el curso.';
  });

  protected score(n: number | null): string {
    return n === null ? '—' : gradeText(n);
  }
  protected pct(rate: number): string {
    return percent.format(rate);
  }
  protected tone(t: string): BadgeTone {
    return t as BadgeTone;
  }
  /** The row's icon, as in the design: overdue, pending, handed in. */
  protected workIcon(item: HomeWorkItem): UiIconName {
    const icons: Partial<Record<HomeTone, UiIconName>> = { danger: 'triangle-alert', warning: 'clock', success: 'check' };
    return icons[workStatusOf(item).tone] ?? 'clipboard-list';
  }
  protected statusOf(item: HomeWorkItem) {
    return workStatusOf(item);
  }
  protected due(item: HomeWorkItem): string {
    return workDueLabel(item);
  }
  protected gradeSub(g: ParentCourseGrade): string {
    const when = gradeDay.format(new Date(g.date));
    return g.bucket ? `${g.bucket} · ${when}` : when;
  }
}
