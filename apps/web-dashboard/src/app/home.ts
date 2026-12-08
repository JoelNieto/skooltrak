import { Alert, AttentionRow, AttentionTone, Button, Card, DayTrack, DayTrackBlock, Icon, Meter, Skeleton, UiIconName } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommandPalette } from './core/command-palette';
import Store from './core/store';
import { RecentChannelPosts } from './communication/recent-channel-posts';

type Ref = { id: string; name: string };

/** BR-HOM-001.22 steps, in the order the admin should do them. */
type SetupStep = 'degree' | 'studyPlan' | 'classGroup' | 'course' | 'teacher' | 'student';

/** `GET /api/v1/home/admin/attention` (HOM-001 FR .5 .24 .31 .33). */
export type AdminAttention = {
  firstName: string;
  school: Ref;
  timezone: string;
  date: string;
  time: string;
  period: Ref | null;
  periodClose: {
    name: string;
    endDate: string;
    daysLeft: number;
    coursesWithMissingGrades: number;
    totalCourses: number;
  } | null;
  nextPeriodClose: { name: string; endDate: string } | null;
  setup: { done: number; total: 6; missing: SetupStep[] };
  currencyCode: string;
  tiles: {
    joinRequests: { total: number; teachers: number; parents: number; others: number; oldestAt: string | null };
    missedAttendance: number;
    missedAttendanceSince: string | null;
    overdueCharges: { count: number; amount: number; families: number } | null;
    failedImports: number;
    plansWithoutScale: number;
    /** COM-004 FR .13 */
    inbox: { total: number; unassigned: number; awaitingAnswer: number };
  };
};

/** `GET /api/v1/home/admin/kpis` (HOM-001 FR .25). */
export type AdminKpis = {
  students: { active: number; candidates: number };
  attendanceToday: { rate: number | null; absent: number; late: number; lastWeekRate: number | null };
  collection: { rate: number | null; collected: number; billed: number } | null;
  passing: { evaluated: number; rate: number | null; belowPass: number; allExcellent: number } | null;
  currencyCode: string;
};

/** `GET /api/v1/home/admin/today` (HOM-001 FR .35). Times are `HH:mm` in the school timezone. */
export type AdminDay = {
  date: string;
  now: string;
  blocks: {
    start: string;
    end: string;
    kind: 'class' | 'break';
    label: string;
    slots: number;
    started: boolean;
    inProgress: boolean;
    missed: number;
  }[];
  totals: { slots: number; taken: number; absent: number; late: number };
};

/** How often the clock moves, and how many ticks pass between refetches. */
const TICK_MS = 60_000;
const REFETCH_EVERY_TICKS = 5;

/** A row of "Para hoy" (FR-HOM-001.31). */
export type TodayRow = {
  key: string;
  tone: AttentionTone;
  icon: UiIconName;
  title: string;
  detail: string;
  tag: string;
  action: string;
  link: string;
  queryParams?: Record<string, string>;
  /** Progress under the detail line (period close, setup). */
  meter?: { value: number; max: number; tone: 'action' | 'warning' };
};

/** A quiet row under "Cuando tengas un momento". */
export type LaterRow = { key: string; title: string; action: string; link: string };

type Figure = { label: string; value: string; note: string };

