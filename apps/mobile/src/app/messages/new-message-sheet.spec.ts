import { DirectConversationSummary, DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Connectivity } from '../core/connectivity';
import { Session } from '../core/session';
import { NewMessageSheet } from './new-message-sheet';
import { NewMessageDrafts } from './new-message-drafts';

// jsdom has no modal <dialog>: a small stand-in with the same open / close / close-event contract.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});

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
      alertCount: 0,
    },
    {
      studentId: 'beto',
      name: 'Beto E2E',
      organizationId: 'org-1',
      classGroup: { id: 'g2', name: '5°B' },
      school: { id: 'sch-1', name: 'Colegio E2E' },
      alertCount: 0,
    },
  ],
};
const teachers: DirectTeacher[] = [
  {
    userId: 'tomas',
    name: 'Tomás Docente',
    courses: ['Matemáticas 7°'],
    homeroomOf: '7°A',
    officeHours: 'Martes 2:00 p. m.',
    imageUrl: 'https://cdn.test/tomas.jpg',
    color: 'hsl(210, 70%, 70%)',
  },
  {
    userId: 'olga',
    name: 'Olga Docente',
    courses: ['Ciencias 7°'],
    homeroomOf: null,
    officeHours: null,
    imageUrl: null,
    color: 'hsl(10, 70%, 70%)',
  },
];
const schools: DirectInboxSchool[] = [
  {
    id: 'sch-1',
    name: 'Colegio E2E',
    logoUrl: 'https://cdn.test/logo.png',
    primaryColor: '#123456',
    categories: [
      { id: 'k-docs', name: 'Documentos' },
      { id: 'k-pay', name: 'Pagos' },
    ],
  },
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

@Component({
  imports: [NewMessageSheet],
  template: `<mob-new-message-sheet
    [(open)]="open"
    [forChild]="forChild()"
    [toTeacher]="toTeacher()"
    [about]="about()"
  />`,
})
class Host {
  open = signal(false);
  forChild = signal<string | undefined>(undefined);
  toTeacher = signal<string | undefined>(undefined);
  about = signal<string | undefined>(undefined);
}

/** MOB-005-S03, COM-006-S06: *Escribir*'s sheet loads the children and each child's recipients, then writes the first message. */
describe('NewMessageSheet (FR-MOB-005.10 to .16)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await flush();
    }
  }
  const teachersFor = (id: string) =>
    http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.params.get('studentId') === id);
  const schoolsFor = (id: string) =>
    http.expectOne((r) => r.url === '/api/v1/communication/direct/schools' && r.params.get('studentId') === id);

  function create(configure?: (host: Host) => void): void {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'paula' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Host);
    configure?.(fixture.componentInstance);
    el = fixture.nativeElement as HTMLElement;
  }

  /** Opens the sheet and answers the children and the first child's lists. */
  async function open(firstChild = 'ana', inbox: DirectInboxSchool[] = schools): Promise<void> {
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor(firstChild).flush(teachers);
    schoolsFor(firstChild).flush(inbox);
    await settle();
  }

  const rows = () => [...el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
  const pill = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) => b.textContent?.includes(name));
  const confirm = () => el.querySelector<HTMLButtonElement>('[data-testid="recipient-confirm"]') as HTMLButtonElement;
  const sendButton = () => el.querySelector<HTMLButtonElement>('[data-testid="recipient-send"]') as HTMLButtonElement;
  const field = (name: string) => el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
  const para = () => el.querySelector('[data-testid="recipient-para-name"]')?.textContent?.trim();

  function fill(name: string, value: string): void {
    const f = field(name);
    if (!f) throw new Error(`no ${name}`);
    f.value = value;
    f.dispatchEvent(new Event('input'));
  }

  /**
   * Taps *Escribir a …* on a recipient and answers the existing-conversation check (a teacher's;
   * `null` for the school, which is never checked).
   */
  async function write(row: number, direct: DirectConversationSummary[] | null = []): Promise<void> {
    rows()[row].click();
    await settle();
    confirm().click();
    await settle();
    if (direct) {
      http.expectOne('/api/v1/communication/direct').flush(direct);
      await settle();
    }
  }

  /** ACA-003-S07: types a `#` in the message box and returns what the sheet asked the API. */
  async function hashRequest(): Promise<Record<string, string | null>> {
    const box = field('body') as HTMLTextAreaElement;
    box.focus();
    box.value = 'Sobre #';
    box.setSelectionRange(7, 7);
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 230));
    const req = http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');
    const params = {
      studentId: req.request.params.get('studentId'),
      courseId: req.request.params.get('courseId'),
      schoolId: req.request.params.get('schoolId'),
    };
    req.flush([]);
    await settle();
    return params;
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('@FR-MOB-005.10 requests nothing until it opens, then loads the children and the first child’s recipients', async () => {
    create();
    await settle();
    http.expectNone('/api/v1/home/parent/children');
    await open();
    expect(el.querySelector('h2')?.textContent).toContain('Nuevo mensaje');
    expect(pill('Ana')?.getAttribute('aria-pressed')).toBe('true');
    expect(rows().map((r) => r.textContent)).toEqual([
      expect.stringContaining('Tomás Docente'),
      expect.stringContaining('Olga Docente'),
      expect.stringContaining('Personal de la escuela · Colegio E2E'),
    ]);
  });

  it('@FR-MOB-005.11 starts on Inicio’s remembered child, else the default', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'beto');
    create();
    await open('beto');
    expect(pill('Beto')?.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-testid="recipient-child-detail"]')?.textContent).toContain('5°B');
  });

  it('@FR-MOB-005.11 Inicio’s "Todos" falls back to the default child', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'all');
    create();
    await open('ana');
    expect(pill('Ana')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('@FR-MOB-005.10 from the teacher card, opens on that child with that teacher chosen', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'ana');
    create((h) => {
      h.forChild.set('beto');
      h.toTeacher.set('olga');
    });
    await open('beto');
    expect(pill('Beto')?.getAttribute('aria-pressed')).toBe('true');
    expect(rows().find((r) => r.getAttribute('aria-checked') === 'true')?.textContent).toContain('Olga Docente');
    expect(confirm().textContent?.trim()).toBe('Escribir a Olga Docente');
    confirm().click();
    await settle();
    http.expectOne('/api/v1/communication/direct').flush([]);
    await settle();
    expect(para()).toBe('Olga Docente');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@FR-MOB-005.11 another child loads their recipients once and clears the choice; going back reuses them', async () => {
    create();
    await open();
    rows()[0].click();
    await settle();
    pill('Beto')?.click();
    await settle();
    expect(el.querySelector('[role="status"][aria-busy="true"]')).not.toBeNull();
    teachersFor('beto').flush([teachers[1]]);
    schoolsFor('beto').flush([]);
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Olga Docente');
    expect(confirm().disabled).toBe(true);

    pill('Ana')?.click();
    await settle();
    http.expectNone((r) => r.url.includes('/direct/teachers'));
    expect(rows()).toHaveLength(3);
  });

  it('@FR-MOB-005.12 offers the school only when its inbox has a handler', async () => {
    create();
    await open('ana', []);
    expect(rows().map((r) => r.textContent?.includes('Personal de la escuela'))).toEqual([false, false]);
  });

  it('@FR-COM-006.13 a new teacher conversation is written in the sheet: Para, Atiende, who sees it, the box focused', async () => {
    create();
    await open();
    await write(0);
    expect(fixture.componentInstance.open()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    // The list folded to one line, with Cambiar (a button, 44 points).
    expect(rows()).toHaveLength(0);
    expect(para()).toBe('Tomás Docente');
    expect(el.querySelector('[data-testid="recipient-para"]')?.textContent).toContain('Para');
    expect(el.querySelector('[data-testid="recipient-change"]')?.tagName).toBe('BUTTON');
    expect(el.querySelector('[data-testid="office-hours"]')?.textContent?.trim()).toBe('Atiende Martes 2:00 p. m.');
    expect(el.querySelector('[data-testid="who-sees"]')?.textContent?.trim()).toBe('Solo lo ven tú y Tomás Docente.');
    expect(el.querySelector('label[for]')?.textContent).toContain('Mensaje');
    expect(document.activeElement).toBe(field('body'));
    expect(sendButton().textContent?.trim()).toBe('Enviar');
    expect(sendButton().disabled).toBe(true);
    expect(field('subject')).toBeNull();
  });

  it('@FR-COM-006.13 @BR-COM-006.7 sending creates the conversation, closes the sheet and opens it', async () => {
    create();
    await open();
    await write(0);
    fill('body', '¿Podemos hablar del taller?');
    await settle();
    expect(sendButton().disabled).toBe(false);
    sendButton().click();
    await settle();
    const req = http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'POST');
    expect(req.request.body).toEqual({ teacherUserId: 'tomas', studentId: 'ana', body: '¿Podemos hablar del taller?' });
    req.flush({ id: 'd9' });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd9']);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('@FR-COM-006.13 a teacher with a conversation about that child: the sheet closes and it opens', async () => {
    create();
    await open();
    await write(0, [
      conversation({ id: 'about-beto', student: { id: 'beto', name: 'Beto E2E' } }),
      conversation({ id: 'with-olga', counterpart: { id: 'olga', name: 'Olga Docente' } }),
      conversation({ id: 'inbox', kind: 'SCHOOL_INBOX', counterpart: { id: 'tomas', name: 'x' } }),
      conversation({ id: 'd7' }),
    ]);
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd7']);
    expect(fixture.componentInstance.open()).toBe(false);
    expect(el.querySelector('[data-testid="recipient-para"]')).toBeNull();
  });

  it('@FR-COM-006.13 a note about an assignment skips the check and goes to the box with the note (MOB-003-S08)', async () => {
    create((h) => {
      h.forChild.set('ana');
      h.toTeacher.set('tomas');
      h.about.set('Maqueta del sistema solar');
    });
    await open();
    http.expectNone('/api/v1/communication/direct');
    expect(para()).toBe('Tomás Docente');
    expect(field('body')?.value).toBe('Sobre la tarea «Maqueta del sistema solar»: ');
    expect(navigate).not.toHaveBeenCalled();
    expect(sendButton().disabled).toBe(false);
  });

  it('@BR-MOB-005.1 an assignment note for a teacher who no longer accepts messages says so, with no box', async () => {
    create((h) => {
      h.forChild.set('ana');
      h.toTeacher.set('ghost');
      h.about.set('Maqueta');
    });
    await open();
    expect(el.querySelector('[data-testid="recipient-gone"]')?.textContent).toContain(
      'Este docente no recibe mensajes nuevos de acudientes.',
    );
    expect(field('body')).toBeNull();
    expect(sendButton().disabled).toBe(true);
    (el.querySelector('[data-testid="recipient-change"]') as HTMLButtonElement).click();
    await settle();
    expect(rows()).toHaveLength(3);
  });

  it('@FR-COM-006.13 the school: category pills, Asunto and the message, with what answers', async () => {
    create();
    await open();
    await write(2, null);
    expect(para()).toBe('Personal de la escuela · Colegio E2E');
    expect(el.querySelector('[data-testid="who-sees"]')?.textContent?.trim()).toBe(
      'Te responde el personal de la escuela.',
    );
    const pills = [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Categoría"] button[role="radio"]')];
    expect(pills.map((p) => p.textContent?.trim())).toEqual(['Documentos', 'Pagos']);
    fill('body', '¿Me envían una constancia?');
    await settle();
    expect(sendButton().disabled).toBe(true); // category and subject still missing
    pills[0].click();
    fill('subject', 'Co');
    await settle();
    expect(pills[0].getAttribute('aria-checked')).toBe('true');
    expect(sendButton().disabled).toBe(true); // a subject needs 3 characters
    fill('subject', 'Constancia de estudios');
    await settle();
    sendButton().click();
    await settle();
    const req = http.expectOne('/api/v1/communication/direct/inbox');
    expect(req.request.body).toEqual({
      studentId: 'ana',
      categoryId: 'k-docs',
      subject: 'Constancia de estudios',
      body: '¿Me envían una constancia?',
    });
    req.flush({ id: 'd10' });
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd10']);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('@BR-COM-006.7 @BR-MOB-005.1 a refusal keeps the sheet and the message, with the server’s words above the button', async () => {
    create();
    await open();
    await write(0);
    fill('body', 'Hola');
    await settle();
    sendButton().click();
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'POST')
      .flush(
        { message: 'Este docente no recibe mensajes nuevos de acudientes' },
        { status: 403, statusText: 'Forbidden' },
      );
    await settle();
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Este docente no recibe mensajes nuevos de acudientes');
    expect(alert?.compareDocumentPosition(sendButton()) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(field('body')?.value).toBe('Hola');
    expect(fixture.componentInstance.open()).toBe(true);
    expect(sendButton().disabled).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@BR-COM-006.7 any other failure asks to try again, and sending is blocked while it goes', async () => {
    create();
    await open();
    await write(0);
    fill('body', 'Hola');
    await settle();
    sendButton().click();
    await settle();
    expect(sendButton().disabled).toBe(true);
    sendButton().click();
    http
      .expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'POST')
      .error(new ProgressEvent('error'));
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No se pudo enviar. Intenta de nuevo.');
  });

  it('@FR-MOB-005.16 @BR-COM-006.7 offline, Enviar is off with the reason', async () => {
    create();
    await open();
    await write(0);
    fill('body', 'Hola');
    TestBed.inject(Connectivity).markOffline();
    await settle();
    expect(sendButton().disabled).toBe(true);
    expect(el.querySelector('[data-testid="recipient-offline"]')?.textContent).toContain(
      'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.',
    );
  });

  it('@FR-ACA-003.9 "#" in the message asks for the chosen child', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'beto');
    create();
    await open('beto');
    await write(0);
    expect(await hashRequest()).toEqual({ studentId: 'beto', courseId: null, schoolId: null });
  });

  it('@FR-COM-006.13 Cambiar goes back to the list and keeps what was typed', async () => {
    create();
    await open();
    await write(0);
    fill('body', 'Una idea a medias');
    await settle();
    (el.querySelector('[data-testid="recipient-change"]') as HTMLButtonElement).click();
    await settle();
    expect(rows()).toHaveLength(3);
    expect(rows()[0].getAttribute('aria-checked')).toBe('true');
    expect(confirm().textContent?.trim()).toBe('Escribir a Tomás Docente');
    confirm().click();
    await settle();
    http.expectOne('/api/v1/communication/direct').flush([]);
    await settle();
    expect(field('body')?.value).toBe('Una idea a medias');
  });

  it('@BR-COM-006.4 a draft is kept per recipient and child, restored when picked again, and cleared on send', async () => {
    create();
    await open();
    await write(0);
    fill('body', 'Para Tomás');
    await settle();
    // Cambiar, then another teacher: an empty box.
    (el.querySelector('[data-testid="recipient-change"]') as HTMLButtonElement).click();
    await settle();
    await write(1);
    expect(para()).toBe('Olga Docente');
    expect(field('body')?.value).toBe('');
    fill('body', 'Para Olga');
    await settle();
    // Closing with the sheet's own button keeps it too, and nothing is asked.
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 350)); // the sheet's own closing timer
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(NewMessageDrafts).get('teacher:olga:ana')?.body).toBe('Para Olga');

    // Opened again: Tomás has his, Olga hers; the school's is empty.
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
    await write(0);
    expect(field('body')?.value).toBe('Para Tomás');
    sendButton().click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.method === 'POST').flush({ id: 'd9' });
    await settle();
    expect(TestBed.inject(NewMessageDrafts).get('teacher:tomas:ana')).toBeUndefined();
    expect(TestBed.inject(NewMessageDrafts).get('teacher:olga:ana')?.body).toBe('Para Olga');
  });

  it('@BR-COM-006.4 the school’s draft keeps its category and subject; another child is another draft', async () => {
    create();
    await open();
    await write(2, null);
    fill('body', 'Constancia');
    fill('subject', 'Notas');
    [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Categoría"] button')][1].click();
    await settle();
    (el.querySelector('[data-testid="recipient-change"]') as HTMLButtonElement).click();
    await settle();
    expect(TestBed.inject(NewMessageDrafts).get('school:sch-1:ana')).toEqual({
      body: 'Constancia',
      subject: 'Notas',
      categoryId: 'k-pay',
    });
    rows()[2].click();
    await settle();
    confirm().click();
    await settle();
    expect(field('body')?.value).toBe('Constancia');
    expect(field('subject')?.value).toBe('Notas');
    expect(
      [...el.querySelectorAll('[aria-label="Categoría"] button')].map((b) => b.getAttribute('aria-checked')),
    ).toEqual(['false', 'true']);
    expect(TestBed.inject(NewMessageDrafts).get('school:sch-1:beto')).toBeUndefined();
  });

  it('@FR-MOB-005.15 closing without confirming goes nowhere', async () => {
    create();
    await open();
    rows()[0].click();
    await settle();
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await settle();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opening it again loads afresh', async () => {
    create();
    await open();
    fixture.componentInstance.open.set(false);
    await settle();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush([teachers[0]]);
    schoolsFor('ana').flush([]);
    await settle();
    expect(rows()).toHaveLength(1);
  });

  it('@FR-MOB-005.16 opening it again offline keeps what was loaded', async () => {
    create();
    await open();
    fixture.componentInstance.open.set(false);
    await settle();
    TestBed.inject(Connectivity).markOffline();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').error(new ProgressEvent('error'));
    await settle();
    schoolsFor('ana').error(new ProgressEvent('error'));
    teachersFor('ana').error(new ProgressEvent('error'));
    await settle();
    expect(el.textContent).not.toContain('No se pudieron cargar los destinatarios.');
    expect(rows()).toHaveLength(3);
    expect(el.querySelector('[data-testid="recipient-offline"]')).not.toBeNull();
  });

  it('@FR-MOB-005.16 opening it again online shows what was loaded while it refreshes', async () => {
    create();
    await open();
    fixture.componentInstance.open.set(false);
    await settle();
    fixture.componentInstance.open.set(true);
    await settle();
    expect(rows()).toHaveLength(3);
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
  });

  it('@FR-MOB-005.16 offline it opens from what was saved, with the button off and the reason', async () => {
    create();
    TestBed.inject(Connectivity).markOffline();
    await open();
    rows()[0].click();
    await settle();
    expect(confirm().disabled).toBe(true);
    expect(el.querySelector('[data-testid="recipient-offline"]')?.textContent).toContain(
      'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.',
    );
  });

  it('says so and retries when the teachers do not load', async () => {
    create();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    schoolsFor('ana').flush([]);
    teachersFor('ana').flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(el.textContent).toContain('No se pudieron cargar los destinatarios.');
    const retry = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reintentar'),
    ) as HTMLButtonElement;
    retry.click();
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
  });

  it('says so and retries when the children do not load', async () => {
    create();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(el.textContent).toContain('No se pudieron cargar los destinatarios.');
    (
      [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement
    ).click();
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
  });

  it('@FR-COM-006.1 shows the teacher’s photo, else initials on their colour, and falls back when the photo fails', async () => {
    create();
    await open();
    const [tomas, olga] = rows();
    expect(tomas.querySelector('ui-avatar img')?.getAttribute('src')).toBe('https://cdn.test/tomas.jpg');
    expect(olga.querySelector('ui-avatar img')).toBeNull();
    expect(olga.querySelector('ui-avatar')?.textContent?.trim()).toBe('OD');
    // @FR-COM-006.4: a signed URL that no longer loads leaves the initials, without a broken image.
    tomas.querySelector('ui-avatar img')?.dispatchEvent(new Event('error'));
    await settle();
    expect(tomas.querySelector('ui-avatar img')).toBeNull();
    expect(tomas.querySelector('ui-avatar')?.textContent?.trim()).toBe('TD');
  });

  it('@FR-COM-006.3 shows the school’s crest: its logo, else its initials on its colour, in a square', async () => {
    create();
    await open();
    const school = rows()[2].querySelector('ui-avatar') as HTMLElement;
    expect(school.classList.contains('ui-avatar--square')).toBe(true);
    expect(school.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/logo.png');
    fixture.destroy();
    TestBed.resetTestingModule();
    create();
    await open('ana', [{ ...schools[0], logoUrl: null }]);
    const bare = rows()[2].querySelector('ui-avatar') as HTMLElement;
    expect(bare.querySelector('img')).toBeNull();
    expect(bare.textContent?.trim()).toBe('CE');
  });
});
