import { ParentChildrenResponse, ParentWeekWorkItem, ParentWeekWorkResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { resolveAppLink } from '../core/app-links';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { inAppAlert } from '../home/attention-list';
import { TareasPage } from './tareas';
import { byDay, dayHeading, mondayOf, weekDays, weekRangeText } from './week-format';

const children: ParentChildrenResponse = {
  firstName: 'Paula',
  defaultStudentId: 'ana',
  children: [
    { studentId: 'ana', name: 'Ana E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 2 },
    { studentId: 'beto', name: 'Beto E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 1 },
  ],
};

/** Noon on a day of November 2026, on the phone's clock. */
const nov = (date: number) => new Date(2026, 10, date, 12).toISOString();
const math = { id: 'c-math', name: 'Matemáticas 7° E2E', subjectName: 'Matemáticas', code: 'MAT', color: 'TEAL' as const, icon: 'sigma', teacherName: 'Luis Herrera' };
const sci = { id: 'c-sci', name: 'Ciencias 7° E2E', subjectName: 'Ciencias', code: 'CN', color: 'ROSE' as const, icon: 'flask', teacherName: null };

function item(id: string, due: string, status: ParentWeekWorkItem['status'], course = math): ParentWeekWorkItem {
  return { assignmentId: id, title: id, type: 'HOMEWORK', course, dueAt: due, status, score: null, requireSubmission: true, submittedAt: null };
}

function week(patch: Partial<ParentWeekWorkResponse> = {}): ParentWeekWorkResponse {
  return {
    student: { id: 'ana', name: 'Ana E2E', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' } },
    today: '2026-11-16',
    week: '2026-11-16',
    firstWeek: '2026-01-26',
    lastWeek: '2026-12-14',
    items: [item('Taller', nov(16), 'PENDIENTE'), item('Lectura', nov(18), 'PENDIENTE', sci), item('Mapa', nov(18), 'ENTREGADO')],
    overdue: [item('Informe', nov(13), 'VENCIDA', sci)],
    ...patch,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('week-format (MOB-003-S09)', () => {
  it('finds the Monday, the days and the range of a week', () => {
    expect(mondayOf('2026-11-22')).toBe('2026-11-16');
    expect(weekDays('2026-11-16').map((d) => `${d.short} ${d.date}`)).toEqual(['Lun 16', 'Mar 17', 'Mié 18', 'Jue 19', 'Vie 20', 'Sáb 21', 'Dom 22']);
    expect(weekRangeText('2026-11-16')).toBe('16 – 22 de noviembre');
    expect(weekRangeText('2026-11-30')).toBe('30 de noviembre – 6 de diciembre');
  });
  it('names today as Hoy and groups items by day', () => {
    expect(dayHeading('2026-11-16', '2026-11-16')).toBe('Hoy · lunes 16');
    expect(dayHeading('2026-11-18', '2026-11-16')).toBe('Miércoles 18');
    const groups = byDay([item('b', nov(18), 'PENDIENTE'), item('a', nov(16), 'PENDIENTE'), item('c', nov(18), 'PENDIENTE')]);
    expect(groups.map((g) => [g.day, g.items.map((i) => i.assignmentId)])).toEqual([
      ['2026-11-16', ['a']],
      ['2026-11-18', ['b', 'c']],
    ]);
  });
});

describe('Inicio’s overdue-work alert (MOB-003-S09)', () => {
  it('opens Tareas on the child; other alerts keep their link', () => {
    const overdue = { kind: 'OVERDUE_WORK' as const, tone: 'warning' as const, title: 'Tarea vencida', detail: 'x', action: { label: 'Ver progreso', link: '/parent/progress' } };
    const opened = inAppAlert(overdue, 'ana');
    expect(opened.action).toEqual({ label: 'Ver tareas', link: '/tareas?child=ana' });
    expect(resolveAppLink(opened.action.link)).toEqual({ route: ['/tareas'], organizationId: null, queryParams: { child: 'ana' } });
    const absence = { ...overdue, kind: 'ABSENCE' as const };
    expect(inAppAlert(absence, 'ana')).toBe(absence);
  });
});

/** MOB-003-S09: Tareas (FR-MOB-003.16, BR-MOB-003.12). */
describe('TareasPage (MOB-003-S09)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<TareasPage>;
  const active = signal<{ id: string } | null>({ id: 'sch-1' });

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  async function render(inputs: { child?: string; week?: string } = {}): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [TareasPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Session, useValue: { user: signal({ id: 'parent-1' }) } },
        {
          provide: MySchools,
          useValue: { active, schools: signal([{ id: 'sch-1', children: [{ id: 'ana' }, { id: 'beto' }] }]), choose: vi.fn() },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TareasPage);
    if (inputs.child) fixture.componentRef.setInput('child', inputs.child);
    if (inputs.week) fixture.componentRef.setInput('week', inputs.week);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  const workRequest = (studentId: string) => http.expectOne((req) => req.url === `/api/v1/home/parent/child/${studentId}/work`);
  const chip = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Filtrar tareas"] button')].find((b) => b.textContent?.includes(text));
  const headings = (el: HTMLElement) => [...el.querySelectorAll('h2')].filter((h) => !h.closest('ui-sheet')).map((h) => h.textContent?.trim());

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('@FR-MOB-003.16 opens on the asked child and the current week: Vencidas first, then the days', async () => {
    const el = await render({ child: 'beto' });
    const req = workRequest('beto');
    expect(req.request.params.has('week')).toBe(false);
    req.flush(week({ student: { ...week().student, id: 'beto' } }));
    await settle();

    expect(el.querySelector('[data-testid="week-range"]')?.textContent).toContain('16 – 22 de noviembre');
    expect(headings(el)).toEqual(['Vencidas', 'Hoy · lunes 16', 'Miércoles 18']);
    expect(chip(el, 'Todas')?.textContent).toContain('4');
    expect(chip(el, 'Pendientes')?.textContent).toContain('2');
    expect(chip(el, 'Vencidas')?.textContent).toContain('1');
    // The count is its own tabular span, not "label · n" text.
    const count = chip(el, 'Todas')?.querySelector('.ui-chip__count');
    expect(count?.textContent?.trim()).toBe('4');
    expect(count?.classList.contains('type-num')).toBe(true);
    expect(chip(el, 'Todas')?.textContent).not.toContain('·');
    const days = [...el.querySelectorAll('[aria-label="Días de la semana"] li')];
    expect(days[0].classList.contains('today')).toBe(true);
    expect(days[2].getAttribute('aria-label')).toBe('miércoles 18 de noviembre, 2 tareas');
    expect(days[1].getAttribute('aria-label')).toContain('sin tareas');
    const first = el.querySelector<HTMLAnchorElement>('section a');
    expect(first?.getAttribute('href')).toBe('/courses/beto/c-sci/assignments/Informe');
    expect(first?.textContent).toContain('Vencida');
    expect(el.textContent).toContain('Matemáticas · Luis Herrera');
  });

  it('@FR-MOB-003.16 filters to the pending ones', async () => {
    const el = await render();
    workRequest('ana').flush(week());
    await settle();
    chip(el, 'Pendientes')?.click();
    await settle();
    expect(headings(el)).toEqual(['Hoy · lunes 16', 'Miércoles 18']);
    expect(el.textContent).not.toContain('Mapa');
  });

  it('@FR-MOB-003.16 moves to the next week, without Vencidas; an empty week says so', async () => {
    const el = await render();
    workRequest('ana').flush(week());
    await settle();
    el.querySelector<HTMLButtonElement>('[aria-label="Semana siguiente"]')?.click();
    await settle();
    const next = workRequest('ana');
    expect(next.request.params.get('week')).toBe('2026-11-23');
    next.flush(week({ week: '2026-11-23', items: [], overdue: [] }));
    await settle();
    expect(el.textContent).toContain('No hay tareas esta semana.');
    expect(headings(el)).not.toContain('Vencidas');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Esta semana'))).toBe(true);
  });

  it('@BR-MOB-003.12 can’t go back past the year’s first week', async () => {
    const el = await render({ week: '2026-01-28' });
    const req = workRequest('ana');
    expect(req.request.params.get('week')).toBe('2026-01-28');
    req.flush(week({ week: '2026-01-26', items: [], overdue: [] }));
    await settle();
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Semana anterior"]')?.disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Semana siguiente"]')?.disabled).toBe(false);
  });

  it('@BR-MOB-003.12 a week outside the year says so, and goes back to this week', async () => {
    const el = await render({ week: '2027-03-01' });
    workRequest('ana').flush('Semana fuera del año escolar', { status: 404, statusText: 'Not Found' });
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Semana fuera del año escolar.');
    [...el.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent?.includes('Ir a esta semana'))?.click();
    await settle();
    expect(workRequest('ana').request.params.has('week')).toBe(false);
  });
});