const percent = new Intl.NumberFormat('es-MX', { style: 'percent', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('es-MX');
const longDate = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDayMonth = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('es', { month: 'long', timeZone: 'UTC' });

/** BR-HOM-001.22: what each missing step asks the admin to do, and where. */
const SETUP_TODO: Record<SetupStep, { phrase: string; link: string }> = {
  degree: { phrase: 'crear un grado', link: '/admin/degrees' },
  studyPlan: { phrase: 'crear un plan de estudios', link: '/admin/study-plans' },
  classGroup: { phrase: 'crear un grupo', link: '/admin/class-groups' },
  course: { phrase: 'crear un curso', link: '/admin/courses' },
  teacher: { phrase: 'invitar docentes', link: '/teachers' },
  student: { phrase: 'registrar estudiantes', link: '/students' },
};

@Component({
  selector: 'app-home',
  imports: [Alert, AttentionRow, Button, Card, DayTrack, Icon, Meter, RecentChannelPosts, RouterLink, Skeleton],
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

    <section uiCard class="mb-7" aria-labelledby="day-title" [attr.aria-busy]="day.isLoading()">
      <div class="px-4 pt-6 pb-5 sm:px-7">
        <div class="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="day-title" class="type-heading-md text-ink-strong">La jornada de hoy</h2>
          @if (daySummary(); as summary) {
            <p class="text-ink">{{ summary }}</p>
          }
        </div>

        @if (day.error()) {
          <div uiAlert tone="danger" role="alert">
            <span>No se pudo cargar la jornada de hoy.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="day.reload()">Reintentar</button>
          </div>
        } @else if (day.value(); as d) {
          @if (d.blocks.length) {
            <ui-day-track [blocks]="trackBlocks()" [now]="nowMinutes()" />
            <div class="mt-5 flex flex-wrap gap-x-7 gap-y-2 border-t border-line pt-4 text-sm text-ink-muted">
              <span><strong class="type-num text-base font-semibold text-ink-strong">{{ d.totals.taken }} de {{ d.totals.slots }}</strong> clases con asistencia</span>
              <span><strong class="type-num text-base font-semibold text-ink-strong">{{ d.totals.absent }}</strong> {{ d.totals.absent === 1 ? 'ausente' : 'ausentes' }}</span>
              <span><strong class="type-num text-base font-semibold text-ink-strong">{{ d.totals.late }}</strong> {{ d.totals.late === 1 ? 'tardanza' : 'tardanzas' }}</span>
              @if (inProgress(); as live) {
                <span class="sm:ml-auto">{{ live }}</span>
              }
            </div>
          } @else {
            <p class="type-body text-ink-muted">Hoy no hay clases</p>
          }
        } @else {
          <div aria-label="Cargando">
            <span uiSkeleton class="block h-3.5 w-full rounded-full"></span>
            <span uiSkeleton class="mt-3 block h-3 w-1/3"></span>
            <span uiSkeleton class="mt-5 block h-4 w-2/3"></span>
          </div>
        }
      </div>
    </section>

    <div class="flex flex-wrap items-start gap-7">
      <section
        uiCard
        bleed
        class="min-w-0 flex-[999_1_560px] overflow-hidden"
        aria-labelledby="today-title"
        [attr.aria-busy]="attention.isLoading()"
      >
        <div class="flex items-baseline gap-2.5 px-4 pt-6 pb-3 sm:px-7">
          <h2 id="today-title" class="type-heading-md text-ink-strong">Para hoy</h2>
          @if (rows().length) {
            <span class="text-sm text-ink-muted">{{ waiting() }}</span>
          }
        </div>

        @if (attention.error()) {
          <div uiAlert tone="danger" role="alert" class="mx-4 mb-6 sm:mx-7">
            <span>No se pudo cargar el resumen de la escuela.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="attention.reload()">Reintentar</button>
          </div>
        } @else if (attention.value()) {
          @if (rows().length) {
            <ul>
              @for (row of rows(); track row.key) {
                <li uiAttentionRow [tone]="row.tone" [icon]="row.icon" [title]="row.title" [detail]="row.detail" [tag]="row.tag">
                  @if (row.meter; as meter) {
                    <ui-meter
                      class="mt-1.5 max-w-80"
                      [value]="meter.value"
                      [max]="meter.max"
                      [tone]="meter.tone"
                      [label]="meterLabel(row)"
                      [showLabel]="false"
                    />
                  }
                  <a slot="action" uiButton variant="secondary" size="sm" [routerLink]="row.link" [queryParams]="row.queryParams">{{
                    row.action
                  }}</a>
                </li>
              }
            </ul>
          } @else {
            <div class="flex flex-col items-start gap-2 px-4 pt-8 pb-10 sm:px-7">
              <ui-icon name="circle-check-big" class="text-4xl text-success" />
              <p class="type-heading-md text-ink-strong">Todo al día</p>
              <p class="type-body max-w-prose text-ink-muted">{{ calmText() }}</p>
            </div>
          }

          @if (later().length) {
            <p class="border-t border-line px-4 pt-4 pb-1.5 text-sm font-medium text-ink-muted sm:px-7">Cuando tengas un momento</p>
            <ul class="pb-2.5">
              @for (item of later(); track item.key) {
                <li class="flex items-center gap-4 px-4 py-2.5 sm:px-7">
                  <span class="min-w-0 flex-1 text-ink">{{ item.title }}</span>
                  <a class="link link-primary text-sm font-medium whitespace-nowrap" [routerLink]="item.link">{{ item.action }}</a>
                </li>
              }
            </ul>
          }
        } @else {
          <ul aria-label="Cargando">
            @for (n of [1, 2, 3]; track n) {
              <li class="flex items-center gap-4 border-t border-line px-4 py-4 sm:px-7">
                <span uiSkeleton class="size-9 shrink-0 rounded-full"></span>
                <span class="flex min-w-0 flex-1 flex-col gap-2">
                  <span uiSkeleton class="h-4 w-2/3"></span>
                  <span uiSkeleton class="h-3.5 w-1/2"></span>
                </span>
                <span uiSkeleton class="h-9 w-24 rounded-full"></span>
              </li>
            }
          </ul>
        }
      </section>

      <aside class="flex min-w-0 flex-[1_1_340px] flex-col gap-7">
        <section uiCard aria-labelledby="numbers-title" [attr.aria-busy]="kpis.isLoading()">
          <div class="px-6 pt-6 pb-2">
            <h2 id="numbers-title" class="type-heading-md mb-2 text-lg text-ink-strong">La escuela en números</h2>
            @if (kpis.error()) {
              <div uiAlert tone="danger" role="alert" class="mb-4">
                <span>No se pudieron cargar las cifras.</span>
                <button uiButton variant="ghost" size="sm" type="button" (click)="kpis.reload()">Reintentar</button>
              </div>
            } @else if (kpis.value()) {
              <dl>
                @for (f of figures(); track f.label) {
                  <div class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 border-t border-line py-3.5">
                    <dt class="text-sm text-ink-muted">{{ f.label }}</dt>
                    <dd class="type-num font-display row-span-2 text-right text-3xl font-bold text-ink-strong">{{ f.value }}</dd>
                    <dd class="text-[13px] leading-[18px] text-ink-muted">{{ f.note }}</dd>
                  </div>
                }
              </dl>
            } @else {
              <div aria-label="Cargando">
                @for (n of [1, 2, 3, 4]; track n) {
                  <div class="flex items-center justify-between gap-4 border-t border-line py-3.5">
                    <span class="flex flex-1 flex-col gap-2">
                      <span uiSkeleton class="h-3.5 w-1/2"></span>
                      <span uiSkeleton class="h-3 w-3/4"></span>
                    </span>
                    <span uiSkeleton class="h-8 w-14"></span>
                  </div>
                }
              </div>
            }
          </div>
        </section>

        <app-recent-channel-posts variant="admin" heading="Lo último en canales" [showIcon]="false" />
      </aside>
    </div>
  `,
})
export default class Home {
  private store = inject(Store);
  protected palette = inject(CommandPalette);

  public attention = httpResource<AdminAttention>(() => {
    const schoolId = this.store.currentSchoolId();
    return schoolId ? { url: '/api/v1/home/admin/attention', params: { schoolId } } : undefined;
  });

  public kpis = httpResource<AdminKpis>(() => {
    const schoolId = this.store.currentSchoolId();
    return schoolId ? { url: '/api/v1/home/admin/kpis', params: { schoolId } } : undefined;
  });

  public day = httpResource<AdminDay>(() => {
    const schoolId = this.store.currentSchoolId();
    return schoolId ? { url: '/api/v1/home/admin/today', params: { schoolId } } : undefined;
  });

  /** When the day was last loaded and the latest clock tick, to move "now" between fetches. */
  private loadedAt = signal(Date.now());
  private tick = signal(Date.now());

  constructor() {
    effect(() => {
      if (this.day.hasValue()) untracked(() => this.loadedAt.set(Date.now()));
    });
    let ticks = 0;
    const timer = setInterval(() => {
      this.tick.set(Date.now());
      if (++ticks % REFETCH_EVERY_TICKS === 0) this.day.reload();
    }, TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** The day, or nothing while loading or failed (reading `value()` in an error state throws). */
  private dayData = computed(() => (this.day.hasValue() ? this.day.value() : undefined));

  /** The school clock in minutes: the server's "now" plus the time since it answered (FR-HOM-001.35). */
  public nowMinutes = computed(() => {
    const d = this.dayData();
    if (!d) return null;
    const elapsed = Math.max(0, Math.floor((this.tick() - this.loadedAt()) / 60_000));
    return Math.min(24 * 60 - 1, toMinutes(d.now) + elapsed);
  });

  public trackBlocks = computed<DayTrackBlock[]>(() => {
    const d = this.dayData();
    const now = this.nowMinutes();
    if (!d || now === null) return [];
    return d.blocks.map((b) => ({
      start: b.start,
      end: b.end,
      kind: b.kind,
      label: b.label,
      missedCount: b.missed,
      status: toMinutes(b.start) > now ? 'future' : b.missed ? 'missed' : 'done',
    }));
  });

  /** One sentence on the right of the heading. */
  public daySummary = computed(() => {
    const d = this.dayData();
    if (!d?.blocks.length) return '';
    const missed = d.blocks.reduce((sum, b) => sum + b.missed, 0);
    if (!missed) return 'Todas las clases que ya empezaron tomaron asistencia.';
    return `${missed} ${missed === 1 ? 'clase ya empezó' : 'clases ya empezaron'} sin tomar asistencia.`;
  });

  /** "Bloque 3 en curso, termina 9:35"; empty between blocks. */
  public inProgress = computed(() => {
    const d = this.dayData();
    const now = this.nowMinutes();
    if (!d || now === null) return '';
    const live = d.blocks.find((b) => b.kind === 'class' && toMinutes(b.start) <= now && now < toMinutes(b.end));
    return live ? `${live.label} en curso, termina ${clock(live.end)}` : '';
  });

  /** FR-HOM-001.36 */
  public greeting = computed(() => {
    const a = this.attention.value();
    if (!a) return 'Panel administrativo';
    const hour = Number(a.time.slice(0, 2));
    const salutation = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
    return a.firstName ? `${salutation}, ${a.firstName}` : salutation;
  });

  /** "Lunes 7 de diciembre, Periodo 2" */
  public dateLine = computed(() => {
    const a = this.attention.value();
    if (!a) return '';
    const date = capitalize(longDate.format(new Date(`${a.date}T00:00:00Z`)).replace(',', ''));
    return a.period ? `${date}, ${a.period.name}` : date;
  });

  /** FR-HOM-001.31 / BR-HOM-001.18: ranked rows of "Para hoy"; zero-count rows are left out. */
  public rows = computed<TodayRow[]>(() => {
    const a = this.attention.value();
    if (!a) return [];
    const t = a.tiles;
    const rows: TodayRow[] = [];

    // FR-HOM-001.33: until the school is set up, this is the first row.
    if (a.setup.done < a.setup.total) {
      const todo = a.setup.missing.map((step) => SETUP_TODO[step]);
      rows.push({
        key: 'setup',
        tone: 'neutral',
        icon: 'settings',
        title: `Termina de configurar ${a.school.name}`,
        detail: `Te ${todo.length === 1 ? 'falta' : 'faltan'}: ${joinList(todo.map((s) => s.phrase))}.`,
        tag: `${a.setup.done} de ${a.setup.total} pasos`,
        action: 'Continuar',
        link: todo[0]?.link ?? '/admin',
        meter: { value: a.setup.done, max: a.setup.total, tone: 'action' },
      });
    }

    const close = a.periodClose;
    if (close) {
      const complete = close.totalCourses - close.coursesWithMissingGrades;
      rows.push({
        key: 'period-close',
        tone: 'warning',
        icon: 'flag',
        title: close.daysLeft === 0 ? `Hoy cierra el ${close.name}` : `El ${close.name} cierra en ${plural(close.daysLeft, 'día', 'días')}`,
        detail: close.totalCourses
          ? `${complete} de ${close.totalCourses} cursos tienen sus notas completas.${close.coursesWithMissingGrades ? ` Faltan ${close.coursesWithMissingGrades}.` : ''}`
          : '',
        tag: `Cierra ${shortDayMonth.format(utc(close.endDate)).replace('.', '')}`,
        action: close.coursesWithMissingGrades > 1 ? `Ver los ${close.coursesWithMissingGrades} cursos` : 'Ver cursos',
        link: '/admin/courses',
        meter: close.totalCourses ? { value: complete, max: close.totalCourses, tone: 'warning' } : undefined,
      });
    }

    if (t.missedAttendance) {
      rows.push({
        key: 'missed-attendance',
        tone: 'warning',
        icon: 'clipboard-check',
        title: plural(t.missedAttendance, 'clase sin asistencia', 'clases sin asistencia'),
        detail: 'Ya empezaron y nadie tomó asistencia.',
        tag: t.missedAttendanceSince ? `Desde ${clock(t.missedAttendanceSince)}` : '',
        action: 'Revisar',
        link: '/admin/attendance-reporting',
      });
    }

    if (t.overdueCharges?.count) {
      const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: a.currencyCode }).format(t.overdueCharges.amount);
      rows.push({
        key: 'overdue-charges',
        tone: 'danger',
        icon: 'receipt',
        title: plural(t.overdueCharges.count, 'cargo vencido', 'cargos vencidos'),
        detail: `${amount} sin cobrar, de ${plural(t.overdueCharges.families, 'familia', 'familias')}.`,
        tag: 'Vencidos',
        action: 'Ver cuentas',
        link: '/financial-module/accounts',
        queryParams: { overdue: 'true' },
      });
    }

    if (t.joinRequests.total) {
      const jr = t.joinRequests;
      const days = jr.oldestAt ? Math.max(0, Math.floor((Date.now() - new Date(jr.oldestAt).getTime()) / 86_400_000)) : null;
      rows.push({
        key: 'join-requests',
        tone: 'neutral',
        icon: 'user-check',
        title: plural(jr.total, 'solicitud de ingreso', 'solicitudes de ingreso'),
        detail: `${capitalize(
          joinList(
            [
              jr.teachers ? plural(jr.teachers, 'docente', 'docentes') : '',
              jr.parents ? plural(jr.parents, 'acudiente', 'acudientes') : '',
              jr.others ? plural(jr.others, 'otro', 'otros') : '',
            ].filter(Boolean),
          ),
        )}.`,
        tag: days === null ? '' : days === 0 ? 'Hoy' : `Hace ${plural(days, 'día', 'días')}`,
        action: 'Revisar',
        link: '/admin/join-requests',
      });
    }

    // COM-004 FR .13: parents' questions waiting in the school inbox.
    const inbox = t.inbox;
    if (inbox?.total) {
      rows.push({
        key: 'inbox',
        tone: 'neutral',
        icon: 'inbox',
        title: `${plural(inbox.total, 'pregunta', 'preguntas')} en la bandeja`,
        detail: `${capitalize(
          joinList(
            [inbox.unassigned ? `${inbox.unassigned} sin asignar` : '', inbox.awaitingAnswer ? `${inbox.awaitingAnswer} por responder` : ''].filter(
              Boolean,
            ),
          ),
        )}.`,
        tag: '',
        action: inbox.unassigned ? 'Asignar' : 'Responder',
        link: '/communication/inbox',
      });
    }
    return rows;
  });

  /** "Cuando tengas un momento": what can wait (BR-HOM-001.18). */
  public later = computed<LaterRow[]>(() => {
    const t = this.attention.value()?.tiles;
    if (!t) return [];
    const later: LaterRow[] = [];
    if (t.failedImports) {
      later.push({
        key: 'imports',
        title: `${plural(t.failedImports, 'importación con errores', 'importaciones con errores')} en los últimos 30 días`,
        action: 'Ver errores',
        link: '/admin/imports',
      });
    }
    if (t.plansWithoutScale) {
      later.push({
        key: 'plans',
        title: `${plural(t.plansWithoutScale, 'plan de estudios sin escala de notas', 'planes de estudios sin escala de notas')}, así que no se calcula la nota mínima`,
        action: 'Configurar',
        link: '/admin/study-plans',
      });
    }
    return later;
  });

  public waiting = computed(() => {
    const n = this.rows().length;
    return n === 1 ? '1 cosa te espera' : `${n} cosas te esperan`;
  });

  /** FR-HOM-001.32 */
  public calmText = computed(() => {
    const next = this.attention.value()?.nextPeriodClose;
    const base = 'Todas las clases que ya empezaron tomaron asistencia y nada espera tu respuesta.';
    return next ? `${base} Lo próximo es el cierre del ${next.name}, el ${dayMonth.format(utc(next.endDate))}.` : base;
  });

  /** FR-HOM-001.34 / BR-HOM-001.20 */
  public figures = computed<Figure[]>(() => {
    const k = this.kpis.value();
    if (!k) return [];
    const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: k.currencyCode });
    const figures: Figure[] = [];

    figures.push({
      label: 'Estudiantes activos',
      value: integer.format(k.students.active),
      note: k.students.candidates
        ? `${plural(k.students.candidates, 'candidato', 'candidatos')} por matricular`
        : 'Sin candidatos por matricular',
    });

    const att = k.attendanceToday;
    figures.push({
      label: 'Asistencia de hoy',
      value: att.rate === null ? '—' : percent.format(att.rate),
      note:
        att.rate === null
          ? 'Aún sin registros hoy'
          : att.lastWeekRate === null
            ? 'Sin registros de la semana pasada'
            : `La semana pasada, ${percent.format(att.lastWeekRate)}`,
    });

    if (k.collection !== null) {
      const c = k.collection;
      const date = this.attention.value()?.date;
      figures.push({
        label: date ? `Cobranza de ${monthName.format(utc(date))}` : 'Cobranza del mes',
        value: c.rate === null ? '—' : percent.format(c.rate),
        note: c.billed ? `${money.format(c.collected)} de ${money.format(c.billed)} facturados` : 'Sin cargos este mes',
      });
    }

    const p = k.passing;
    figures.push({
      label: 'Aprueban todas las materias',
      value: p?.rate === null || p?.rate === undefined ? '—' : percent.format(p.rate),
      note: !p
        ? 'Sin periodo activo'
        : !p.evaluated
          ? 'Sin calificaciones publicadas'
          : `${plural(p.belowPass, 'estudiante', 'estudiantes')} bajo la nota mínima en alguna`,
    });
    return figures;
  });

  protected meterLabel(row: TodayRow): string {
    return row.key === 'setup'
      ? `${row.meter?.value} de ${row.meter?.max} pasos`
      : `${row.meter?.value} de ${row.meter?.max} cursos completos`;
  }
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "a", "a y b", "a, b y c". */
function joinList(items: string[]) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** `09:40` → `9:40`. */
function clock(time: string) {
  const [h, m] = time.split(':');
  return `${Number(h)}:${m}`;
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
