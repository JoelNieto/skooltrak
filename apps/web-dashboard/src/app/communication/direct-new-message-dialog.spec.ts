import { DirectConversationDetail, DirectInboxSchool, DirectRecipient, DirectTeacher } from '@/shared';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { CommunicationApi } from './communication-api';
import { DirectNewMessageDialog, NewMessageDrafts } from './direct-new-message-dialog';

const CHILDREN = '/api/v1/home/parent/children';

const SOFIA = { studentId: 'st-1', name: 'Sofía Herrera' };
const MATEO = { studentId: 'st-2', name: 'Mateo Herrera' };

const tomas: DirectTeacher = {
  userId: 'u-tomas',
  name: 'Tomás Rivas',
  courses: ['Ciencias', 'Matemáticas'],
  homeroomOf: '6.° A',
  officeHours: 'Martes 2:00 p. m.',
  imageUrl: null,
  color: 'hsl(210, 70%, 70%)',
};
const olga: DirectTeacher = {
  userId: 'u-olga',
  name: 'Olga Núñez',
  courses: ['Español'],
  homeroomOf: null,
  officeHours: null,
  imageUrl: null,
  color: null,
};
const school: DirectInboxSchool = {
  id: 'S1',
  name: 'Colegio San Agustín',
  logoUrl: null,
  primaryColor: '#0000ff',
  categories: [
    { id: 'K1', name: 'Pagos' },
    { id: 'K2', name: 'Documentos' },
    { id: 'K3', name: 'Otros' },
  ],
};

const guardian = (id: string, name: string) => ({ id, name, imageUrl: null, color: null });
const recipient = (n: number): DirectRecipient => ({
  student: { id: `st-${n}`, name: `Beto E2E ${n}`, group: '7.° E2E', imageUrl: null, color: null },
  parents: [guardian(`u-g${n}a`, `Marta Herrera ${n}`), guardian(`u-g${n}b`, `Pablo Herrera ${n}`)],
});

const started = (id: string) => ({ id }) as DirectConversationDetail;

@Component({
  imports: [DirectNewMessageDialog],
  template: `
    <button id="opener" type="button" (click)="open.set(true)">Nuevo mensaje</button>
    <app-direct-new-message [role]="role()" [drafts]="drafts" [(open)]="open" (sent)="sentIds.push($event)" />
  `,
})
class Host {
  role = signal<'parent' | 'staff'>('parent');
  open = signal(false);
  drafts: NewMessageDrafts = new Map();
  sentIds: string[] = [];
}

