import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import {
  clockText,
  isCurrentSlot,
  ParentChildrenResponse,
  ParentScheduleResponse,
  ParentScheduleSlot,
  ParentWeekday,
  resolveCourseColor,
  scheduleDays,
  startDay,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { CourseAvatar } from '../courses/course-avatar';
import { ChildSwitcher } from '../home/child-switcher';
import { refreshable } from '../core/screen-refresh';

/** Where Horario remembers the child, per user (FR-MOB-003.8, as Inicio's FR .3). */
const CHILD_KEY = 'skooltrak.schedule.child';
/** Cursos' and Inicio's remembered children: Horario starts on one of them when there is one. */
const FALLBACK_KEYS = ['skooltrak.courses.child', 'skooltrak.home.selection'];

/**
 * MOB-003-S07, FR-MOB-003.8: one child's weekly class schedule, read-only. A child switcher (no
 * *Todos*), the school days (Monday to Friday, the weekend only when it has classes), opening on
 * today by the school's clock, and that day's classes in order: times, the course with its color and
 * icon, the teacher and the room, *Ahora* on the class under way, and breaks as *Recreo*. A class
 * opens the course's detail (FR-MOB-003.13). Opens from Inicio (`?child=`) and from Mi cuenta.
 */
@Component({
  selector: 'mob-schedule',
  imports: [Alert, Badge, Button, Chip, ChildSwitcher, CourseAvatar, EmptyState, Icon, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="schedule">
      <h1 class="title">Horario</h1>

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
              description="Vincula a tus hijos desde la web con su código de matrícula para ver su horario."
              icon="users"
            />
          </div>
        } @else {
          <mob-child-switcher
            [children]="data.children"
            [selected]="selected() ?? ''"
            [showAll]="false"
            [showAlerts]="false"
            (choose)="select($event)"
          />

          @if (schedule.error()) {
            <div uiAlert tone="danger" class="mx">
              <ui-icon name="circle-alert" />
              <span>No se pudo cargar el horario.</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="schedule.reload()">Reintentar</button>
            </div>
          } @else if (schedule.value(); as view) {
            @if (!view.group) {
              <div class="mx">
                <lib-empty-state
                  title="Sin grupo asignado"
                  description="Cuando el colegio asigne un grupo a tu hijo verás aquí su horario."
                  icon="calendar"
                />
              </div>
            } @else if (!view.slots.length) {
              <div class="mx">
                <lib-empty-state
                  title="Horario sin publicar"
                  description="El colegio aún no cargó el horario de este grupo."
                  icon="calendar"
                />
              </div>
            } @else {
              <div role="group" aria-label="Elegir día" class="days">
                @for (d of days(); track d) {
                  <button
                    uiChip
                    [pressed]="day() === d"
                    [attr.aria-label]="dayLabel(d, view)"
                    [class.today]="d === view.now.weekday"
                    (click)="day.set(d)"
                  >
                    {{ short[d] }}
                  </button>
                }
              </div>

              <section class="mx section" [attr.aria-label]="long[day()]">
                <h2 class="h" data-testid="schedule-day">
                  {{ long[day()] }}
                  @if (day() === view.now.weekday) {
                    <span class="caption">· hoy</span>
                  }
                  <span class="caption">· {{ view.group.name }}</span>
                </h2>
                @if (daySlots().length) {
                  <ul class="rows" role="list" aria-label="Clases">
                    @for (slot of daySlots(); track slot.id) {
                      <li>
                        @if (slot.recess) {
                          <div class="recess">
                            <ui-icon name="clock" />
                            <span>Recreo · {{ clock(slot.startTime) }} – {{ clock(slot.endTime) }}</span>
                          </div>
                        } @else {
                          <a
                            class="row"
                            [class.now]="isNow(slot, view)"
                            [attr.aria-current]="isNow(slot, view) ? 'time' : null"
                            [routerLink]="['/courses', selected(), slot.course.id]"
                          >
                            <span class="time">
                              <span class="start">{{ clock(slot.startTime) }}</span>
                              <span class="caption">{{ clock(slot.endTime) }}</span>
                            </span>
                            <mob-course-avatar [color]="color(slot)" [icon]="slot.course.icon" />
                            <span class="row-main">
                              <span class="row-title">{{ slot.course.name }}</span>
                              <span class="row-sub">{{ details(slot) }}</span>
                            </span>
                            @if (isNow(slot, view)) {
                              <span uiBadge tone="info" size="sm">Ahora</span>
                            }
                          </a>
                        }
                      </li>
                    }
                  </ul>
                } @else {
                  <lib-empty-state title="Sin clases" description="No hay clases este día." icon="calendar" />
                }
              </section>
            }
          } @else {
            <div class="mx skeletons" aria-busy="true" aria-label="Cargando horario">
              <div uiSkeleton class="block h-10 w-full"></div>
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
    .title {
      margin: 0 1rem;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .days {
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      padding: 0 1rem;
      scrollbar-width: none;
    }
    .days button {
      flex: none;
    }
    .days .today {
      font-weight: 700;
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
    .caption {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--ui-ink-muted);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      margin-inline: -1rem;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      overflow: hidden;
    }
    .rows > li + li {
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
    .row.now {
      box-shadow: inset 3px 0 0 var(--ui-action);
      background: var(--ui-surface-2);
    }
    .time {
      flex: none;
      width: 4.5rem;
      display: flex;
      flex-direction: column;
    }
    .start {
      font-size: 0.875rem;
      font-weight: 600;
    }
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .row-title {
      font-weight: 600;
    }
    .row-sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .recess {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.625rem 1rem;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
      background: var(--ui-surface-0);
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class Schedule {
  readonly #http = inject(HttpClient);
  readonly #session = inject(Session);
  readonly #schools = inject(MySchools);

  /** `?child=` from Inicio: that child first, when linked. */
  readonly child = input<string | undefined>();

  protected readonly short = WEEKDAY_SHORT;
  protected readonly long = WEEKDAY_LONG;

  protected readonly children = rxResource({
    stream: () => this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
  });

  /** The asked-for child, else the remembered one, else Cursos' or Inicio's, else the default, else the first. */
  protected readonly selected = linkedSignal<string | null>(() => {
    const data = this.children.value();
    const list = data?.children ?? [];
    if (!list.length) return null;
    const linked = (id: string | null | undefined) => (id && list.some((c) => c.studentId === id) ? id : null);
    return (
      linked(this.child()) ??
      linked(this.#read(CHILD_KEY)) ??
      FALLBACK_KEYS.map((k) => linked(this.#read(k))).find(Boolean) ??
      linked(data?.defaultStudentId) ??
      list[0].studentId
    );
  });

  protected readonly schedule = rxResource({
    params: () => this.selected() ?? undefined,
    stream: ({ params: studentId }) =>
      this.#http.get<ParentScheduleResponse>('/api/v1/groups-schedules/mine', { params: { studentId } }),
  });

  protected readonly days = computed(() => scheduleDays(this.schedule.value()?.slots ?? []));

  /** Today by the school's clock when it is a school day; another child or a reload starts over. */
  protected readonly day = linkedSignal<ParentWeekday>(() => {
    const view = this.schedule.value();
    return startDay(this.days(), view?.now.weekday ?? 'MONDAY');
  });

  protected readonly daySlots = computed(() =>
    (this.schedule.value()?.slots ?? [])
      .filter((s) => s.weekday === this.day())
      .sort((a, b) => a.startTime.localeCompare(b.startTime)),
  );

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.children, this.schedule);
    // FR-MOB-001.7: a child's screen belongs to that child's school.
    effect(() => {
      const selected = this.selected();
      if (!selected) return;
      const school = this.#schools.schools().find((s) => s.children.some((c) => c.id === selected));
      if (school && this.#schools.active()?.id !== school.id) {
        void this.#schools.choose(school).catch(() => undefined);
      }
    });
  }

  protected select(studentId: string): void {
    this.selected.set(studentId);
    this.#write(CHILD_KEY, studentId);
  }

  protected clock(time: string): string {
    return clockText(time);
  }

  protected isNow(slot: ParentScheduleSlot, view: ParentScheduleResponse): boolean {
    return isCurrentSlot(slot, view.now);
  }

  protected color(slot: ParentScheduleSlot): string {
    return resolveCourseColor(slot.course.id, slot.course.color);
  }

  /** "Tomás Docente · Aula 7", "Virtual" for a remote class; nothing missing shows. */
  protected details(slot: ParentScheduleSlot): string {
    const place = slot.remote ? 'Virtual' : slot.location;
    return [slot.teacherName, place].filter(Boolean).join(' · ') || 'Sin docente asignado';
  }

  protected dayLabel(day: ParentWeekday, view: ParentScheduleResponse): string {
    return day === view.now.weekday ? `${WEEKDAY_LONG[day]} (hoy)` : WEEKDAY_LONG[day];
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
      // Storage unavailable: Horario starts from Cursos' or Inicio's child next time.
    }
  }
}
