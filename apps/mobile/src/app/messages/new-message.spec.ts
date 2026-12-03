import { DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Session } from '../core/session';
import { NewMessage } from './new-message';

const children: ParentChildrenResponse = {
  firstName: 'Paula',
  defaultStudentId: 'ana',
  children: [
    { studentId: 'ana', name: 'Ana E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 0 },
    { studentId: 'beto', name: 'Beto E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 0 },
  ],
};

const teachers: DirectTeacher[] = [
  { userId: 'tomas', name: 'Tomás Docente', courses: ['Matemáticas 7°'], homeroomOf: '7°A', officeHours: 'Martes 2:00 p. m.' },
  { userId: 'olga', name: 'Olga Docente', courses: ['Ciencias 7°'], homeroomOf: null, officeHours: null },
];

const schools: DirectInboxSchool[] = [
  { id: 'sch-1', name: 'Colegio E2E', categories: [{ id: 'k-docs', name: 'Documentos' }, { id: 'k-pay', name: 'Pagos' }] },
];

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-003-S03: *Escribir*, to a teacher or the school (FR-MOB-003.14, COM-004 FR .1, .2, .7). */
describe('NewMessage (MOB-003-S03)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<NewMessage>;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  const teachersFor = (studentId: string) =>
    http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'GET' && r.params.get('studentId') === studentId);
  const schoolsFor = (studentId: string) =>
    http.expectOne((r) => r.url === '/api/v1/communication/direct/schools' && r.params.get('studentId') === studentId);

  async function open(inbox: DirectInboxSchool[] = schools): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [NewMessage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'paula' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NewMessage);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(inbox);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  const option = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Destinatarios"] button')].find((b) => b.textContent?.includes(text));

  function fill(el: HTMLElement, name: string, value: string): void {
    const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
    if (!field) throw new Error(`no ${name}`);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  const send = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('form button[type="submit"]');

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('@FR-MOB-003.14 writes to one of the child’s teachers and opens the conversation', async () => {
    const el = await open();
    expect(option(el, 'Tomás Docente')?.textContent).toContain('Consejero/a de 7°A');
    expect(option(el, 'Tomás Docente')?.textContent).toContain('Matemáticas 7°');

    option(el, 'Tomás Docente')?.click();
    await settle();
    expect(el.textContent).toContain('Horario de atención: Martes 2:00 p. m.');
    expect(send(el)?.disabled).toBe(true);

    fill(el, 'body', '¿Podemos hablar del taller?');
    await settle();
    send(el)?.click();
    await settle();

    const req = http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'POST');
    expect(req.request.body).toEqual({ teacherUserId: 'tomas', studentId: 'ana', body: '¿Podemos hablar del taller?' });
    req.flush({ id: 'd9' });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd9'], { replaceUrl: true });
  });

  it('@FR-MOB-003.14 writes to the school with a category and a subject', async () => {
    const el = await open();
    option(el, 'Personal de la escuela')?.click();
    await settle();

    fill(el, 'body', '¿Me envían una constancia?');
    await settle();
    expect(send(el)?.disabled).toBe(true); // category and subject still missing

    [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Categoría"] button')].find((b) => b.textContent?.includes('Documentos'))?.click();
    fill(el, 'subject', 'Constancia de estudios');
    await settle();
    send(el)?.click();
    await settle();

    const req = http.expectOne('/api/v1/communication/direct/inbox');
    expect(req.request.body).toEqual({ studentId: 'ana', categoryId: 'k-docs', subject: 'Constancia de estudios', body: '¿Me envían una constancia?' });
    req.flush({ id: 'd10' });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd10'], { replaceUrl: true });
  });

  it('@BR-MOB-003.9 a refusal shows the server’s words and keeps the message', async () => {
    const el = await open();
    option(el, 'Olga Docente')?.click();
    await settle();
    fill(el, 'body', 'Hola');
    await settle();
    send(el)?.click();
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'POST')
      .flush({ message: 'Este docente no recibe mensajes nuevos de acudientes' }, { status: 403, statusText: 'Forbidden' });
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Este docente no recibe mensajes nuevos de acudientes');
    expect(el.querySelector<HTMLTextAreaElement>('[name="body"]')?.value).toBe('Hola');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@FR-MOB-003.14 another child reloads the teachers and starts the choice over', async () => {
    const el = await open();
    option(el, 'Tomás Docente')?.click();
    await settle();

    [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Elegir hijo"] button')].find((b) => b.textContent?.includes('Beto'))?.click();
    await settle();
    teachersFor('beto').flush([teachers[1]]);
    schoolsFor('beto').flush(schools);
    await settle();

    expect(option(el, 'Tomás Docente')).toBeUndefined();
    expect(el.querySelector('form')).toBeNull();
  });

  it('does not offer the school until it has someone to answer', async () => {
    const el = await open([]);
    expect(option(el, 'Personal de la escuela')).toBeUndefined();
    expect(option(el, 'Tomás Docente')).toBeDefined();
  });
});
