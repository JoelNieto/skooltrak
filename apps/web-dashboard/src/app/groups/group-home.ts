import { Button, Icon, Spinner } from '#/ui';
import type { ChannelDetail, ChannelSummary } from '@/shared';
import { HttpParams, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { isValidId } from '../core/validators';
import { Schedule, subjectName, teacherName } from './group-schedule.types';
import { sharedBreaks, toMinutes, WEEKDAYS, WeekdayKey } from './schedule-grid';

/** An assignment due date of the group, as `GET /assignments/dates/by-school` returns it. */
interface DueDate {
  id: string;
  date: string;
  assignment: {
    id: string;
    title: string;
    course: { id: string; name: string };
    teacher: { firstName: string; fatherName: string } | null;
  };
}

type Cell = {
  id: string;
  schedule: Schedule;
  name: string;
  teacher: string;
  room: string;
  current: boolean;
  past: boolean;
  today: boolean;
  selected: boolean;
} | null;

type Row =
  | { kind: 'break'; key: string; label: string; start: string; end: string }
  | { kind: 'class'; key: string; start: string; end: string; cells: Cell[] };

const DAY_MS = 86_400_000;
const shortDate = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const dayMonthYear = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

/** Monday 00:00 of the week `date` is in; Saturday and Sunday look ahead to the coming week. */
function weekStartOf(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const shift = day === 0 ? 1 : day === 6 ? 2 : 1 - day;
  d.setDate(d.getDate() + shift);
  return d;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * A group's home: this week's classes as a period × day grid (the class in progress highlighted,
 * past ones dimmed), the selected class's details, what is due this week and the latest posts of
 * the group's channel.
 */
@Component({
  selector: 'app-group-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink, Spinner],
  template: `
    <div class="flex flex-wrap items-start gap-6">
      <!-- This week's classes -->
      <section
        aria-labelledby="group-home-week"
        class="flex min-w-0 flex-[999_1_720px] flex-col gap-5 rounded-2xl border border-line bg-surface-1 p-6"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-col gap-0.5">
            <h2 id="group-home-week" class="font-display text-[22px] leading-7 font-medium text-ink-strong">
              Clases de esta semana
            </h2>
            <p class="text-sm text-ink-muted">{{ rangeLabel() }} · {{ classCount() }} clases</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-full bg-surface-2 p-1" role="group" aria-label="Vista">
              @for (opt of views; track opt.key) {
                @let on = view() === opt.key;
                <button
                  type="button"
                  class="h-9 rounded-full px-4 text-sm font-semibold transition-colors"
                  [class]="on ? 'bg-surface-1 text-ink-strong shadow-sm' : 'text-ink-muted hover:text-ink-strong'"
                  [attr.aria-pressed]="on"
                  (click)="view.set(opt.key)"
                >
                  {{ opt.label }}
                </button>
              }
            </div>
            <button
              uiButton
              iconOnly
              type="button"
              [attr.aria-label]="view() === 'week' ? 'Semana anterior' : 'Día anterior'"
              (click)="step(-1)"
            >
              <ui-icon name="chevron-left" class="text-lg" />
            </button>
            <button uiButton type="button" (click)="goToday()">Hoy</button>
            <button
              uiButton
              iconOnly
              type="button"
              [attr.aria-label]="view() === 'week' ? 'Semana siguiente' : 'Día siguiente'"
              (click)="step(1)"
            >
              <ui-icon name="chevron-right" class="text-lg" />
            </button>
          </div>
        </div>

        @if (schedulesResource.isLoading() && !schedulesResource.hasValue()) {
          <div class="flex items-center gap-2 text-sm text-ink-muted">
            <span uiSpinner size="sm"></span>
            Cargando horario...
          </div>
        } @else if (!classes().length) {
          <div class="flex flex-col items-center gap-2 rounded-2xl bg-surface-0 p-8 text-center">
            <ui-icon name="calendar-days" class="text-3xl text-ink-muted" />
            <p class="text-sm text-ink-muted">Este grupo aún no tiene horario publicado.</p>
          </div>
        } @else {
          <div class="overflow-x-auto">
            <div class="flex flex-col gap-2" [style.min-width.px]="view() === 'week' ? 72 + days().length * 130 : null">
              <!-- Day header -->
              <div class="grid items-end gap-2" [style.grid-template-columns]="columns()">
                <div></div>
                @for (d of days(); track d.key) {
                  <div class="flex items-center gap-2 px-2 py-1">
                    <span class="text-sm font-semibold" [class]="d.today ? 'text-action' : 'text-ink-muted'">{{
                      d.short
                    }}</span>
                    <span
                      class="grid h-7 min-w-7 place-items-center rounded-full px-1.5 font-display text-sm font-bold"
                      [class]="d.today ? 'bg-action text-action-content' : 'text-ink-strong'"
                      >{{ d.num }}</span
                    >
                    @if (d.today) {
                      <span class="text-xs font-semibold text-action">Hoy</span>
                    }
                  </div>
                }
              </div>

              @for (row of rows(); track row.key) {
                @if (row.kind === 'break') {
                  <div class="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
                    <div class="pr-1 text-right font-mono text-xs text-ink-subtle">{{ row.start }}</div>
                    <div
                      class="flex h-8 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold tracking-wide text-ink-muted"
                    >
                      {{ row.label }} · {{ row.start }} – {{ row.end }}
                    </div>
                  </div>
                } @else {
                  <div class="grid gap-2" [style.grid-template-columns]="columns()">
                    <div class="flex flex-col items-end gap-0.5 pt-2.5 pr-1">
                      <span class="font-mono text-[13px] font-medium text-ink-strong">{{ row.start }}</span>
                      <span class="font-mono text-xs text-ink-subtle">{{ row.end }}</span>
                    </div>
                    @for (c of row.cells; track $index) {
                      @if (!c) {
                        <div aria-hidden="true" class="min-h-[76px] rounded-xl border border-dashed border-line"></div>
                      } @else if (c.current) {
                        <button
                          type="button"
                          class="flex min-h-[76px] flex-col gap-1 rounded-xl bg-action px-3 py-2.5 text-left text-action-content outline-offset-2"
                          [class.outline-2]="c.selected"
                          [class.outline-action]="c.selected"
                          [attr.aria-pressed]="c.selected"
                          [attr.aria-label]="c.name + ', en curso, ' + c.teacher + ', ' + c.room"
                          (click)="selectedId.set(c.id)"
                        >
                          <span class="flex w-full items-center justify-between gap-1.5">
                            <span class="truncate text-sm leading-5 font-semibold">{{ c.name }}</span>
                            <span class="flex shrink-0 items-center gap-1 text-[11px] font-semibold tracking-wider">
                              <span class="size-2 rounded-full bg-new"></span>AHORA
                            </span>
                          </span>
                          <span class="truncate text-xs leading-4 opacity-90">{{ c.teacher }} · {{ c.room }}</span>
                          <span class="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-white/30">
                            <span class="block h-1.5 rounded-full bg-new" [style.width.%]="progress()"></span>
                          </span>
                        </button>
                      } @else {
                        <button
                          type="button"
                          class="flex min-h-[76px] flex-col gap-1 rounded-xl border px-3 py-2.5 text-left text-ink-strong transition-colors outline-offset-1 hover:border-line-strong"
                          [class]="c.selected ? 'border-action outline-2 outline-action' : 'border-line'"
                          [class.bg-action-subtle]="c.today"
                          [class.bg-surface-1]="!c.today"
                          [class.opacity-60]="c.past"
                          [attr.aria-pressed]="c.selected"
                          [attr.aria-label]="c.name + ', ' + c.teacher + ', ' + c.room"
                          (click)="selectedId.set(c.id)"
                        >
                          <span class="w-full truncate text-sm leading-5 font-semibold">{{ c.name }}</span>
                          <span class="w-full truncate text-xs leading-4 text-ink-muted">{{ c.teacher }}</span>
                          <span class="w-full truncate text-xs leading-4 text-ink-subtle">{{ c.room }}</span>
                        </button>
                      }
                    }
                  </div>
                }
              }
            </div>
          </div>

          <div
            class="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-xs font-medium text-ink-muted"
          >
            <span class="flex items-center gap-1.5"
              ><span class="size-3.5 rounded bg-action"></span>Clase en curso</span
            >
            <span class="flex items-center gap-1.5"
              ><span class="size-3.5 rounded border border-line bg-action-subtle"></span>Hoy</span
            >
            <span class="flex items-center gap-1.5"
              ><span class="h-1.5 w-3 rounded-full bg-new"></span>Tiempo transcurrido</span
            >
            <span class="sm:ml-auto">Las clases pasadas se ven atenuadas · Selecciona una clase para ver detalles</span>
          </div>
        }
      </section>

      <!-- Side column -->
      <aside class="flex min-w-0 max-w-full flex-[1_1_320px] flex-col gap-6">
        @if (selected(); as sel) {
          <section
            aria-label="Clase seleccionada"
            class="flex flex-col gap-4 rounded-2xl border border-line bg-surface-1 p-6"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold tracking-wider text-ink-muted">{{ sel.kicker }}</span>
              @if (sel.now) {
                <span class="rounded-full bg-action-subtle px-2.5 py-1 text-xs font-semibold text-action"
                  >{{ minutesLeft() }} min restantes</span
                >
              }
            </div>
            <div class="flex flex-col gap-1">
              <h3 class="font-display text-[22px] leading-7 font-medium text-ink-strong">{{ sel.name }}</h3>
              <p class="text-sm text-ink-muted">{{ sel.when }}</p>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="flex flex-col gap-0.5 rounded-xl bg-surface-0 p-3">
                <span class="text-xs font-medium text-ink-muted">Docente</span>
                <span class="text-sm font-semibold text-ink-strong">{{ sel.teacher }}</span>
              </div>
              <div class="flex flex-col gap-0.5 rounded-xl bg-surface-0 p-3">
                <span class="text-xs font-medium text-ink-muted">Aula</span>
                @if (sel.schedule.remote && sel.schedule.remoteLink) {
                  <a
                    class="text-sm font-semibold text-action hover:underline"
                    [href]="sel.schedule.remoteLink"
                    target="_blank"
                    rel="noopener"
                    >Remoto · abrir enlace</a
                  >
                } @else {
                  <span class="text-sm font-semibold text-ink-strong">{{ sel.room }}</span>
                }
              </div>
            </div>
            <div class="flex flex-col gap-1">
              <span class="text-xs font-medium text-ink-muted">Tareas de esta semana</span>
              @for (hw of sel.homework; track hw.id) {
                <a
                  class="text-base leading-6 text-ink hover:underline"
                  [routerLink]="['/assignments', hw.assignment.id]"
                  >{{ hw.assignment.title }} <span class="text-sm text-ink-muted">· {{ hw.due }}</span></a
                >
              } @empty {
                <span class="text-base leading-6 text-ink">Ninguna para esta clase</span>
              }
            </div>
            <div class="flex flex-wrap gap-2">
              <a uiButton variant="primary" size="sm" [routerLink]="['/courses', sel.schedule.courseId]">Ir al curso</a>
            </div>
          </section>
        }

        <section
          aria-labelledby="group-home-due"
          class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-1 p-6"
        >
          <div class="flex items-center justify-between">
            <h3 id="group-home-due" class="font-display text-lg font-medium text-ink-strong">Entregas de la semana</h3>
            <a class="text-sm font-semibold text-action hover:underline" routerLink="/assignments">Todas</a>
          </div>
          @if (dueResource.isLoading() && !dueResource.hasValue()) {
            <div class="flex items-center gap-2 text-sm text-ink-muted">
              <span uiSpinner size="sm"></span>Cargando...
            </div>
          } @else {
            <ul class="flex flex-col">
              @for (item of due(); track item.id) {
                <li class="border-b border-line last:border-b-0">
                  <a
                    class="flex justify-between gap-3 py-2.5 hover:bg-surface-0"
                    [routerLink]="['/assignments', item.assignment.id]"
                  >
                    <span class="flex min-w-0 flex-col gap-0.5">
                      <span class="truncate text-sm font-semibold text-ink-strong">{{ item.assignment.title }}</span>
                      <span class="truncate text-xs text-ink-muted">{{ item.course }} · {{ item.teacher }}</span>
                    </span>
                    <span
                      class="text-xs font-semibold whitespace-nowrap"
                      [class]="item.soon ? 'text-warning' : 'text-ink-muted'"
                      >{{ item.label }}</span
                    >
                  </a>
                </li>
              } @empty {
                <li class="py-2 text-sm text-ink-muted">Nada que entregar esta semana.</li>
              }
            </ul>
          }
        </section>

        @if (channel(); as ch) {
          <section
            aria-labelledby="group-home-channel"
            class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-1 p-6"
          >
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <h3 id="group-home-channel" class="font-display text-lg font-medium text-ink-strong">
                  Canal del grupo
                </h3>
                @if (ch.unread) {
                  <span class="rounded-full bg-new px-2 py-0.5 text-xs font-semibold text-new-content"
                    >{{ ch.unread }} {{ ch.unread === 1 ? 'nuevo' : 'nuevos' }}</span
                  >
                }
              </div>
              <a
                class="text-sm font-semibold text-action hover:underline"
                [routerLink]="['/communication/channels', ch.id]"
                >Abrir</a
              >
            </div>
            @for (post of posts(); track post.id) {
              <div class="flex gap-2.5">
                <span
                  class="mt-[7px] size-2 flex-none rounded-full"
                  [class]="post.unread ? 'bg-new' : 'bg-transparent'"
                  aria-hidden="true"
                ></span>
                <div class="flex min-w-0 flex-col gap-0.5">
                  <span class="line-clamp-3 text-sm leading-5 text-ink"
                    ><strong class="font-semibold text-ink-strong">{{ post.author }}:</strong> {{ post.body }}</span
                  >
                  <span class="text-xs text-ink-muted">{{ post.time }}</span>
                </div>
              </div>
            } @empty {
              <p class="text-sm text-ink-muted">Aún no hay publicaciones.</p>
            }
          </section>
        }
      </aside>
    </div>
  `,
})
export default class GroupHome {
  readonly groupId = input.required<string>();
  readonly schoolId = input<string>();

  protected readonly views = [
    { key: 'week' as const, label: 'Semana' },
    { key: 'day' as const, label: 'Día' },
  ];
  protected readonly view = signal<'week' | 'day'>('week');
  /** Weeks from the current one (week view) or days from today (day view). */
  readonly #weekOffset = signal(0);
  readonly #dayIndex = signal<number | null>(null);
  protected readonly selectedId = signal<string | null>(null);

  /** Set in the browser only, so server and client render the same markup. */
  protected readonly now = signal<Date | null>(null);

  readonly schedulesResource = httpResource<Schedule[]>(() =>
    isValidId(this.groupId()) ? `/api/v1/groups-schedules/by-class-group/${this.groupId()}` : undefined,
  );

  protected readonly classes = computed(() => (this.schedulesResource.value() ?? []).filter((s) => !s.recess));

  /** Monday of the week on screen. */
  protected readonly weekStart = computed(
    () => {
      const base = weekStartOf(this.now() ?? new Date());
      return new Date(base.getFullYear(), base.getMonth(), base.getDate() + this.#weekOffset() * 7);
    },
    // The clock ticks every minute; only a new week should refetch what is due.
    { equal: (a, b) => a.getTime() === b.getTime() },
  );

  private readonly weekDays = computed(() => {
    const weekend = this.classes().some((s) => s.weekday === 'SATURDAY' || s.weekday === 'SUNDAY');
    const now = this.now();
    return WEEKDAYS.slice(0, weekend ? 7 : 5).map((d, i) => {
      const date = new Date(
        this.weekStart().getFullYear(),
        this.weekStart().getMonth(),
        this.weekStart().getDate() + i,
      );
      return { ...d, index: i, date, num: date.getDate(), today: !!now && sameDay(date, now) };
    });
  });

  /** The day shown in day view: the one picked, else today, else Monday. */
  private readonly dayIndex = computed(() => {
    const picked = this.#dayIndex();
    if (picked !== null) return Math.min(picked, this.weekDays().length - 1);
    return Math.max(
      this.weekDays().findIndex((d) => d.today),
      0,
    );
  });

  protected readonly days = computed(() =>
    this.view() === 'week' ? this.weekDays() : [this.weekDays()[this.dayIndex()]],
  );
  protected readonly columns = computed(() => `72px repeat(${this.days().length}, minmax(0, 1fr))`);

  protected readonly rangeLabel = computed(() => {
    const days = this.days();
    const first = days[0].date;
    const last = days[days.length - 1].date;
    if (days.length === 1) return `${days[0].label}, ${dayMonthYear.format(first)}`;
    return `${shortDate.format(first)} – ${dayMonthYear.format(last)}`;
  });

  protected readonly classCount = computed(() => {
    const keys = new Set(this.days().map((d) => d.key));
    return this.classes().filter((s) => keys.has(s.weekday)).length;
  });

  /** The slot running right now, if the current week is on screen. */
  private readonly current = computed(() => {
    const now = this.now();
    if (!now) return null;
    const today = this.weekDays().find((d) => d.today);
    if (!today) return null;
    const m = minutesOf(now);
    return (
      this.classes().find((s) => s.weekday === today.key && toMinutes(s.startTime) <= m && m < toMinutes(s.endTime)) ??
      null
    );
  });

  protected readonly progress = computed(() => {
    const s = this.current();
    const now = this.now();
    if (!s || !now) return 0;
    const start = toMinutes(s.startTime);
    return Math.round(((minutesOf(now) - start) / (toMinutes(s.endTime) - start)) * 100);
  });
  protected readonly minutesLeft = computed(() => {
    const s = this.current();
    const now = this.now();
    return s && now ? toMinutes(s.endTime) - minutesOf(now) : 0;
  });

  private isPast(weekday: WeekdayKey, endTime: string) {
    const now = this.now();
    const day = this.weekDays().find((d) => d.key === weekday);
    if (!now || !day) return false;
    const end = new Date(day.date.getTime() + toMinutes(endTime) * 60_000);
    return end <= now;
  }

  private room(s: Schedule) {
    return s.remote ? 'Remoto' : s.location || 'Sin aula';
  }

  protected readonly rows = computed<Row[]>(() => {
    const classes = this.classes();
    const days = this.days();
    const currentId = this.current()?.id;
    const selectedId = this.selected()?.schedule.id;
    const periods = new Map<string, { start: string; end: string }>();
    for (const s of classes) periods.set(`${s.startTime}-${s.endTime}`, { start: s.startTime, end: s.endTime });

    const classRows: Row[] = [...periods.entries()].map(([key, p]) => ({
      kind: 'class',
      key,
      start: p.start,
      end: p.end,
      cells: days.map((d) => {
        const s = classes.find((c) => c.weekday === d.key && c.startTime === p.start && c.endTime === p.end);
        if (!s) return null;
        return {
          id: s.id,
          schedule: s,
          name: subjectName(s.course),
          teacher: teacherName(s.course.teacher),
          room: this.room(s),
          current: s.id === currentId,
          past: this.isPast(s.weekday, s.endTime),
          today: d.today,
          selected: s.id === selectedId,
        };
      }),
    }));

    const breakRows: Row[] = sharedBreaks(this.schedulesResource.value() ?? []).map((b) => ({
      kind: 'break',
      key: `break-${b.startTime}`,
      start: b.startTime,
      end: b.endTime,
      label:
        toMinutes(b.endTime) - toMinutes(b.startTime) >= 30 && toMinutes(b.startTime) >= 11 * 60
          ? 'Almuerzo'
          : 'Recreo',
    }));

    return [...classRows, ...breakRows].sort(
      (a, b) => toMinutes(a.start) - toMinutes(b.start) || toMinutes(a.end) - toMinutes(b.end),
    );
  });

  // ── Due this week ─────────────────────────────────────────────────────

  readonly dueResource = httpResource<DueDate[]>(
    () => {
      const schoolId = this.schoolId();
      if (!schoolId || !isValidId(this.groupId())) return undefined;
      const start = this.weekStart();
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, -1);
      return {
        url: '/api/v1/assignments/dates/by-school',
        params: new HttpParams()
          .set('schoolId', schoolId)
          .set('classGroupId', this.groupId())
          .set('startDate', start.toISOString())
          .set('endDate', end.toISOString()),
      };
    },
    { defaultValue: [] },
  );

  private dueLabel(date: Date) {
    const now = this.now();
    const day = WEEKDAYS[(date.getDay() + 6) % 7].short;
    if (now && sameDay(date, now)) return { label: `${day} · Hoy`, soon: true };
    if (now && sameDay(date, new Date(now.getTime() + DAY_MS))) return { label: `${day} · Mañana`, soon: true };
    return { label: `${day} ${date.getDate()}`, soon: false };
  }

  protected readonly due = computed(() =>
    (this.dueResource.value() ?? []).map((d) => {
      const date = new Date(d.date);
      const t = d.assignment.teacher;
      return {
        ...d,
        date,
        course: d.assignment.course.name,
        teacher: t ? `${t.firstName} ${t.fatherName}` : 'Sin docente',
        ...this.dueLabel(date),
      };
    }),
  );

  // ── Selected class ────────────────────────────────────────────────────

  /** The class picked, else the one in progress, else today's next, else the week's first. */
  protected readonly selected = computed(() => {
    const classes = this.classes();
    if (!classes.length) return null;
    const visible = new Set(this.days().map((d) => d.key));
    const now = this.now();
    const today = this.weekDays().find((d) => d.today);
    const current = this.current();
    const byTime = (a: Schedule, b: Schedule) => toMinutes(a.startTime) - toMinutes(b.startTime);
    const s =
      classes.find((c) => c.id === this.selectedId() && visible.has(c.weekday)) ??
      (current && visible.has(current.weekday) ? current : null) ??
      (today && now && visible.has(today.key)
        ? classes.filter((c) => c.weekday === today.key && toMinutes(c.startTime) > minutesOf(now)).sort(byTime)[0]
        : undefined) ??
      [...classes]
        .filter((c) => visible.has(c.weekday))
        .sort(
          (a, b) =>
            WEEKDAYS.findIndex((d) => d.key === a.weekday) - WEEKDAYS.findIndex((d) => d.key === b.weekday) ||
            byTime(a, b),
        )[0];
    if (!s) return null;

    const day = this.weekDays().find((d) => d.key === s.weekday);
    if (!day) return null;
    const isNow = s.id === current?.id;
    const past = this.isPast(s.weekday, s.endTime);
    return {
      schedule: s,
      name: subjectName(s.course),
      teacher: teacherName(s.course.teacher),
      room: this.room(s),
      now: isNow,
      kicker: isNow ? 'EN CURSO' : past ? 'YA TERMINÓ' : 'PRÓXIMAMENTE',
      when: `${day.label}, ${shortDate.format(day.date)} · ${s.startTime} – ${s.endTime}`,
      homework: this.due()
        .filter((d) => d.assignment.course.id === s.courseId)
        .map((d) => ({ ...d, due: d.label })),
    };
  });

  // ── Group channel ─────────────────────────────────────────────────────

  readonly #channelsResource = httpResource<ChannelSummary[]>(() => '/api/v1/communication/channels', {
    defaultValue: [],
  });
  protected readonly channel = computed(
    () =>
      (this.#channelsResource.value() ?? []).find(
        (c) => c.scope === 'CLASS_GROUP' && c.classGroupId === this.groupId() && !c.archived,
      ) ?? null,
  );
  readonly #channelDetail = httpResource<ChannelDetail>(() => {
    const id = this.channel()?.id;
    return id ? `/api/v1/communication/channels/${id}` : undefined;
  });
  protected readonly posts = computed(() => {
    const posts = this.#channelDetail.value()?.posts ?? [];
    const time = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' });
    const now = this.now();
    return [...posts]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 2)
      .map((p) => {
        const created = new Date(p.createdAt);
        return {
          id: p.id,
          body: p.body,
          author: p.author?.name ?? 'Escuela',
          unread: this.channel()?.role !== 'MANAGER' && !p.readAt,
          time: now && sameDay(created, now) ? time.format(created) : shortDate.format(created),
        };
      });
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.now.set(new Date());
      const timer = setInterval(() => this.now.set(new Date()), 60_000);
      destroyRef.onDestroy(() => clearInterval(timer));
    });
  }

  protected step(delta: number) {
    if (this.view() === 'week') {
      this.#weekOffset.update((w) => w + delta);
      return;
    }
    const next = this.dayIndex() + delta;
    const last = this.weekDays().length - 1;
    if (next < 0) {
      this.#weekOffset.update((w) => w - 1);
      this.#dayIndex.set(last);
    } else if (next > last) {
      this.#weekOffset.update((w) => w + 1);
      this.#dayIndex.set(0);
    } else {
      this.#dayIndex.set(next);
    }
  }

  protected goToday() {
    this.#weekOffset.set(0);
    this.#dayIndex.set(null);
    this.selectedId.set(null);
  }
}
