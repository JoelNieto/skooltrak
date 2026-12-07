import { ParentChildrenResponse, ParentScheduleResponse, ParentScheduleSlot } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { switcherPill, switcherRow } from '../family/switcher-testing';
import { Schedule, scheduleStrip } from './schedule';

const children: ParentChildrenResponse = {
  firstName: 'Paula',
  defaultStudentId: 'ana',
  children: [
    { studentId: 'ana', name: 'Ana E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 0 },
    { studentId: 'nico', name: 'Nico P', organizationId: 'org-2', classGroup: null, school: { id: 'sch-2', name: 'Colegio Norte' }, alertCount: 0 },
  ],
};

function slot(id: string, weekday: ParentScheduleSlot['weekday'], startTime: string, endTime: string, extra: Partial<ParentScheduleSlot> = {}): ParentScheduleSlot {
  return {
    id,
    weekday,
    startTime,
    endTime,
    location: 'Aula 7',
    remote: false,
    remoteLink: '',
    recess: false,
    course: { id: `c-${id}`, name: `Curso ${id}`, shortName: id, code: id, color: 'TEAL', icon: 'sigma', subject: null },
    teacherName: 'Tomás Docente',
    group: { id: 'g', name: '7°A' },
    ...extra,
  };
}

const week: ParentScheduleResponse = {
  kind: 'STUDENT',
  name: 'Ana E2E',
  group: { id: 'g', name: '7°A' },
  now: { weekday: 'TUESDAY', time: '07:10' },
  slots: [
    slot('mon', 'MONDAY', '07:00', '07:45'),
    slot('tue-2', 'TUESDAY', '08:00', '08:45', { remote: true, location: '', teacherName: null }),
    slot('tue-1', 'TUESDAY', '07:00', '07:45', {
      course: { id: 'c-tue-1', name: 'Curso tue-1', shortName: 'tue-1', code: 'tue-1', color: 'TEAL', icon: 'sigma', subject: { name: 'Matemáticas', code: 'MAT' } },
    }),
    slot('tue-r', 'TUESDAY', '07:45', '08:00', { recess: true }),
  ],
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-003-S07: a child's Horario (FR-MOB-003.8). */
describe('Schedule (MOB-003-S07)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Schedule>;
  let choose: ReturnType<typeof vi.fn>;
  const active = signal<{ id: string } | null>({ id: 'sch-1' });

  async function render(child?: string): Promise<HTMLElement> {
    choose = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Schedule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Session, useValue: { user: signal({ id: 'parent-1' }) } },
        {
          provide: MySchools,
          useValue: {
            active,
            schools: signal([
              { id: 'sch-1', children: [{ id: 'ana' }] },
              { id: 'sch-2', children: [{ id: 'nico' }] },
            ]),
            choose,
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Schedule);
    if (child) fixture.componentRef.setInput('child', child);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  const scheduleRequest = (studentId: string) =>
    http.expectOne((req) => req.url === '/api/v1/groups-schedules/mine' && req.params.get('studentId') === studentId);

  const dayButton = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Elegir día"] button')].find((b) =>
      b.textContent?.includes(text),
    );

  beforeEach(() => {
    localStorage.clear();
    active.set({ id: 'sch-1' });
  });
  afterEach(() => http.verify());

  it('@FR-MOB-003.8 opens on the default child and on today by the school’s clock, classes in order', async () => {
    const el = await render();
    scheduleRequest('ana').flush(week);
    await settle();

    // FR-MOB-003.20: Tareas' strip, each day with this week's date.
    const days = [...el.querySelectorAll('[aria-label="Elegir día"] button small')].map((b) => b.textContent?.trim());
    expect(days).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie']);
    expect(el.querySelectorAll('[aria-label="Elegir día"] button b')).toHaveLength(5);
    expect(dayButton(el, 'Mar')?.getAttribute('aria-pressed')).toBe('true');
    expect(dayButton(el, 'Mar')?.getAttribute('aria-label')).toBe('Martes (hoy)');
    expect(el.querySelector('[data-testid="schedule-day"]')?.textContent).toContain('Martes');

    const rows = [...el.querySelectorAll('[aria-label="Clases"] > li')];
    expect(rows.map((r) => r.querySelector('.row-title')?.textContent?.trim() ?? r.textContent?.trim())).toEqual([
      'Matemáticas',
      'Recreo · 7:45\u00a0a.\u00a0m. – 8:00\u00a0a.\u00a0m.',
      'Curso tue-2',
    ]);
  });

  it('@FR-MOB-003.8 marks the class under way, shows teacher and room, and links each class to its course', async () => {
    const el = await render();
    scheduleRequest('ana').flush(week);
    await settle();

    const now = el.querySelector<HTMLAnchorElement>('a.row.now');
    expect(now?.querySelector('.row-title')?.textContent?.trim()).toBe('Matemáticas');
    expect(now?.textContent).toContain('Ahora');
    expect(now?.getAttribute('aria-current')).toBe('time');
    expect(now?.textContent).toContain('Tomás Docente · Aula 7');
    expect(now?.getAttribute('href')).toBe('/courses/ana/c-tue-1');
    expect(now?.querySelector('mob-course-avatar')?.getAttribute('data-icon')).toBe('sigma');

    const remote = [...el.querySelectorAll('a.row')].find((a) => a.textContent?.includes('Curso tue-2'));
    expect(remote?.querySelector('.row-sub')?.textContent?.trim()).toBe('Virtual');
    expect(remote?.textContent).not.toContain('Ahora');
  });

  it('@FR-MOB-003.8 shows another day when it is picked', async () => {
    const el = await render();
    scheduleRequest('ana').flush(week);
    await settle();

    dayButton(el, 'Lun')?.click();
    await settle();
    expect([...el.querySelectorAll('.row-title')].map((t) => t.textContent?.trim())).toEqual(['Curso mon']);

    dayButton(el, 'Mié')?.click();
    await settle();
    expect(el.textContent).toContain('No hay clases este día.');
  });

  it('@FR-MOB-003.8 opens on the child Inicio asked for, remembers a switch and moves to that child’s school', async () => {
    const el = await render('nico');
    scheduleRequest('nico').flush({ ...week, name: 'Nico P', group: null, slots: [] });
    await settle();
    expect(el.textContent).toContain('Sin grupo asignado');
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ id: 'sch-2' }));

    expect(switcherPill(el)?.textContent).toContain('Nico');
    switcherPill(el)?.click();
    await settle();
    switcherRow(el, 'Ana')?.click();
    await settle();
    scheduleRequest('ana').flush({ ...week, slots: [] });
    await settle();
    expect(el.textContent).toContain('Horario sin publicar');
    expect(localStorage.getItem('skooltrak.schedule.child.parent-1')).toBe('ana');
  });

  it('opens on the remembered child, else on Cursos’ child', async () => {
    localStorage.setItem('skooltrak.courses.child.parent-1', 'nico');
    await render();
    scheduleRequest('nico').flush({ ...week, slots: [] });
    await settle();
  });

  it('offers a retry when the schedule fails', async () => {
    const el = await render();
    scheduleRequest('ana').flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();
    expect(el.textContent).toContain('No se pudo cargar el horario.');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'))?.click();
    await settle();
    scheduleRequest('ana').flush(week);
    await settle();
    expect(el.querySelector('[aria-label="Clases"]')).not.toBeNull();
  });
});

describe('Horario’s day strip (FR-MOB-003.20)', () => {
  it('@FR-MOB-003.20 gives each day this week’s date, today by the school’s clock', () => {
    // Friday 4 December 2026 on the phone and at the school.
    const strip = scheduleStrip(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'], 'FRIDAY', new Date(2026, 11, 4, 10));
    expect(strip.map((d) => [d.short, d.date])).toEqual([
      ['Lun', 30],
      ['Mar', 1],
      ['Mié', 2],
      ['Jue', 3],
      ['Vie', 4],
      ['Sáb', 5],
      ['Dom', 6],
    ]);
    expect(strip.filter((d) => d.today).map((d) => d.label)).toEqual(['Viernes (hoy)']);
  });

  it('follows the school’s day when the phone is already on the next one', () => {
    // The phone says Saturday 5 just after midnight; the school is still on Friday.
    const strip = scheduleStrip(['MONDAY', 'FRIDAY'], 'FRIDAY', new Date(2026, 11, 5, 0, 30));
    expect(strip.map((d) => d.date)).toEqual([30, 4]);
  });
});
