import { ParentAssignmentDetail } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { openExternal } from '../core/external-link';
import { AssignmentPage } from './assignment';
import { dueDayText, dueRelative } from './assignment-format';

vi.mock('../core/external-link', () => ({ openExternal: vi.fn(async () => undefined) }));

const URL = '/api/v1/home/parent/child/ana/assignments/a-1';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function assignment(patch: Partial<ParentAssignmentDetail> = {}): ParentAssignmentDetail {
  return {
    student: { id: 'ana', name: 'Ana E2E', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' } },
    course: { id: 'c-math', name: 'Matemáticas 7° E2E', subjectName: 'Matemáticas', code: 'MAT', color: 'TEAL', icon: 'sigma', teacherName: 'Luis Herrera' },
    teacherUserId: 'user-luis',
    id: 'a-1',
    key: 'MAT-12',
    title: 'Taller de fracciones',
    type: 'HOMEWORK',
    details: '<p>Resolver la guía. <a href="https://example.test/guia">Guía</a></p>',
    requireSubmission: true,
    dueAt: '2026-11-25T17:00:00.000Z',
    status: 'PENDIENTE',
    score: null,
    submission: null,
    ...patch,
  };
}

describe('dueRelative / dueDayText (MOB-003-S08)', () => {
  const now = new Date(2026, 10, 16, 9, 0);
  it('words the time left or late by calendar day', () => {
    expect(dueRelative(new Date(2026, 10, 16, 23, 0).toISOString(), now)).toBe('vence hoy');
    expect(dueRelative(new Date(2026, 10, 17, 8, 0).toISOString(), now)).toBe('vence mañana');
    expect(dueRelative(new Date(2026, 10, 25, 8, 0).toISOString(), now)).toBe('faltan 9 días');
    expect(dueRelative(new Date(2026, 10, 15, 8, 0).toISOString(), now)).toBe('venció ayer');
    expect(dueRelative(new Date(2026, 10, 12, 8, 0).toISOString(), now)).toBe('venció hace 4 días');
  });
  it('writes the long day capitalized', () => {
    expect(dueDayText(new Date(2026, 10, 25, 12, 0).toISOString())).toBe('Miércoles 25 de noviembre');
  });
});

/** MOB-003-S08: an assignment's page (FR-MOB-003.15, BR-MOB-003.11). */
describe('AssignmentPage (MOB-003-S08)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AssignmentPage>;

  async function render(body: ParentAssignmentDetail | { status: number }): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AssignmentPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AssignmentPage);
    fixture.componentRef.setInput('studentId', 'ana');
    fixture.componentRef.setInput('courseId', 'c-math');
    fixture.componentRef.setInput('assignmentId', 'a-1');
    fixture.detectChanges();
    await flush();
    const req = http.expectOne(URL);
    if ('status' in body && typeof body.status === 'number') req.flush('x', { status: body.status, statusText: 'x' });
    else req.flush(body);
    await flush();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => http.verify());

  it('@FR-MOB-003.15 shows the course, the title, the status, the due date and the instructions', async () => {
    const el = await render(assignment());
    expect(el.querySelector('h1')?.textContent).toContain('Taller de fracciones');
    expect(el.querySelector('[data-testid="assignment-key"]')?.textContent?.trim()).toBe('MAT-12'); // ACA-003 FR .2
    expect(el.textContent).toContain('Matemáticas · Ana');
    expect(el.querySelector('[data-testid="assignment-status"]')?.textContent).toContain('Pendiente');
    expect(el.querySelector('[data-testid="assignment-due"]')?.textContent?.trim()).toMatch(/^[A-ZÁÉÍÓÚ][a-záéíóú]+ \d{1,2} de noviembre$/);
    expect(el.querySelector('[data-testid="assignment-details"]')?.textContent).toContain('Resolver la guía.');
    expect(el.querySelector('[data-testid="assignment-submission"]')?.textContent).toContain('Sin entregar');
    expect(el.querySelector('a[href^="/courses/ana/c-math"]')).toBeTruthy();
  });

  it('@FR-MOB-003.15 Escribir opens Nuevo mensaje on the child and teacher, about the assignment', async () => {
    const el = await render(assignment());
    const href = el.querySelector('[data-testid="assignment-write"]')?.getAttribute('href') ?? '';
    expect(href).toMatch(/^\/messages\?/);
    expect(href).toContain('escribir=1');
    expect(href).toContain('forChild=ana');
    expect(href).toContain('toTeacher=user-luis');
    expect(decodeURIComponent(href)).toContain('about=Taller de fracciones');
  });

  it('@FR-MOB-003.15 shows the graded submission, and opens the child’s file in the browser', async () => {
    const el = await render(
      assignment({
        status: 'CALIFICADA',
        score: 4.5,
        submission: { fileName: 'fracciones.pdf', submittedAt: '2026-11-12T15:00:00.000Z', reviewedAt: '2026-11-13T15:00:00.000Z' },
      }),
    );
    expect(el.querySelector('[data-testid="assignment-status"]')?.textContent).toContain('Calificada · 4.5');
    expect(el.querySelector('[data-testid="assignment-grade"]')?.textContent).toContain('4.5');
    const file = el.querySelector<HTMLButtonElement>('[data-testid="assignment-submission"] button');
    expect(file?.textContent).toContain('fracciones.pdf');
    expect(file?.textContent).toContain('Entregada el 12 nov · revisada');

    file?.click();
    http.expectOne(`${URL}/submission-file`).flush({ fileName: 'fracciones.pdf', downloadUrl: 'https://r2.test/signed' });
    await flush();
    expect(openExternal).toHaveBeenCalledWith('https://r2.test/signed');
  });

  it('@FR-MOB-003.15 an assignment handed in class has no submission section', async () => {
    const el = await render(assignment({ requireSubmission: false, status: 'PRESENCIAL' }));
    expect(el.querySelector('[data-testid="assignment-submission"]')).toBeNull();
    expect(el.textContent).toContain('se entrega en clase');
  });

  it('@BR-MOB-003.11 says the assignment isn’t found, without a retry', async () => {
    const el = await render({ status: 404 });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Tarea no encontrada.');
    expect(el.textContent).not.toContain('Reintentar');
  });
});
