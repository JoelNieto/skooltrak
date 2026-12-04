import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { ParentChildrenResponse, ParentWeekWorkItem, ParentWeekWorkResponse, pluralEs, workStatusOf } from '@/shared';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { CourseAvatar } from '../courses/course-avatar';
import { ChildSwitcher } from '../home/child-switcher';
import { addDays, byDay, dayHeading, localDay, mondayOf, weekDays, weekRangeText } from './week-format';
import { refreshable } from '../core/screen-refresh';

/** Cursos' remembered child: Tareas shares it (FR-MOB-003.16, as Inicio's FR .3). */
const CHILD_KEY = 'skooltrak.courses.child';
const HOME_KEY = 'skooltrak.home.selection';

type Filter = 'all' | 'pending' | 'overdue';

/**
 * MOB-003-S09, FR-MOB-003.16: one child's assignments week by week, across their courses. A child
 * switcher (no *Todos*), a Monday-to-Sunday strip that moves through the school year (BR-MOB-003.12),
 * filters with counts, and the week grouped by day; on the current week the last 7 days' overdue work
 * comes first, under *Vencidas*. A row opens the assignment (FR-MOB-003.15).
 */
@Component({
  selector: 'mob-tareas',
  imports: [Alert, Badge, Button, Chip, ChildSwitcher, CourseAvatar, EmptyState, Icon, NgTemplateOutlet, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="tareas">
      <div class="appbar">
        <a routerLink="/courses" class="back" aria-label="Volver a cursos"><ui-icon name="chevron-left" /></a>
        <h1 class="title">Tareas</h1>
      </div>

      @if (children.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudieron cargar tus hijos.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="children.reload()">Reintentar</button>
        </div>
      } @else if (children.value(); as data) {
        @if (data.children.length === 0) {
          <div class="mx">
            <lib-empty-state
              title="Sin hijos vinculados"
              description="Vincula a tus hijos desde la web con su código de matrícula para ver sus tareas."
              icon="users"
            />
          </div>
        } @else {
          <mob-child-switcher
            [children]="data.children"
            [selected]="student() ?? ''"
            [showAll]="false"
            [showAlerts]="false"
            (choose)="select($event)"
          />

          @if (work.error(); as err) {
            <div uiAlert tone="danger" class="mx" role="alert">
              <ui-icon name="circle-alert" />
              @if (status(err) === 404) {
                <span>Semana fuera del año escolar.</span>
                <button uiButton variant="ghost" size="sm" type="button" (click)="shownWeek.set(null)">Ir a esta semana</button>
              } @else if (status(err) === 403) {
                <span>No puedes ver la información de este estudiante.</span>
              } @else {
                <span>No se pudieron cargar las tareas.</span>
                <button uiButton variant="ghost" size="sm" type="button" (click)="work.reload()">Reintentar</button>
              }
            </div>
          } @else if (work.value(); as view) {
            <div class="weekbar">
              <span class="range" data-testid="week-range">{{ range(view) }}</span>
              <span class="nav">
                @if (view.week !== currentWeek(view)) {
                  <button uiChip type="button" (click)="shownWeek.set(null)">Esta semana</button>
                }
                <button
                  type="button"
                  class="iconbtn"
                  aria-label="Semana anterior"
                  [disabled]="!!view.firstWeek && view.week <= view.firstWeek"
                  (click)="move(view, -7)"
                >
                  <ui-icon name="chevron-left" />
                </button>
                <button
                  type="button"
                  class="iconbtn"
                  aria-label="Semana siguiente"
                  [disabled]="!!view.lastWeek && view.week >= view.lastWeek"
                  (click)="move(view, 7)"
                >
                  <ui-icon name="chevron-right" />
                </button>
              </span>
            </div>

            <ul class="strip" role="list" aria-label="Días de la semana">
              @for (d of days(); track d.day) {
                <li class="day" [class.today]="d.day === view.today" [attr.aria-label]="dayLabel(d.long, d.count)">
                  <small aria-hidden="true">{{ d.short }}</small>
                  <b aria-hidden="true">{{ d.date }}</b>
                  <span class="pips" aria-hidden="true">
                    @for (p of d.pips; track $index) {
                      <i [class.late]="p"></i>
                    }
                  </span>
                </li>
              }
            </ul>

            <div role="group" aria-label="Filtrar tareas" class="chips">
              <button uiChip type="button" [pressed]="filter() === 'all'" (click)="filter.set('all')">Todas · {{ counts().all }}</button>
              <button uiChip type="button" [pressed]="filter() === 'pending'" (click)="filter.set('pending')">
                Pendientes · {{ counts().pending }}
              </button>
              <button uiChip type="button" [pressed]="filter() === 'overdue'" (click)="filter.set('overdue')">
                Vencidas · {{ counts().overdue }}
              </button>
            </div>

            @if (overdue().length) {
              <section class="group" aria-labelledby="vencidas">
                <div class="dayhead">
                  <h2 id="vencidas" class="late-head">Vencidas</h2>
                  <span class="caption">{{ plural(overdue().length, 'tarea', 'tareas') }}</span>
                </div>
                <ul class="rows" role="list">
                  @for (item of overdue(); track item.assignmentId) {
                    <ng-container *ngTemplateOutlet="row; context: { $implicit: item, late: true }" />
                  }
                </ul>
              </section>
            }

            @for (g of groups(); track g.day) {
              <section class="group" [attr.aria-label]="heading(g.day, view)">
                <div class="dayhead">
                  <h2>{{ heading(g.day, view) }}</h2>
                  <span class="caption">{{ plural(g.items.length, 'tarea', 'tareas') }}</span>
                </div>
                <ul class="rows" role="list">
                  @for (item of g.items; track item.assignmentId) {
                    <ng-container *ngTemplateOutlet="row; context: { $implicit: item, late: false }" />
                  }
                </ul>
              </section>
            }

            @if (!overdue().length && !groups().length) {
              <div class="mx">
                <lib-empty-state
                  [title]="filter() === 'all' ? 'No hay tareas esta semana.' : 'Ninguna tarea con este filtro esta semana.'"
                  description="Las tareas aparecen aquí cuando el docente las publica."
                  icon="calendar-check"
                />
              </div>
            }

            <ng-template #row let-item let-late="late">
              <li>
                <a class="row" [routerLink]="['/courses', view.student.id, item.course.id, 'assignments', item.assignmentId]">
                  <mob-course-avatar [color]="item.course.color" [icon]="item.course.icon" />
                  <span class="row-main">
                    <span class="row-title">{{ item.title }}</span>
                    <span class="row-sub">{{ subtitle(item, late) }}</span>
                  </span>
                  <span uiBadge size="sm" [tone]="statusOf(item).tone">{{ statusOf(item).label }}</span>
                </a>
              </li>
            </ng-template>
          } @else {
            <div class="mx skeletons" aria-busy="true" aria-label="Cargando tareas">
              <div uiSkeleton class="block h-16 w-full"></div>
              <div uiSkeleton class="block h-16 w-full"></div>
              <div uiSkeleton class="block h-16 w-full"></div>
            </div>
          }
        }
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando">
          <div uiSkeleton class="block h-14 w-full"></div>
          <div uiSkeleton class="block h-24 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 0.5rem 0 1.5rem;
    }
    .appbar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0 1rem;
    }
    .back,
    .iconbtn {
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      color: inherit;
      font-size: 1.5rem;
      background: transparent;
      border: 0;
    }
    .iconbtn:disabled {
      opacity: 0.35;
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .weekbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0 0.5rem 0 1rem;
    }
    .range {
      font-size: 0.875rem;
      font-weight: 600;
    }
    .nav {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .strip {
      list-style: none;
      margin: 0;
      padding: 0 0.75rem;
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 0.25rem;
    }
    .day {
      height: 4rem;
      border-radius: 0.875rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.125rem;
      color: var(--ui-ink-muted);
    }
    .day small {
      font-size: 0.6875rem;
      font-weight: 600;
    }
    .day b {
      font-family: var(--font-display);
      font-size: 1.125rem;
      color: var(--ui-ink-strong);
    }
    .day.today {
      background: var(--ui-ink-strong);
      color: var(--ui-surface-1);
    }
    .day.today b {
      color: var(--ui-surface-1);
    }
    .pips {
      display: flex;
      gap: 0.1875rem;
      height: 0.375rem;
    }
    .pips i {
      width: 0.375rem;
      height: 0.375rem;
      border-radius: 9999px;
      background: var(--color-primary);
    }
    .pips i.late {
      background: var(--color-error);
    }
    .day.today .pips i:not(.late) {
      background: var(--ui-surface-1);
    }
    .chips {
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      padding: 0.25rem 1rem 0;
    }
    .group {
      display: flex;
      flex-direction: column;
    }
    .dayhead {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0.75rem 1rem 0.5rem;
    }
    .dayhead h2 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1rem;
      font-weight: 700;
    }
    .late-head {
      color: var(--color-error);
    }
    .caption {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .rows li + li {
      border-top: 1px solid var(--ui-line);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 4rem;
      padding: 0.75rem 1rem;
      color: inherit;
      text-decoration: none;
    }
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .row-title,
    .row-sub {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .row-title {
      font-size: 0.9375rem;
      font-weight: 600;
    }
    .row-sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class TareasPage {
  readonly #http = inject(HttpClient);
  readonly #session = inject(Session);
  readonly #schools = inject(MySchools);

  /** `?child=&week=`: from Cursos, a course's *Calendario* or Inicio's alerts (FR-MOB-003.16). */
  readonly child = input<string | undefined>();
  readonly week = input<string | undefined>();

  protected readonly children = rxResource({
    stream: () => this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
  });
  /** The asked-for child while linked; else Cursos' remembered one; else Inicio's; else the default; else the first. */
  protected readonly student = linkedSignal<string | null>(() => {
    const data = this.children.value();
    const list = data?.children ?? [];
    if (!list.length) return null;
    const linked = (id: string | null | undefined) => (id && list.some((c) => c.studentId === id) ? id : null);
    return (
      linked(this.child()) ??
      linked(this.#read(CHILD_KEY)) ??
      linked(this.#read(HOME_KEY)) ??
      linked(data?.defaultStudentId) ??
      list[0].studentId
    );
  });
  /** The week shown (any day of it); null asks for the current one. Another child starts on the current week. */
  protected readonly shownWeek = linkedSignal<string | null, string | null>({
    source: this.student,
    computation: (_, previous) => (previous?.source ? null : (this.week() ?? null)),
  });
  protected readonly filter = signal<Filter>('all');

  protected readonly work = rxResource({
    params: () => {
      const studentId = this.student();
      return studentId ? { studentId, week: this.shownWeek() } : undefined;
    },
    stream: ({ params }) =>
      this.#http.get<ParentWeekWorkResponse>(`/api/v1/home/parent/child/${params.studentId}/work`, {
        params: params.week ? { week: params.week } : {},
      }),
  });

  /** The loaded week, or undefined while loading or failed (a failed resource's value throws). */
  readonly #view = computed(() => (this.work.error() ? undefined : this.work.value()));
  readonly #all = computed(() => {
    const view = this.#view();
    return view ? [...view.overdue, ...view.items] : [];
  });
  protected readonly counts = computed(() => {
    const all = this.#all();
    return {
      all: all.length,
      pending: all.filter((w) => w.status === 'PENDIENTE').length,
      overdue: all.filter((w) => w.status === 'VENCIDA').length,
    };
  });
  readonly #shown = (items: ParentWeekWorkItem[]) => {
    const f = this.filter();
    return f === 'all' ? items : items.filter((w) => w.status === (f === 'pending' ? 'PENDIENTE' : 'VENCIDA'));
  };
  protected readonly overdue = computed(() => this.#shown(this.#view()?.overdue ?? []));
  protected readonly groups = computed(() => byDay(this.#shown(this.#view()?.items ?? [])));
  /** The strip: each day with a pip per assignment due (red when overdue), all filters included. */
  protected readonly days = computed(() => {
    const view = this.#view();
    if (!view) return [];
    const due = byDay(view.items);
    return weekDays(view.week).map((d) => {
      const items = due.find((g) => g.day === d.day)?.items ?? [];
      return { ...d, count: items.length, pips: items.slice(0, 3).map((w) => w.status === 'VENCIDA') };
    });
  });

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.children, this.work);
    // FR-MOB-001.7: a child's screen belongs to that child's school.
    effect(() => {
      const selected = this.student();
      if (!selected) return;
      const school = this.#schools.schools().find((s) => s.children.some((c) => c.id === selected));
      if (school && this.#schools.active()?.id !== school.id) {
        void this.#schools.choose(school).catch(() => undefined);
      }
    });
  }

  protected select(studentId: string): void {
    this.student.set(studentId);
    this.#write(CHILD_KEY, studentId);
  }
  protected move(view: ParentWeekWorkResponse, days: number): void {
    this.shownWeek.set(addDays(view.week, days));
  }
  protected currentWeek(view: ParentWeekWorkResponse): string {
    return mondayOf(view.today);
  }
  protected range(view: ParentWeekWorkResponse): string {
    return weekRangeText(view.week);
  }
  protected heading(day: string, view: ParentWeekWorkResponse): string {
    return dayHeading(day, view.today);
  }
  protected dayLabel(long: string, count: number): string {
    return `${long}, ${count ? pluralEs(count, 'tarea', 'tareas') : 'sin tareas'}`;
  }
  protected subtitle(item: ParentWeekWorkItem, late: boolean): string {
    if (late) {
      const [, month, date] = localDay(item.dueAt).split('-');
      return `${item.course.name} · venció el ${Number(date)}/${Number(month)}`;
    }
    return [item.course.name, item.course.teacherName].filter(Boolean).join(' · ');
  }
  protected statusOf(item: ParentWeekWorkItem) {
    return workStatusOf(item);
  }
  protected plural(n: number, one: string, many: string): string {
    return pluralEs(n, one, many);
  }
  protected status(err: unknown): number | null {
    return err instanceof HttpErrorResponse ? err.status : null;
  }

  #key(base: string): string | null {
    const userId = this.#session.user()?.id;
    return userId ? `${base}.${userId}` : null;
  }
  #read(base: string): string | null {
    const key = this.#key(base);
    if (!key) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  #write(base: string, value: string): void {
    const key = this.#key(base);
    if (!key) return;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage unavailable: Tareas starts from Inicio's child next time.
    }
  }
}