/** The text a screen reader reads: avatars are decorative (aria-hidden). */
const label = (node: Element) =>
  [...node.querySelectorAll('ui-avatar')]
    .reduce((text, a) => text.replace(a.textContent ?? '', ''), node.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('DirectNewMessageDialog (COM-006-S05)', () => {
  let fixture: ComponentFixture<Host>;
  let http: HttpTestingController;
  let el: HTMLElement;
  let hasMentions = false;
  const api = {
    directTeachers: vi.fn(),
    inboxSchools: vi.fn(),
    recipients: vi.fn(),
    startTeacherDirect: vi.fn(),
    startInbox: vi.fn(),
    startDirect: vi.fn(),
  };

  // jsdom has no modal <dialog>: a stand-in with the same open / close contract.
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
  beforeEach(() => {
    hasMentions = false;
    Object.values(api).forEach((fn) => fn.mockReset());
    api.directTeachers.mockResolvedValue([tomas, olga]);
    api.inboxSchools.mockResolvedValue([school]);
    api.recipients.mockResolvedValue([recipient(1), recipient(2)]);
    api.startTeacherDirect.mockResolvedValue(started('D-t'));
    api.startInbox.mockResolvedValue(started('D-s'));
    api.startDirect.mockResolvedValue(started('D-g'));
  });
  afterEach(() => TestBed.resetTestingModule());

  async function render(role: 'parent' | 'staff', children = [SOFIA, MATEO]) {
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: api },
        { provide: Auth, useValue: { hasPermission: () => hasMentions } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.role.set(role);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    return { host: fixture.componentInstance, children };
  }

  async function settle(ms = 0) {
    await wait(ms);
    fixture.detectChanges();
    await wait();
    fixture.detectChanges();
    await wait();
    fixture.detectChanges();
  }

  /** Presses the opener and answers the children request. */
  async function open(children: { studentId: string; name: string }[] | null = [SOFIA, MATEO]) {
    const opener = el.querySelector<HTMLButtonElement>('#opener') as HTMLButtonElement;
    opener.focus();
    opener.click();
    fixture.detectChanges();
    if (children) http.expectOne(CHILDREN).flush({ defaultStudentId: children[0]?.studentId ?? null, children });
    await settle(children ? 0 : 300);
  }

  async function close(how: 'cancel' | 'escape' | 'x' | 'backdrop') {
    const dialog = el.querySelector('dialog') as HTMLDialogElement;
    if (how === 'cancel') [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cancelar')?.click();
    if (how === 'x') (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    if (how === 'escape') dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    if (how === 'backdrop') dialog.click();
    fixture.detectChanges();
    await settle(350);
  }

  const radios = (scope: ParentNode = el) => [...scope.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
  const radio = (name: RegExp | string) =>
    radios().find((r) =>
      typeof name === 'string'
        ? (r.textContent ?? '').replace(/\s+/g, ' ').includes(name)
        : name.test((r.textContent ?? '').replace(/\s+/g, ' ')),
    ) as HTMLButtonElement;
  const headers = () => [...el.querySelectorAll<HTMLButtonElement>('ui-step-disclosure > button')];
  const header = (title: string) => headers().find((h) => h.textContent?.includes(title)) as HTMLButtonElement;
  const field = (label: string) =>
    el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`) as HTMLInputElement;
  const send = () => el.querySelector<HTMLButtonElement>('[data-testid=new-message-send]') as HTMLButtonElement;
  const note = () => el.querySelector('[data-testid=new-message-note]')?.textContent?.trim();
  const click = async (target: HTMLElement) => {
    target.click();
    fixture.detectChanges();
    await settle();
  };
  const type = async (target: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    target.value = value;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await settle();
  };
  const pickChild = async (name: string) =>
    click(
      [...el.querySelectorAll<HTMLButtonElement>('[role=group][aria-label=Acudido] button')].find((b) =>
        b.textContent?.includes(name),
      ) as HTMLButtonElement,
    );

  describe('the parent', () => {
    it('opens as a wide dialog named Nuevo mensaje, with the first step open when there are several children @FR-COM-006.10', async () => {
      await render('parent');
      await open();
      const dialog = el.querySelector('dialog') as HTMLDialogElement;
      expect(dialog.open).toBe(true);
      expect(dialog.getAttribute('data-width')).toBe('wide');
      expect(el.querySelector('h2')?.textContent).toContain('Nuevo mensaje');
      expect(el.querySelector('[data-testid=parent-new-message]')).not.toBeNull();
      expect(
        headers().map((h) => [
          h.textContent?.replace(/\s+/g, ' ').trim().replace(/^\d /, ''),
          h.getAttribute('aria-expanded'),
          h.disabled,
        ]),
      ).toEqual([
        ['¿Sobre quién?', 'true', false],
        ['¿A quién?', 'false', true],
        ['Mensaje', 'false', true],
      ]);
      const pills = [...el.querySelectorAll<HTMLButtonElement>('[role=group][aria-label=Acudido] button')];
      expect(pills.map(label)).toEqual(['Sofía Herrera', 'Mateo Herrera']);
      expect(pills.every((p) => p.querySelector('ui-avatar'))).toBe(true);
      expect(pills.map((p) => p.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    });

    it('folds the child step with its summary and opens the recipients of that child @FR-COM-006.10', async () => {
      await render('parent');
      await open();
      await pickChild('Mateo');
      expect(api.directTeachers).toHaveBeenCalledWith('st-2');
      expect(header('¿Sobre quién?').getAttribute('aria-label')).toBe('¿Sobre quién?: Mateo Herrera. Cambiar');
      expect(header('¿A quién?').getAttribute('aria-expanded')).toBe('true');
      expect(header('Mensaje').disabled).toBe(true);
    });

    it('has no first step with one child @FR-COM-006.10', async () => {
      await render('parent');
      await open([SOFIA]);
      expect(el.querySelector('[role=group][aria-label=Acudido]')).toBeNull();
      expect(headers().map((h) => h.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
      expect(header('¿A quién?').textContent).toContain('1');
      expect(api.directTeachers).toHaveBeenCalledWith('st-1');
    });

    it('lists the school and the teachers as radios, with the avatar, the courses and the office hours @FR-COM-006.10', async () => {
      await render('parent');
      await open([SOFIA]);
      const groups = [...el.querySelectorAll('[role=radiogroup]')].map(
        (g) =>
          g.getAttribute('aria-labelledby') &&
          el.querySelector(`#${g.getAttribute('aria-labelledby')}`)?.textContent?.trim(),
      );
      expect(groups).toEqual(['Escuela', 'Docentes de 6.° A']);
      const crest = radio('Personal de la escuela · Colegio San Agustín');
      expect(crest.textContent).toContain('Pagos, documentos, horarios, transporte…');
      expect(crest.querySelector('ui-avatar')?.getAttribute('style') ?? '').toContain('44px');
      const t = radio('Tomás Rivas');
      expect(t.textContent?.replace(/\s+/g, ' ')).toContain('Consejero/a de 6.° A · Ciencias · Matemáticas');
      expect(t.textContent).toContain('Atiende: Martes 2:00 p. m.');
      expect(t.querySelector('ui-avatar')).not.toBeNull();
      expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
    });

    it('a teacher folds the step with their name and opens the message, focused; Enviar waits for text @FR-COM-006.10', async () => {
      await render('parent');
      await open([SOFIA]);
      expect(send().disabled).toBe(true);
      await click(radio('Tomás Rivas'));
      expect(radio('Tomás Rivas').getAttribute('aria-checked')).toBe('true');
      expect(header('¿A quién?').getAttribute('aria-label')).toBe('¿A quién?: Tomás Rivas. Cambiar');
      expect(header('Mensaje').getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(field('Mensaje'));
      expect(el.querySelector('[data-testid=new-message-hours]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Atiende Martes 2:00 p. m.',
      );
      expect(el.querySelector('[role=radiogroup][aria-labelledby=new-message-category]')).toBeNull();
      expect(el.querySelector('[aria-label=Asunto]')).toBeNull();
      expect(note()).toBe('Si ya hablaste con este docente sobre Sofía Herrera, se abre esa conversación.');
      expect(send().disabled).toBe(true);
      await type(field('Mensaje'), '  Hola profe ');
      expect(send().disabled).toBe(false);
    });

    it('the school asks for a category (pills with radio semantics, in order) and a subject @FR-COM-006.10', async () => {
      await render('parent');
      await open([SOFIA]);
      await click(radio('Personal de la escuela'));
      expect(note()).toBe('Te responde el personal de la escuela, sin nombre propio.');
      const pills = [...el.querySelectorAll<HTMLButtonElement>('#new-message-category ~ [role=radiogroup] button')];
      expect(pills.map((p) => [p.textContent?.trim(), p.getAttribute('role'), p.getAttribute('aria-checked')])).toEqual(
        [
          ['Pagos', 'radio', 'false'],
          ['Documentos', 'radio', 'false'],
          ['Otros', 'radio', 'false'],
        ],
      );
      expect(pills.some((p) => p.hasAttribute('aria-pressed'))).toBe(false);
      expect(el.querySelector('[data-testid=new-message-hours]')).toBeNull();

      await type(field('Mensaje'), 'Necesito un certificado');
      await type(field('Asunto'), 'Cert');
      expect(send().disabled).toBe(true); // no category yet
      await click(pills[1]);
      expect(pills.map((p) => p.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
      expect(send().disabled).toBe(false);
      await type(field('Asunto'), 'Ce');
      expect(send().disabled).toBe(true); // subject under 3 characters
      await type(field('Asunto'), 'Certificado de notas');
      expect(send().disabled).toBe(false);
      await type(field('Mensaje'), '   ');
      expect(send().disabled).toBe(true);
    });

    it('shows the mention hint under the message when the caller may mention assignments', async () => {
      hasMentions = true;
      await render('parent');
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      expect(el.textContent).toContain('Escribe # para mencionar una asignación');
    });

    it('starts the conversation with the teacher, closes, reports its id and clears the draft @FR-COM-006.10 @FR-COM-006.11', async () => {
      const { host } = await render('parent');
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), ' ¿Puede entregar el lunes? ');
      await click(send());
      await settle(350);
      expect(api.startTeacherDirect).toHaveBeenCalledWith('u-tomas', 'st-1', '¿Puede entregar el lunes?');
      expect(host.sentIds).toEqual(['D-t']);
      expect(host.open()).toBe(false);
      expect((el.querySelector('dialog') as HTMLDialogElement).open).toBe(false);
      expect(host.drafts.size).toBe(0);
    });

    it('starts an inbox conversation with the category, the subject and the body', async () => {
      const { host } = await render('parent');
      await open([SOFIA]);
      await click(radio('Personal de la escuela'));
      await click(el.querySelectorAll<HTMLButtonElement>('#new-message-category ~ [role=radiogroup] button')[2]);
      await type(field('Asunto'), ' Certificado ');
      await type(field('Mensaje'), 'Hola');
      await click(send());
      await settle(350);
      expect(api.startInbox).toHaveBeenCalledWith('st-1', 'K3', 'Certificado', 'Hola');
      expect(host.sentIds).toEqual(['D-s']);
    });

    it('keeps the dialog open and shows the error when sending fails, and keeps what was typed @FR-COM-006.10', async () => {
      const { host } = await render('parent');
      await open([SOFIA]);
      api.startTeacherDirect.mockRejectedValue(
        new HttpErrorResponse({ status: 400, error: { message: 'El docente ya no recibe mensajes' } }),
      );
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), 'Hola');
      await click(send());
      await settle(350);
      expect(host.sentIds).toEqual([]);
      expect(host.open()).toBe(true);
      expect(el.querySelector('[data-testid=new-message-error]')?.textContent).toContain(
        'El docente ya no recibe mensajes',
      );
      expect(field('Mensaje').value).toBe('Hola');
      expect(send().disabled).toBe(false);
    });

    it('Cambiar reopens the recipient step and the message step stays reachable @FR-COM-006.10', async () => {
      await render('parent');
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await click(header('¿A quién?'));
      expect(header('¿A quién?').getAttribute('aria-expanded')).toBe('true');
      expect(header('Mensaje').disabled).toBe(false);
      expect(header('Mensaje').getAttribute('aria-expanded')).toBe('false');
      await click(header('Mensaje'));
      expect(header('Mensaje').getAttribute('aria-expanded')).toBe('true');
    });
  });

  describe('drafts (Q1, BR .1–.4)', () => {
    it('keeps what was typed when closing, and restores it when the same recipient is chosen again, with no prompt @FR-COM-006.10', async () => {
      const { host } = await render('parent');
      await open([SOFIA]);
      await click(radio('Personal de la escuela'));
      await click(el.querySelectorAll<HTMLButtonElement>('#new-message-category ~ [role=radiogroup] button')[1]);
      await type(field('Asunto'), 'Certificado');
      await type(field('Mensaje'), 'Necesito un certificado de notas');
      await close('escape');
      expect(host.open()).toBe(false);
      expect(el.querySelector('[role=alertdialog]')).toBeNull();
      expect([...host.drafts.keys()]).toEqual(['school:S1:st-1']);

      await open([SOFIA]);
      expect(field('Mensaje')?.value ?? '').toBe('');
      await click(radio('Personal de la escuela'));
      expect(field('Mensaje').value).toBe('Necesito un certificado de notas');
      expect(field('Asunto').value).toBe('Certificado');
      expect(
        el.querySelectorAll('#new-message-category ~ [role=radiogroup] button')[1].getAttribute('aria-checked'),
      ).toBe('true');
      expect(send().disabled).toBe(false);
    });

    it('keeps each recipient its own draft, also when changing the choice inside one dialog', async () => {
      const { host } = await render('parent');
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), 'Para Tomás');
      await click(header('¿A quién?'));
      await click(radio('Olga Núñez'));
      expect(field('Mensaje').value).toBe('');
      await type(field('Mensaje'), 'Para Olga');
      await close('cancel');
      expect([...host.drafts.entries()].map(([k, d]) => [k, d.body])).toEqual([
        ['teacher:u-tomas:st-1', 'Para Tomás'],
        ['teacher:u-olga:st-1', 'Para Olga'],
      ]);
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      expect(field('Mensaje').value).toBe('Para Tomás');
    });

    it('leaves no draft when nothing was typed, and drops it when the text is erased', async () => {
      const { host } = await render('parent');
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await close('x');
      expect(host.drafts.size).toBe(0);
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), 'Hola');
      await close('backdrop');
      expect(host.drafts.size).toBe(1);
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), '');
      await close('cancel');
      expect(host.drafts.size).toBe(0);
    });

    it('keys a draft by the child too: the same teacher about another child starts empty', async () => {
      const { host } = await render('parent');
      await open();
      await pickChild('Sofía');
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), 'Sobre Sofía');
      await click(header('¿Sobre quién?'));
      await pickChild('Mateo');
      await click(radio('Tomás Rivas'));
      expect(field('Mensaje').value).toBe('');
      expect([...host.drafts.keys()]).toEqual(['teacher:u-tomas:st-1']);
    });

    it('clears the draft of a recipient once the message is sent, and keeps the others @FR-COM-006.10', async () => {
      const { host } = await render('parent');
      host.drafts.set('teacher:u-olga:st-1', { body: 'Para Olga', subject: '', categoryId: '' });
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await type(field('Mensaje'), 'Hola');
      await click(send());
      await settle(350);
      expect([...host.drafts.keys()]).toEqual(['teacher:u-olga:st-1']);
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      expect(field('Mensaje').value).toBe('');
    });
  });

  describe('staff', () => {
    it('searches students and guardians, picks a guardian and writes the first message @FR-COM-006.10', async () => {
      const { host } = await render('staff');
      await open(null);
      expect(el.querySelector('[data-testid=staff-new-message]')).not.toBeNull();
      expect(el.querySelector('[data-testid=parent-new-message]')).toBeNull();
      expect(headers().map((h) => h.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
      expect(api.recipients).toHaveBeenCalledWith('');
      const items = [...el.querySelectorAll('li')];
      expect(items).toHaveLength(2);
      expect(items[0].textContent?.replace(/\s+/g, ' ')).toContain('Beto E2E 1 · 7.° E2E');
      expect(radios(items[0]).map(label)).toEqual(['Marta Herrera 1', 'Pablo Herrera 1']);
      expect(items[0].querySelectorAll('ui-avatar')).toHaveLength(3);

      await type(field('Buscar estudiante o acudiente'), 'Beto');
      await wait(300);
      expect(api.recipients).toHaveBeenLastCalledWith('Beto');

      await click(radios(el.querySelectorAll('li')[1])[1]);
      expect(header('¿A quién?').getAttribute('aria-label')).toBe('¿A quién?: Pablo Herrera 2 · Beto E2E 2. Cambiar');
      expect(header('Mensaje').getAttribute('aria-expanded')).toBe('true');
      expect(note()).toBe('Si ya hablaste con este acudiente sobre Beto E2E 2, se abre esa conversación.');
      expect(send().disabled).toBe(true);
      await type(field('Mensaje'), 'Beto entregó un trabajo excelente.');
      await click(send());
      await settle(350);
      expect(api.startDirect).toHaveBeenCalledWith('u-g2b', 'st-2', 'Beto entregó un trabajo excelente.');
      expect(host.sentIds).toEqual(['D-g']);
      expect(host.open()).toBe(false);
    });

    it('restores a draft per guardian and student @FR-COM-006.10', async () => {
      const { host } = await render('staff');
      await open(null);
      await click(radios(el.querySelectorAll('li')[0])[0]);
      await type(field('Mensaje'), 'Primer borrador');
      await close('escape');
      expect([...host.drafts.keys()]).toEqual(['guardian:u-g1a:st-1']);
      await open(null);
      await click(radios(el.querySelectorAll('li')[0])[1]);
      expect(field('Mensaje').value).toBe('');
      await click(header('¿A quién?'));
      await click(radios(el.querySelectorAll('li')[0])[0]);
      expect(field('Mensaje').value).toBe('Primer borrador');
    });

    it('says when nothing matches', async () => {
      api.recipients.mockResolvedValue([]);
      await render('staff');
      await open(null);
      expect(el.textContent).toContain('No hay acudientes con cuenta que coincidan.');
    });
  });

  describe('closing and focus (FR .11)', () => {
    it.each(['x', 'cancel', 'escape', 'backdrop'] as const)(
      'closes with %s and returns focus to the button that opened it',
      async (how) => {
        const { host } = await render('parent');
        await open([SOFIA]);
        const opener = el.querySelector('#opener') as HTMLButtonElement;
        opener.blur();
        await close(how);
        expect(host.open()).toBe(false);
        expect((el.querySelector('dialog') as HTMLDialogElement).open).toBe(false);
        expect(document.activeElement).toBe(opener);
      },
    );

    it('starts fresh each time it opens', async () => {
      await render('parent');
      await open([SOFIA]);
      await click(radio('Tomás Rivas'));
      await close('cancel');
      await open([SOFIA]);
      expect(header('¿A quién?').getAttribute('aria-expanded')).toBe('true');
      expect(radios().every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
      expect(send().disabled).toBe(true);
    });
  });
});
