import { ParentChildHomeResponse, ParentChildrenResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { Session } from '../core/session';
import { switcherPill, switcherRow, switcherRows } from '../family/switcher-testing';
import { Home } from './home';

const children: ParentChildrenResponse = {
  firstName: 'Paula',
  defaultStudentId: 'ana',
  children: [
    {
      studentId: 'ana',
      name: 'Ana E2E',
      organizationId: 'org-1',
      classGroup: { id: 'g', name: '7°A' },
      school: { id: 'sch-1', name: 'Colegio E2E' },
      alertCount: 1,
    },
    {
      studentId: 'nico',
      name: 'Nico P',
      organizationId: 'org-2',
      classGroup: null,
      school: { id: 'sch-2', name: 'Colegio Norte' },
      alertCount: 1,
    },
  ],
};

function childHome(
  id: string,
  name: string,
  school: string,
  tone: 'danger' | 'warning',
  title: string,
): ParentChildHomeResponse {
  return {
    student: { id, name, firstName: name.split(' ')[0], classGroup: null, school: { id: `s-${id}`, name: school } },
    currencyCode: 'USD',
    alerts: [
      {
        kind: 'OVERDUE_WORK',
        tone,
        title,
        detail: 'detalle',
        action: { label: 'Ver progreso', link: '/parent/progress' },
      },
    ],
    kpis: {
      average: { value: 4, max: 5, delta: null, previousPeriodName: null },
      attendance: { rate: 0.95, absences: 1, late: 0 },
      pending: { total: 2, overdue: 1 },
      balance: null,
    },
    work: [],
    recentGrades: [],
    messages: [],
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Home (MOB-003-S01)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Home>;
  let choose: ReturnType<typeof vi.fn>;
  const active = signal<{ id: string } | null>({ id: 'sch-1' });

  async function render(): Promise<HTMLElement> {
    choose = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Home],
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
            canSwitch: signal(false),
          },
        },
        { provide: NotificationCount, useValue: { unread: signal(0) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Home);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  /** Pending requests keep the app unstable, so tick instead of waiting for stability. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  beforeEach(() => {
    localStorage.clear();
    active.set({ id: 'sch-1' });
  });
  afterEach(() => http.verify());

  it('@FR-MOB-003.1 opens on Todos with every child’s alerts, danger first, each labelled with child and school', async () => {
    const el = await render();
    expect(switcherPill(el)?.textContent).toContain('Todos los hijos');

    http
      .expectOne('/api/v1/home/parent/child/ana')
      .flush(childHome('ana', 'Ana E2E', 'Colegio E2E', 'warning', 'Tarea vencida'));
    http
      .expectOne('/api/v1/home/parent/child/nico')
      .flush(childHome('nico', 'Nico P', 'Colegio Norte', 'danger', 'Nota baja'));
    await settle();

    const labels = [...el.querySelectorAll('[data-testid="alert-child"]')].map((n) => n.textContent?.trim());
    expect(labels).toEqual(['Nico P:', 'Ana E2E:']);
    // @FR-DSG-001.6 the avatars follow the family order; the children are in two schools, so the rows name theirs.
    expect([...el.querySelectorAll('mob-attention-list [data-testid="child-avatar"]')].map((n) => n.textContent?.trim())).toEqual([
      'NP',
      'AE',
    ]);
    const rows = [...el.querySelectorAll('mob-attention-list .row')].map((n) => n.textContent);
    expect(rows[0]).toContain('Colegio Norte');
    expect(rows[1]).toContain('Colegio E2E');
    expect(el.textContent).toContain('Nota baja');
    expect(el.textContent).toContain('Tarea vencida');
  });

  it('@FR-DSG-001.6 leaves the school off the rows when every child is in one school', async () => {
    const el = await render();
    http
      .expectOne('/api/v1/home/parent/child/ana')
      .flush(childHome('ana', 'Ana E2E', 'Colegio E2E', 'warning', 'Tarea vencida'));
    const nico = childHome('nico', 'Beto E2E', 'Colegio E2E', 'danger', 'Nota baja');
    nico.student.school.id = 's-ana';
    http.expectOne('/api/v1/home/parent/child/nico').flush(nico);
    await settle();

    const rows = [...el.querySelectorAll('mob-attention-list .row')];
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.textContent).not.toContain('Colegio E2E');
  });

  it('@FR-MOB-003.1 still shows the other children when one fails to load', async () => {
    const el = await render();
    http
      .expectOne('/api/v1/home/parent/child/ana')
      .flush(childHome('ana', 'Ana E2E', 'Colegio E2E', 'warning', 'Tarea vencida'));
    http.expectOne('/api/v1/home/parent/child/nico').flush({}, { status: 500, statusText: 'Error' });
    await settle();

    expect(el.querySelector('[data-testid="child-error"]')?.textContent).toContain('Nico P');
    expect(el.textContent).toContain('Tarea vencida');
  });

  it('@FR-MOB-003.2 @FR-MOB-003.3 focuses one child, remembers it, and makes that child’s school active', async () => {
    const el = await render();
    http.expectOne('/api/v1/home/parent/child/ana').flush(childHome('ana', 'Ana E2E', 'Colegio E2E', 'warning', 'x'));
    http
      .expectOne('/api/v1/home/parent/child/nico')
      .flush(childHome('nico', 'Nico P', 'Colegio Norte', 'warning', 'y'));
    await settle();

    // FR-MOB-005.6, .7: Todos first with its counts, then the children with their alerts, in the sheet.
    switcherPill(el)?.click();
    await settle();
    expect(switcherRows(el).map((r) => r.getAttribute('aria-label'))).toEqual([
      'Todos los hijos, 2 hijos, 2 escuelas, 2 alertas',
      'Ana E2E, 7°A, Colegio E2E, 1 alerta',
      'Nico P, Sin grupo, Colegio Norte, 1 alerta',
    ]);
    expect(switcherRow(el, 'Todos')?.getAttribute('aria-checked')).toBe('true');
    switcherRow(el, 'Nico P')?.click();
    await settle();

    http
      .expectOne('/api/v1/home/parent/child/nico')
      .flush(childHome('nico', 'Nico P', 'Colegio Norte', 'danger', 'Nota baja'));
    await settle();

    expect(localStorage.getItem('skooltrak.home.selection.parent-1')).toBe('nico');
    // MOB-003-S07: the way to this child's Horario.
    expect(el.querySelector('[data-testid="schedule-link"]')?.getAttribute('href')).toBe('/schedule?child=nico');
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ id: 'sch-2' }));
    expect(el.textContent).toContain('Promedio del periodo');
    expect(el.textContent).toContain('4.0 / 5.0');
    expect(el.textContent).toContain('1 vencida');
  });

  it('@FR-MOB-003.3 opens on the remembered child', async () => {
    localStorage.setItem('skooltrak.home.selection.parent-1', 'ana');
    const el = await render();
    http
      .expectOne('/api/v1/home/parent/child/ana')
      .flush(childHome('ana', 'Ana E2E', 'Colegio E2E', 'warning', 'Tarea vencida'));
    await settle();
    expect(switcherPill(el)?.textContent).toContain('Ana');
    expect(choose).not.toHaveBeenCalled(); // Ana's school is already active
  });

  it('falls back to Todos when the remembered child is no longer linked', async () => {
    localStorage.setItem('skooltrak.home.selection.parent-1', 'gone');
    const el = await render();
    expect(switcherPill(el)?.textContent).toContain('Todos los hijos');
    http.expectOne('/api/v1/home/parent/child/ana').flush(childHome('ana', 'Ana E2E', 'Colegio E2E', 'warning', 'x'));
    http
      .expectOne('/api/v1/home/parent/child/nico')
      .flush(childHome('nico', 'Nico P', 'Colegio Norte', 'warning', 'y'));
    await settle();
  });
});
