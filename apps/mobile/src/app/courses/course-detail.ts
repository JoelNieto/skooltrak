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
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

type Tab = 'work' | 'grades' | 'attendance';

const TABS: { id: Tab; label: string }[] = [
  { id: 'work', label: 'Tareas' },
  { id: 'grades', label: 'Notas' },
  { id: 'attendance', label: 'Asistencia' },
];

/** The order the Asistencia tab lists statuses in. */
const ATTENDANCE_ORDER: ParentAttendanceStatus[] = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'SICK_LEAVE'];

const percent = new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 0 });
const gradeDay = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * MOB-003-S04, FR-MOB-003.13: one course of one child, for a period, as in the design's course page:
 * a header in the course's color with its icon, name and weekly times; the teacher's card over its
 * edge; three figures (average, attendance in this course, entregas); and the Tareas / Notas /
 * Asistencia tabs over edge-to-edge lists. Published grades only (BR-MOB-003.7).
 */
@Component({
  selector: 'mob-course-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, EmptyState, Icon, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="course-detail">
      @if (detail.value(); as d) {
        <header class="head" [style.background-color]="heroColor()" [style.color]="heroInk()">
          <ui-icon [name]="iconName()" class="head-art" aria-hidden="true" />
          <div class="head-bar">
            <a routerLink="/courses" class="head-btn" aria-label="Volver a cursos"><ui-icon name="chevron-left" /></a>
            <span class="head-caption">{{ d.student.name }}{{ d.student.classGroup ? ' · ' + d.student.classGroup.name : '' }}</span>
            <span class="head-spacer"></span>
          </div>
          <div class="head-body">
            <span class="head-tile" [style.color]="heroColor()"><ui-icon [name]="iconName()" /></span>
            <div>
              <h1 class="title">{{ d.course.name }}</h1>
              @if (schedule()) {
                <p class="head-sub">{{ schedule() }}</p>
              }
            </div>
          </div>
        </header>

        <div class="mx lift">
          <div class="box teacher">
            <span class="teacher-icon"><ui-icon name="school" /></span>
            <span class="teacher-text">
              <span class="strong">{{ d.course.teacherName ?? 'Sin docente asignado' }}</span>
              <span class="sub">Docente de la materia</span>
            </span>
          </div>
        </div>

        <section class="mx figures" aria-label="Resumen del curso">
          <div class="box figure">
            <span class="caption">Promedio</span>
            <span class="value" [attr.data-band]="d.band">{{ score(d.average) }}</span>
          </div>
          <div class="box figure">
            <span class="caption">Asistencia</span>
            <span class="value">{{ d.attendance.rate === null ? '—' : pct(d.attendance.rate) }}</span>
          </div>
          <div class="box figure">
            <span class="caption">Entregas</span>
            <span class="value">{{ d.submissions.total ? d.submissions.handedIn + '/' + d.submissions.total : '—' }}</span>
          </div>
        </section>

        <div role="tablist" aria-label="Secciones del curso" class="mx seg">
          @for (t of tabs; track t.id) {
            <button
              type="button"
              role="tab"
              class="seg-btn"
              [class.seg-on]="activeTab() === t.id"
              [attr.aria-selected]="activeTab() === t.id"
              (click)="activeTab.set(t.id)"
            >
              {{ t.label }}
            </button>
          }
        </div>

        <div class="sect">
          <h2 class="h">{{ tabLabel() }}</h2>
          @if (d.period) {
            <span class="caption">{{ d.period.name }}</span>
          }
        </div>

        @switch (activeTab()) {
          @case ('work') {
            <section role="tabpanel" aria-label="Tareas">
              @if (d.work.length) {
                <ul class="rows" role="list">
                  @for (item of d.work; track item.assignmentId) {
                    <li class="row">
                      <span class="row-icon" [attr.data-tone]="statusOf(item).tone"><ui-icon [name]="workIcon(item)" /></span>
                      <span class="row-main">
                        <span class="strong">{{ item.title }}</span>
                        <span class="sub">{{ due(item) }}</span>
                      </span>
                      <span uiBadge [tone]="tone(statusOf(item).tone)">{{ statusOf(item).label }}</span>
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
                <ul class="rows" role="list">
                  @for (g of d.grades; track g.id) {
                    <li class="row">
                      <span class="row-main">
                        <span class="strong">{{ g.title }}</span>
                        <span class="sub">{{ gradeSub(g) }}</span>
                      </span>
                      @if (g.excused) {
                        <span uiBadge tone="neutral">Exenta</span>
                      } @else {
                        <span class="grade" [attr.data-band]="g.band">{{ score(g.score) }}</span>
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
                <ul class="rows" role="list">
                  @for (row of attendanceRows(); track row.status) {
                    <li class="row">
                      <span class="row-main strong">{{ row.label }}</span>
                      <span class="grade">{{ row.count }}</span>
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
        }
      } @else {
        <header class="plain-bar">
          <a routerLink="/courses" class="back" aria-label="Volver a cursos"><ui-icon name="chevron-left" /></a>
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
    .teacher-icon {
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-surface-2);
      font-size: 1.125rem;
    }
    .teacher-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .figures {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.625rem;
      margin-bottom: 1.25rem;
    }
    .figure {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      padding: 0.75rem;
    }
    .value {
      font-family: var(--font-display);
      font-size: 1.375rem;
      line-height: 1.75rem;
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
    .sect {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0 1rem 0.5rem;
    }
    .h {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.125rem;
      line-height: 1.5rem;
      font-weight: 500;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .rows > li + li {
      border-top: 1px solid var(--ui-line);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.5rem;
      padding: 0.75rem 1rem;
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
      border-radius: 9999px;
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

  /** Route parameters (`courses/:studentId/:courseId?periodId=&tab=`). */
  readonly studentId = input.required<string>();
  readonly courseId = input.required<string>();
  readonly periodId = input<string>();
  /** `?tab=`: the tab to open on, e.g. from a notification (MOB-003-S05): `grades` or `attendance`. */
  readonly tab = input<string | undefined>();

  protected readonly tabs = TABS;
  protected readonly activeTab = linkedSignal<Tab>(() => {
    const asked = this.tab();
    return TABS.some((t) => t.id === asked) ? (asked as Tab) : 'work';
  });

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
  protected readonly heroInk = computed(() => `var(--color-course-${this.#colorKey().toLowerCase()}-content)`);
  protected readonly iconName = computed<UiIconName>(() => {
    const icon = this.detail.value()?.course.icon;
    return icon && icon in UI_ICONS ? (icon as UiIconName) : (DEFAULT_SUBJECT_ICON as UiIconName);
  });
  protected readonly tabLabel = computed(() => TABS.find((t) => t.id === this.activeTab())?.label ?? '');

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
