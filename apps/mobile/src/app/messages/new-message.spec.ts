import { DirectConversationSummary, DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Connectivity } from '../core/connectivity';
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
  { userId: 'tomas', name: 'Tomás Docente', courses: ['Matemáticas 7°'], homeroomOf: '7°A', officeHours: 'Martes 2:00 p. m.', imageUrl: 'https://cdn.test/tomas.jpg', color: 'hsl(210, 70%, 70%)' },
  { userId: 'olga', name: 'Olga Docente', courses: ['Ciencias 7°'], homeroomOf: null, officeHours: null, imageUrl: null, color: null },
];

const schools: DirectInboxSchool[] = [
  { id: 'sch-1', name: 'Colegio E2E', logoUrl: null, primaryColor: null, categories: [{ id: 'k-docs', name: 'Documentos' }, { id: 'k-pay', name: 'Pagos' }] },
];

const conversation = (patch: Partial<DirectConversationSummary>): DirectConversationSummary => ({
  id: 'd1',
  kind: 'TEACHER',
  organizationId: 'org-1',
  counterpart: { id: 'tomas', name: 'Tomás Docente' },
  subject: null,
  inboxStatus: null,
  category: null,
  school: null,
  student: { id: 'ana', name: 'Ana E2E' },
  lastMessageAt: '2026-12-01T10:00:00Z',
  lastMessagePreview: null,
  lastFromCounterpart: false,
  unread: 0,
  ...patch,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-005-S03, FR-MOB-005.15: the composer *Escribir* opens once the recipient is chosen (COM-004 FR .1, .2, .7). */
describe('NewMessage (MOB-005-S03)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<NewMessage>;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  /** Opens the composer on the address and answers what it asks. */
  async function open(
    inputs: Record<string, string>,
    answers: { teachers?: DirectTeacher[]; schools?: DirectInboxSchool[]; direct?: DirectConversationSummary[] } = {},
  ): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [NewMessage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NewMessage);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await settle();
    if (!inputs['forChild'] || (!inputs['toTeacher'] && !inputs['toSchool'])) return fixture.nativeElement as HTMLElement;
    http.expectOne('/api/v1/home/parent/children').flush(children);
    if (inputs['toTeacher']) {
      http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.params.get('studentId') === inputs['forChild']).flush(answers.teachers ?? teachers);
      if (!inputs['about']) http.expectOne('/api/v1/communication/direct').flush(answers.direct ?? []);
    }
    if (inputs['toSchool']) {
      http.expectOne((r) => r.url === '/api/v1/communication/direct/schools' && r.params.get('studentId') === inputs['forChild']).flush(answers.schools ?? schools);
    }
    await settle();
    return fixture.nativeElement as HTMLElement;
  }


  /** ACA-003-S07: types a `#` in the message box and returns what the sheet asked the API. */
  async function hashRequest(el: HTMLElement, selector: string, http: HttpTestingController): Promise<Record<string, string | null>> {
    const field = el.querySelector<HTMLTextAreaElement>(selector);
    if (!field) throw new Error('no message box');
    field.focus();
    field.value = 'Sobre #';
    field.setSelectionRange(7, 7);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 230));
    const req = http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');
    const params = { studentId: req.request.params.get('studentId'), courseId: req.request.params.get('courseId'), schoolId: req.request.params.get('schoolId') };
    req.flush([]);
    await settle();
    return params;
  }

  function fill(el: HTMLElement, name: string, value: string): void {
    const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
    if (!field) throw new Error(`no ${name}`);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  const send = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('form button[type="submit"]');
  const teacher = { forChild: 'ana', toTeacher: 'tomas' };

  afterEach(() => http.verify());

  it('@FR-MOB-005.15 a new teacher conversation: an empty composer with the teacher and the child in the bar, created on the first send', async () => {
    const el = await open(teacher);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Tomás Docente');
    expect(el.querySelector('mob-thread-bar')?.textContent).toContain('Sobre Ana E2E');
    expect(el.querySelector('mob-row-avatar')?.textContent?.trim()).toBe('TD');
    expect(el.querySelector('mob-row-avatar img')?.getAttribute('src')).toBe('https://cdn.test/tomas.jpg');
    expect(el.querySelector('[aria-label="Destinatarios"]')).toBeNull();
    expect(el.querySelector<HTMLTextAreaElement>('[name="body"]')?.value).toBe('');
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

  it('@FR-MOB-005.15 a conversation with that teacher about that child already exists: it opens instead', async () => {
    const el = await open(teacher, {
      direct: [
        conversation({ id: 'about-beto', student: { id: 'beto', name: 'Beto E2E' } }),
        conversation({ id: 'with-olga', counterpart: { id: 'olga', name: 'Olga Docente' } }),
        conversation({ id: 'inbox', kind: 'SCHOOL_INBOX', counterpart: { id: 'tomas', name: 'x' } }),
        conversation({ id: 'd7' }),
      ],
    });
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd7'], { replaceUrl: true });
    expect(el.querySelector('form')).toBeNull();
  });

  it('@FR-MOB-005.15 a note about an assignment keeps the composer, with the note started (MOB-003-S08)', async () => {
    const el = await open({ ...teacher, about: 'Maqueta del sistema solar' });
    expect(el.querySelector<HTMLTextAreaElement>('[name="body"]')?.value).toBe('Sobre la tarea «Maqueta del sistema solar»: ');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@FR-MOB-005.15 the school inbox: the composer asks for a category and a subject', async () => {
    const el = await open({ forChild: 'ana', toSchool: 'sch-1' });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Personal de la escuela · Colegio E2E');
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

  it('@BR-MOB-005.1 a refusal on send shows the server’s words and keeps the message', async () => {
    const el = await open(teacher);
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

  it('@BR-MOB-005.1 a teacher who no longer accepts messages (and has no conversation) says so, with no box', async () => {
    const el = await open({ forChild: 'ana', toTeacher: 'olga' }, { teachers: [teachers[0]] });
    expect(el.querySelector('[data-testid="recipient-gone"]')?.textContent).toContain('Este docente no recibe mensajes nuevos de acudientes.');
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('a[href="/messages"]')).not.toBeNull();
  });

  it('@FR-MOB-005.16 offline the composer says so and does not send', async () => {
    const el = await open(teacher);
    TestBed.inject(Connectivity).markOffline();
    fill(el, 'body', 'Hola');
    await settle();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="offline-note"]')?.textContent).toContain('Sin conexión');
    expect(send(el)?.disabled).toBe(true);
  });

  it('@FR-MOB-005.10 without a recipient in the address it goes back to Mensajes and opens the sheet', async () => {
    await open({});
    expect(navigate).toHaveBeenCalledWith(['/messages'], { queryParams: { escribir: 1 }, replaceUrl: true });
  });

  it('@FR-ACA-003.9 "#" in the message asks for the chosen child', async () => {
    const el = await open({ forChild: 'beto', toTeacher: 'tomas' });
    expect(await hashRequest(el, '[name="body"]', http)).toEqual({ studentId: 'beto', courseId: null, schoolId: null });
  });
});
