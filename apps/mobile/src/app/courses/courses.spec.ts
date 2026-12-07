import { ParentChildrenResponse, ParentCoursesResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { switcherPill, switcherRow, switcherRows } from '../family/switcher-testing';
import { Courses } from './courses';

const children: ParentChildrenResponse = {
  firstName: 'Paula',
  defaultStudentId: 'ana',
  children: [
    { studentId: 'ana', name: 'Ana E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 2 },
    { studentId: 'nico', name: 'Nico P', organizationId: 'org-2', classGroup: null, school: { id: 'sch-2', name: 'Colegio Norte' }, alertCount: 1 },
  ],
};

const periods = [
  { id: 'p1', name: 'I Trimestre', startDate: '2026-02-01', endDate: '2026-05-15' },
  { id: 'p2', name: 'II Trimestre', startDate: '2026-06-01', endDate: '2026-12-15' },
];

function coursesOf(studentId: string, periodId = 'p2'): ParentCoursesResponse {
  return {
    student: { id: studentId, name: studentId, classGroup: null, school: { id: 'sch-1', name: 'Colegio E2E' } },
    periods,
    period: periods.find((p) => p.id === periodId) ?? null,
    scale: { maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
    average: 3.3,
    courses: [
      { id: 'c-math', name: 'Matemáticas 7° E2E', subjectName: 'Matemáticas', code: 'MAT', color: 'TEAL', icon: 'sigma', teacherName: 'Luis Herrera', average: 4.5, band: 'EXCELLENT', overdue: 0, pending: 0 },
      { id: 'c-sci', name: 'Ciencias 7° E2E', subjectName: 'Ciencias', code: 'CN', color: 'ROSE', icon: 'not-an-icon', teacherName: null, average: 2, band: 'BELOW', overdue: 1, pending: 2 },
    ],
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-003-S04: the guardian's Cursos (FR-MOB-003.9). */
describe('Courses (MOB-003-S04)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Courses>;
  let choose: ReturnType<typeof vi.fn>;
  const active = signal<{ id: string } | null>({ id: 'sch-1' });

  async function render(): Promise<HTMLElement> {
    choose = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Courses],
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
    fixture = TestBed.createComponent(Courses);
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

  const coursesRequest = (studentId: string) =>
    http.expectOne((req) => req.url === `/api/v1/home/parent/child/${studentId}/courses`);

  const button = (el: HTMLElement, group: string, text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>(`[aria-label="${group}"] button`)].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.includes(text));

  beforeEach(() => {
    localStorage.clear();
    active.set({ id: 'sch-1' });
  });
  afterEach(() => http.verify());

  it('@FR-MOB-003.9 opens on the home’s default child, without Todos, on the current period', async () => {
    const el = await render();

    const req = coursesRequest('ana');
    expect(req.request.params.has('periodId')).toBe(false); // the server picks the current period
    req.flush(coursesOf('ana'));
    await settle();

    // FR-MOB-005.6: the pill names the child; the sheet has no Todos and no counts here (BR-MOB-005.2).
    expect(switcherPill(el)?.textContent).toContain('Ana');
    switcherPill(el)?.click();
    await settle();
    expect(switcherRows(el)).toHaveLength(2);
    expect(switcherRow(el, 'Todos')).toBeUndefined();
    expect(switcherRow(el, 'Ana E2E')?.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('[data-testid="switcher-count"]')).toBeNull();
    expect(button(el, 'Elegir periodo', 'II Trimestre')?.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-testid="period-average"]')?.textContent?.trim()).toBe('3.3');
    expect(el.textContent).toContain('2 materias');
    expect(el.textContent).toContain('aprueba con 3.0');
    expect(el.textContent).toContain('1 vencida');
    expect(el.textContent).toContain('2 pendientes');
  });

  it('@FR-MOB-003.9 lists each course with its teacher, average and work, linking to its detail for the period', async () => {
    const el = await render();
    coursesRequest('ana').flush(coursesOf('ana'));
    await settle();

    const rows = [...el.querySelectorAll<HTMLAnchorElement>('[aria-label="Materias"] a')];
    const parts = (row: HTMLElement) =>
      [...row.querySelectorAll('.row-title, .row-sub, [uiBadge], .grade-value')].map((n) => n.textContent?.trim());
    expect(parts(rows[0])).toEqual(['Matemáticas', 'Luis Herrera', '4.5']);
    // DSG-001-S06: one chip, the most urgent; the pending count moves under the teacher.
    expect(parts(rows[1])).toEqual(['Ciencias', 'Sin docente asignado · 2 pendientes', '1 vencida', '2.0']);
    expect(rows[1].querySelector('.grade-value')?.getAttribute('data-band')).toBe('BELOW');
    // The avatar is the course's color and icon, not its code; an unknown icon shows "book-open".
    const avatar = (row: HTMLElement) => row.querySelector('mob-course-avatar');
    expect(avatar(rows[0])?.getAttribute('data-color')).toBe('TEAL');
    expect(avatar(rows[0])?.getAttribute('data-icon')).toBe('sigma');
    expect(avatar(rows[1])?.getAttribute('data-color')).toBe('ROSE');
    expect(avatar(rows[1])?.getAttribute('data-icon')).toBe('book-open');
    expect(rows[0].textContent).not.toContain('MAT');
    expect(rows[1].getAttribute('href')).toBe('/courses/ana/c-sci?periodId=p2');
    expect(rows[1].querySelector('progress')?.getAttribute('aria-label')).toBe('Promedio 2.0 de 5.0');
  });

  it('shows the subject name, and the full course name when two courses share a subject', async () => {
    const el = await render();
    const base = coursesOf('ana');
    coursesRequest('ana').flush({
      ...base,
      courses: [
        { ...base.courses[0], id: 'a', name: 'Matemáticas A', subjectName: 'Matemáticas' },
        { ...base.courses[0], id: 'b', name: 'Matemáticas B', subjectName: 'Matemáticas' },
        { ...base.courses[1], id: 'c', name: 'Ciencias 7° E2E', subjectName: 'Ciencias' },
      ],
    });
    await settle();

    const titles = [...el.querySelectorAll('[aria-label="Materias"] .row-title')].map((n) => n.textContent?.trim());
    expect(titles).toEqual(['Matemáticas A', 'Matemáticas B', 'Ciencias']);
  });

  it('@FR-DSG-001.10 shows one chip per row: overdue, else pending, and pending joins the teacher line when both', async () => {
    const el = await render();
    const base = coursesOf('ana');
    const course = (id: string, name: string, overdue: number, pending: number) => ({
      ...base.courses[0],
      id,
      name,
      teacherName: 'Tomás Docente',
      overdue,
      pending,
    });
    coursesRequest('ana').flush({
      ...base,
      courses: [course('c1', 'Solo vencida', 2, 0), course('c2', 'Solo pendiente', 0, 1), course('c3', 'Ambas', 1, 1), course('c4', 'Nada', 0, 0)],
    });
    await settle();

    const rows = [...el.querySelectorAll<HTMLElement>('[aria-label="Materias"] a')];
    const chips = (row: HTMLElement) => [...row.querySelectorAll('[uiBadge]')].map((n) => n.textContent?.trim());
    const teacher = (row: HTMLElement) => row.querySelector('.row-sub')?.textContent?.trim();
    expect(chips(rows[0])).toEqual(['2 vencidas']);
    expect(teacher(rows[0])).toBe('Tomás Docente');
    expect(chips(rows[1])).toEqual(['1 pendiente']);
    expect(teacher(rows[1])).toBe('Tomás Docente');
    expect(chips(rows[2])).toEqual(['1 vencida']);
    expect(teacher(rows[2])).toBe('Tomás Docente · 1 pendiente');
    expect(chips(rows[3])).toEqual([]);
    expect(el.querySelector('[aria-label="Materias"] ul')?.classList.contains('inset-list')).toBe(true);
  });

  it('@FR-DSG-001.10 loads as one busy group of row-shaped placeholders', async () => {
    const el = await render();

    const busy = el.querySelector('[aria-busy="true"][aria-label="Cargando cursos"]');
    expect(busy?.classList.contains('inset-list')).toBe(true);
    expect(busy?.querySelectorAll('.sk-row').length).toBe(3);
    for (const row of busy?.querySelectorAll('.sk-row') ?? []) {
      expect(row.querySelectorAll('.sk-circle').length).toBe(1);
      expect(row.querySelectorAll('.sk-bar').length).toBe(2);
    }
    coursesRequest('ana').flush(coursesOf('ana'));
  });

  it('@FR-MOB-003.9 reads another period when one is picked', async () => {
    const el = await render();
    coursesRequest('ana').flush(coursesOf('ana'));
    await settle();

    button(el, 'Elegir periodo', 'I Trimestre')?.click();
    await settle();

    const req = coursesRequest('ana');
    expect(req.request.params.get('periodId')).toBe('p1');
    req.flush(coursesOf('ana', 'p1'));
    await settle();
    expect(button(el, 'Elegir periodo', 'I Trimestre')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('@FR-MOB-003.9 remembers the child, starts the new child on the current period and switches school', async () => {
    const el = await render();
    coursesRequest('ana').flush(coursesOf('ana'));
    await settle();
    button(el, 'Elegir periodo', 'I Trimestre')?.click();
    await settle();
    coursesRequest('ana').flush(coursesOf('ana', 'p1'));
    await settle();

    switcherPill(el)?.click();
    await settle();
    switcherRow(el, 'Nico P')?.click();
    await settle();

    const req = coursesRequest('nico');
    expect(req.request.params.has('periodId')).toBe(false);
    req.flush(coursesOf('nico'));
    await settle();
    expect(localStorage.getItem('skooltrak.courses.child.parent-1')).toBe('nico');
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ id: 'sch-2' }));
  });

  it('opens on the remembered child, else on Inicio’s', async () => {
    localStorage.setItem('skooltrak.home.selection.parent-1', 'nico');
    const el = await render();
    coursesRequest('nico').flush(coursesOf('nico'));
    await settle();
    expect(switcherPill(el)?.textContent).toContain('Nico');
  });

  it('@FR-MOB-003.20 has no period chooser with a single period, and the summary doesn’t repeat the rows’ badges', async () => {
    const el = await render();
    const one = coursesOf('ana');
    coursesRequest('ana').flush({ ...one, periods: one.periods.slice(0, 1), period: one.periods[0] });
    await settle();
    expect(el.querySelector('[aria-label="Elegir periodo"]')).toBeNull();
    expect(el.querySelector('[aria-label="Resumen del periodo"] [uiBadge]')).toBeNull();
    // The bar says what it is.
    expect(el.querySelector('progress')?.getAttribute('aria-label')).toMatch(/^Promedio 4\.5 de /);
  });

  it('says so when the school has no periods', async () => {
    const el = await render();
    coursesRequest('ana').flush({ ...coursesOf('ana'), periods: [], period: null, average: null });
    await settle();
    expect(el.textContent).toContain('Tu colegio aún no tiene periodos');
    expect(el.querySelector('[aria-label="Elegir periodo"]')).toBeNull();
  });
});
