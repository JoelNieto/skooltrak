import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from './auth/auth';
import { provideI18n } from './core/i18n/i18n';
import { CommandPalette } from './core/command-palette';
import Store from './core/store';
import Home, { AdminAttention, AdminDay } from './home';

const attention = (over: Partial<AdminAttention['tiles']> = {}, rest: Partial<AdminAttention> = {}): AdminAttention => ({
  firstName: 'Ada',
  school: { id: 's1', name: 'Colegio San Marcos' },
  timezone: 'America/Panama',
  date: '2026-12-07',
  time: '10:50',
  period: { id: 'p2', name: 'Periodo 2' },
  periodClose: null,
  nextPeriodClose: { name: 'Periodo 2', endDate: '2026-12-17' },
  setup: { done: 6, total: 6, missing: [] },
  currencyCode: 'USD',
  tiles: {
    joinRequests: { total: 0, teachers: 0, parents: 0, others: 0, oldestAt: null },
    missedAttendance: 0,
    missedAttendanceSince: null,
    overdueCharges: null,
    failedImports: 0,
    plansWithoutScale: 0,
    inbox: { total: 0, unassigned: 0, awaitingAnswer: 0 },
    ...over,
  },
  ...rest,
});

const day = (over: Partial<AdminDay> = {}): AdminDay => ({
  date: '2026-12-07',
  now: '10:50',
  blocks: [
    { start: '08:00', end: '08:45', kind: 'class', label: 'Bloque 1', slots: 4, started: true, inProgress: false, missed: 0 },
    { start: '08:45', end: '09:10', kind: 'break', label: 'Recreo', slots: 0, started: true, inProgress: false, missed: 0 },
    { start: '09:10', end: '10:00', kind: 'class', label: 'Bloque 2', slots: 4, started: true, inProgress: false, missed: 2 },
    { start: '10:30', end: '11:10', kind: 'class', label: 'Bloque 3', slots: 4, started: true, inProgress: true, missed: 1 },
    { start: '11:10', end: '12:00', kind: 'class', label: 'Bloque 4', slots: 4, started: false, inProgress: false, missed: 0 },
  ],
  totals: { slots: 16, taken: 13, absent: 12, late: 1 },
  ...over,
});

