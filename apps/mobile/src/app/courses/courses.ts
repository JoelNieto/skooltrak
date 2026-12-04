import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Meter } from '#/ui/meter';
import { Skeleton } from '#/ui/skeleton';
import { gradeText, ParentChildrenResponse, ParentCourseRow, ParentCoursesResponse, pluralEs } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { ChildSwitcher } from '../home/child-switcher';
import { CourseAvatar } from './course-avatar';
import { bandMeterTone } from './course-format';
import { refreshable } from '../core/screen-refresh';

/** Where Cursos remembers the child, per user (FR-MOB-003.9, as Inicio's FR .3). */
const CHILD_KEY = 'skooltrak.courses.child';
/** Inicio's remembered choice: Cursos starts on that child when there is one. */
const HOME_KEY = 'skooltrak.home.selection';

/**
 * MOB-003-S04, FR-MOB-003.9: one child's courses for a period. A child switcher (no *Todos*), the
 * periods of the child's school year (opening on the current one), a summary, and one row per
 * course with its teacher, average against the scale, and overdue / pending work. A row opens the
 * course's detail (FR-MOB-003.13) for the same child and period.
 */
@Component({
  selector: 'mob-courses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, Chip, ChildSwitcher, CourseAvatar, EmptyState, Icon, Meter, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="courses">
      <div class="titlebar">
        <h1 class="title">Cursos</h1>
        @if (child(); as studentId) {
          <a class="tareas-link" routerLink="/tareas" [queryParams]="{ child: studentId }" data-testid="tareas-link">
            <ui-icon name="calendar-days" />Tareas
          </a>
        }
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
              description="Vincula a tus hijos desde la web con su código de matrícula para ver sus cursos."
              icon="users"
            />
          </div>
        } @else {
          <mob-child-switcher
            [children]="data.children"
            [selected]="child() ?? ''"
            [showAll]="false"
            [showAlerts]="false"
            (choose)="select($event)"
          />

          @if (courses.error()) {
            <div uiAlert tone="danger" class="mx">
              <ui-icon name="circle-alert" />
              <span>No se pudieron cargar los cursos.</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="courses.reload()">Reintentar</button>
            </div>
          } @else if (courses.value(); as view) {
            @if (view.periods.length) {
              <div role="group" aria-label="Elegir periodo" class="periods">
                @for (p of view.periods; track p.id) {
                  <button uiChip [pressed]="view.period?.id === p.id" (click)="period.set(p.id)">{{ p.name }}</button>
                }
              </div>
            }

            <div class="mx body">
              @if (!view.period) {
                <lib-empty-state
                  title="Tu colegio aún no tiene periodos"
                  description="Cuando el colegio configure los periodos del año verás aquí los promedios y las tareas."
                  icon="calendar"
                />
              } @else {
                <section class="summary" aria-label="Resumen del periodo">
                  <div class="summary-main">
                    <span class="caption">Promedio general</span>
                    <span class="big" data-testid="period-average">{{ score(view.average) }}</span>
                    <span class="sub">
                      {{ coursesText(view) }}
                      @if (view.scale) {
                        · aprueba con {{ score(view.scale.minimumApproval) }}
                      }
                    </span>
                  </div>
                  <div class="summary-badges">
                    @if (totals().overdue) {
                      <span uiBadge tone="danger">{{ plural(totals().overdue, 'vencida', 'vencidas') }}</span>
                    }
                    @if (totals().pending) {
                      <span uiBadge tone="warning">{{ plural(totals().pending, 'pendiente', 'pendientes') }}</span>
                    }
                    @if (!totals().overdue && !totals().pending && view.courses.length) {
                      <span uiBadge tone="success">Todo al día</span>
                    }
                  </div>
                </section>
              }

              <section class="section" aria-label="Materias">
                <h2 class="h">Materias</h2>
                @if (view.courses.length) {
                  <ul class="rows" role="list">
                    @for (course of view.courses; track course.id) {
                      <li>
                        <a
                          class="row"
                          [routerLink]="['/courses', view.student.id, course.id]"
                          [queryParams]="view.period ? { periodId: view.period.id } : {}"
                        >
                          <mob-course-avatar [color]="course.color" [icon]="course.icon" />
                          <span class="row-main">
                            <span class="row-title">{{ course.name }}</span>
                            <span class="row-sub">{{ course.teacherName ?? 'Sin docente asignado' }}</span>
                            @if (view.scale && course.average !== null) {
                              <ui-meter
                                [value]="course.average"
                                [max]="view.scale.maximum"
                                [tone]="meterTone(course)"
                                [label]="'Promedio ' + score(course.average) + ' de ' + score(view.scale.maximum)"
                                [showLabel]="false"
                              />
                            }
                            @if (course.overdue || course.pending) {
                              <span class="row-badges">
                                @if (course.overdue) {
                                  <span uiBadge tone="danger" size="sm">{{ plural(course.overdue, 'vencida', 'vencidas') }}</span>
                                }
                                @if (course.pending) {
                                  <span uiBadge tone="warning" size="sm">{{ plural(course.pending, 'pendiente', 'pendientes') }}</span>
                                }
                              </span>
                            }
                          </span>
                          <span class="grade">
                            <span class="grade-value" [attr.data-band]="course.band">{{ score(course.average) }}</span>
                            <span class="caption">prom.</span>
                          </span>
                        </a>
                      </li>
                    }
                  </ul>
                } @else {
                  <lib-empty-state
                    title="Sin cursos"
                    description="Tu hijo aún no está inscrito en ningún curso."
                    icon="book-open"
                  />
                }
              </section>
            </div>
          } @else {
            <div class="mx skeletons" aria-busy="true" aria-label="Cargando cursos">
              <div uiSkeleton class="block h-24 w-full"></div>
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
      padding-top: 1.25rem;
    }
    .titlebar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin: 0 1rem;
    }
    .tareas-link {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      height: 2.75rem;
      padding: 0 0.875rem;
      border-radius: 9999px;
      border: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      text-decoration: none;
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .periods {
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      padding: 0 1rem;
      scrollbar-width: none;
    }
    .periods button {
      flex: none;
    }
    .summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 1rem;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .summary-main {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .summary-badges {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 0.375rem;
    }
    .big {
      font-family: var(--font-display);
      font-size: 2rem;
      line-height: 2.375rem;
      font-weight: 700;
    }
    .caption {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--ui-ink-muted);
    }
    .sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .h {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      margin-inline: -1rem;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .rows > li + li {
      border-top: 1px solid var(--ui-line);
    }
    .row {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      min-height: 4rem;
      padding: 0.875rem 1rem;
      color: inherit;
      text-decoration: none;
    }
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }
    .row-title {
      font-weight: 600;
    }
    .row-sub {
      margin-top: -0.25rem;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .row-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }
    .grade {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      min-width: 2.75rem;
    }
    .grade-value {
      font-family: var(--font-display);
      font-size: 1.25rem;
      line-height: 1.5rem;
      font-weight: 700;
    }
    .grade-value[data-band='BELOW'] {
      color: var(--color-error);
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class Courses {
  readonly #http = inject(HttpClient);
  readonly #session = inject(Session);
  readonly #schools = inject(MySchools);

  protected readonly children = rxResource({
    stream: () => this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
  });

  /** The remembered child while still linked; else Inicio's child; else the home's default; else the first. */
  protected readonly child = linkedSignal<string | null>(() => {
    const data = this.children.value();
    const list = data?.children ?? [];
    if (!list.length) return null;
    const linked = (id: string | null) => (id && list.some((c) => c.studentId === id) ? id : null);
    return (
      linked(this.#read(CHILD_KEY)) ??
      linked(this.#read(HOME_KEY)) ??
      linked(data?.defaultStudentId ?? null) ??
      list[0].studentId
    );
  });

  /** The chosen period; null asks the server for the current one. Another child starts over. */
  protected readonly period = linkedSignal<string | null, string | null>({ source: this.child, computation: () => null });

  protected readonly courses = rxResource({
    params: () => {
      const studentId = this.child();
      return studentId ? { studentId, periodId: this.period() } : undefined;
    },
    stream: ({ params }) =>
      this.#http.get<ParentCoursesResponse>(`/api/v1/home/parent/child/${params.studentId}/courses`, {
        params: params.periodId ? { periodId: params.periodId } : {},
      }),
  });

  protected readonly totals = computed(() => {
    const rows = this.courses.value()?.courses ?? [];
    return {
      overdue: rows.reduce((n, c) => n + c.overdue, 0),
      pending: rows.reduce((n, c) => n + c.pending, 0),
    };
  });

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.children, this.courses);
    // FR-MOB-001.7: a child's screen belongs to that child's school.
    effect(() => {
      const selected = this.child();
      if (!selected) return;
      const school = this.#schools.schools().find((s) => s.children.some((c) => c.id === selected));
      if (school && this.#schools.active()?.id !== school.id) {
        void this.#schools.choose(school).catch(() => undefined);
      }
    });
  }

  protected select(studentId: string): void {
    this.child.set(studentId);
    this.#write(CHILD_KEY, studentId);
  }

  protected score(n: number | null): string {
    return n === null ? '—' : gradeText(n);
  }

  protected plural(n: number, one: string, many: string): string {
    return pluralEs(n, one, many);
  }

  protected coursesText(view: ParentCoursesResponse): string {
    return pluralEs(view.courses.length, 'materia', 'materias');
  }

  protected meterTone(course: ParentCourseRow) {
    return bandMeterTone(course.band);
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
      // Storage unavailable: Cursos starts from Inicio's child next time.
    }
  }
}