describe('Home (admin)', () => {
  let fixture: ComponentFixture<Home>;
  let http: HttpTestingController;
  const show = vi.fn();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { user: signal(null), role: () => 'ORG_ADMIN', hasPermission: () => true } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: CommandPalette, useValue: { available: computed(() => true), shortcutLabel: '⌘K', show } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent?.replace(/\s+/g, ' ') ?? '';

  /** Lets resolved requests reach their resources, then renders. */
  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    fixture.detectChanges();
  }

  async function load(a: AdminAttention) {
    http.expectOne((r) => r.url === '/api/v1/home/admin/attention').flush(a);
    await settle();
  }

  it('shows a skeleton while loading', () => {
    expect(el().querySelector('#today-title')?.textContent).toContain('Para hoy');
    expect(el().querySelectorAll('[uiSkeleton], .ui-skeleton').length).toBeGreaterThan(0);
  });

  it('ranks rows per BR-HOM-001.18 with their tags and actions @FR-HOM-001.31', async () => {
    await load(
      attention(
        {
          joinRequests: { total: 1, teachers: 1, parents: 0, others: 0, oldestAt: new Date(Date.now() - 4 * 86_400_000).toISOString() },
          missedAttendance: 2,
          missedAttendanceSince: '09:40',
          overdueCharges: { count: 1, amount: 150, families: 1 },
          failedImports: 1,
          plansWithoutScale: 1,
        },
        {
          periodClose: { name: 'Periodo 2', endDate: '2026-12-17', daysLeft: 10, coursesWithMissingGrades: 5, totalCourses: 36 },
        },
      ),
    );

    const rows = [...el().querySelectorAll('li[uiAttentionRow] p:first-child')].map((p) => p.textContent?.trim());
    expect(rows).toEqual([
      'El Periodo 2 cierra en 10 días',
      '2 clases sin asistencia',
      '1 cargo vencido',
      '1 solicitud de ingreso',
    ]);
    expect(text()).toContain('Desde 9:40');
    expect(text()).toContain('Hace 4 días');
    expect(text()).toContain('31 de 36 cursos tienen sus notas completas. Faltan 5.');
    expect(el().querySelector('ui-meter progress')?.getAttribute('aria-label')).toBe('31 de 36 cursos completos');
    expect(text()).toContain('Cuando tengas un momento');
    expect(text()).toContain('1 plan de estudios sin escala de notas');
    expect(text()).toContain('1 importación con errores');
    expect(text()).not.toContain('Todo al día');
  });

  it('shows "Todo al día" with the next period close when nothing waits @FR-HOM-001.32', async () => {
    await load(attention());

    expect(text()).toContain('Todo al día');
    expect(text()).toContain('Lo próximo es el cierre del Periodo 2, el 17 de diciembre.');
    expect(el().querySelectorAll('li[uiAttentionRow]').length).toBe(0);
  });

  it('puts the setup row first until the six steps are done @FR-HOM-001.33', async () => {
    await load(
      attention(
        { missedAttendance: 1, missedAttendanceSince: '08:00' },
        { setup: { done: 5, total: 6, missing: ['student'] } },
      ),
    );

    const first = el().querySelector('li[uiAttentionRow]') as HTMLElement;
    expect(first.textContent).toContain('Termina de configurar Colegio San Marcos');
    expect(first.textContent).toContain('registrar estudiantes');
    expect(first.textContent).toContain('5 de 6 pasos');
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/students');
  });

  it('has the greeting, date and period, and opens the command palette @FR-HOM-001.36', async () => {
    await load(attention());

    expect(el().querySelector('h1')?.textContent).toBe('Buenos días, Ada');
    expect(text()).toContain('Lunes 7 de diciembre, Periodo 2');
    expect(text()).not.toContain('Nuevo canal');
    expect(text()).not.toContain('Acciones rápidas');
    expect(text()).not.toContain('Últimos estudiantes');
    const search = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Buscar o ir a…')) as HTMLButtonElement;
    expect(search.textContent).toContain('⌘K');
    search.click();
    expect(show).toHaveBeenCalled();
  });

  it('shows the figures with their comparisons @FR-HOM-001.34', async () => {
    await load(attention());
    http.expectOne((r) => r.url === '/api/v1/home/admin/kpis').flush({
      students: { active: 412, candidates: 6 },
      attendanceToday: { rate: 0.94, absent: 12, late: 5, lastWeekRate: 0.92 },
      collection: { rate: 0.61, collected: 18300, billed: 30000 },
      passing: { evaluated: 400, rate: 0.86, belowPass: 9, allExcellent: 20 },
      currencyCode: 'USD',
    });
    await settle();

    expect(text()).toContain('La escuela en números');
    expect(text()).toContain('412');
    expect(text()).toContain('6 candidatos por matricular');
    expect(text()).toContain('La semana pasada, 92');
    expect(text()).toContain('Cobranza de diciembre');
    expect(text()).toContain('9 estudiantes bajo la nota mínima en alguna');
  });

  it('keeps "Para hoy" when the figures fail, and retries @FR-HOM-001.34', async () => {
    await load(attention({ missedAttendance: 1, missedAttendanceSince: '08:00' }));
    http.expectOne((r) => r.url === '/api/v1/home/admin/kpis').flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();

    expect(text()).toContain('1 clase sin asistencia');
    expect(text()).toContain('No se pudieron cargar las cifras.');
    const retry = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement;
    retry.click();
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/home/admin/kpis');
  });

  async function loadDay(d: AdminDay) {
    http.expectOne((r) => r.url === '/api/v1/home/admin/today').flush(d);
    await settle();
  }

  describe('La jornada de hoy @FR-HOM-001.35', () => {
    it('shows its own skeleton while loading', () => {
      const section = el().querySelector('#day-title')?.closest('section') as HTMLElement;

      expect(section.textContent).toContain('La jornada de hoy');
      expect(section.getAttribute('aria-busy')).toBe('true');
      expect(section.querySelector('ui-day-track')).toBeNull();
      expect(section.querySelectorAll('[uiSkeleton], .ui-skeleton').length).toBeGreaterThan(0);
    });

    it('draws the track with the summary, the totals and the block in progress', async () => {
      await loadDay(day());
      const section = el().querySelector('#day-title')?.closest('section') as HTMLElement;
      const content = section.textContent?.replace(/\s+/g, ' ') ?? '';

      expect(section.querySelector('ui-day-track')).not.toBeNull();
      expect(content).toContain('3 clases ya empezaron sin tomar asistencia.');
      expect(content).toContain('2 sin tomar');
      expect(content).toContain('1 sin tomar');
      expect(content).toContain('13 de 16 clases con asistencia');
      expect(content).toContain('12 ausentes');
      expect(content).toContain('1 tardanza');
      expect(content).toContain('Bloque 3 en curso, termina 11:10');
    });

    it('says everything started has attendance, and omits the block in progress between blocks', async () => {
      await loadDay(
        day({
          now: '10:10',
          blocks: day().blocks.map((b) => ({ ...b, missed: 0, inProgress: false })),
        }),
      );
      const content = text();

      expect(content).toContain('Todas las clases que ya empezaron tomaron asistencia.');
      expect(content).not.toContain('en curso');
      expect(content).not.toContain('sin tomar');
    });

    it('says "Hoy no hay clases" without a track when the day has no blocks', async () => {
      await loadDay(day({ blocks: [], totals: { slots: 0, taken: 0, absent: 0, late: 0 } }));
      const section = el().querySelector('#day-title')?.closest('section') as HTMLElement;

      expect(section.textContent).toContain('Hoy no hay clases');
      expect(section.querySelector('ui-day-track')).toBeNull();
    });

    it('fails alone: Reintentar, and Para hoy still renders', async () => {
      await load(attention({ missedAttendance: 1, missedAttendanceSince: '08:00' }));
      http.expectOne((r) => r.url === '/api/v1/home/admin/today').flush('boom', { status: 500, statusText: 'Server Error' });
      await settle();
      const section = el().querySelector('#day-title')?.closest('section') as HTMLElement;

      expect(section.textContent).toContain('No se pudo cargar la jornada de hoy.');
      expect(text()).toContain('1 clase sin asistencia');
      const retry = [...section.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement;
      retry.click();
      fixture.detectChanges();
      http.expectOne((r) => r.url === '/api/v1/home/admin/today');
    });
  });
});
