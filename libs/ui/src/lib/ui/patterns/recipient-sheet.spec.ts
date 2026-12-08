import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  foldText,
  RecipientChild,
  RecipientChoice,
  RecipientPhase,
  RecipientSheet,
  RecipientState,
  SheetRecipient,
  teachesText,
} from './recipient-sheet';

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

const SA = { id: 'sa', name: 'Colegio San Agustín' };
const SOFIA: RecipientChild = { id: 's1', name: 'Sofía Herrera', group: '4.° B', school: SA, colorIndex: 0 };
const MATEO: RecipientChild = { id: 's2', name: 'Mateo Herrera', group: null, school: SA, colorIndex: 1 };
const TOMAS: SheetRecipient = {
  id: 'tomas',
  kind: 'teacher',
  name: 'Tomás Docente',
  homeroomOf: '4.° B',
  courses: ['Matemáticas'],
  officeHours: 'Martes 2:00 p. m.',
};
const OLGA: SheetRecipient = { id: 'olga', kind: 'teacher', name: 'Olga Docente', courses: ['Ciencias'] };
const SCHOOL: SheetRecipient = { id: 'school-sa', kind: 'school', name: 'Colegio San Agustín' };

@Component({
  imports: [RecipientSheet],
  template: `
    <ui-recipient-sheet
      [children]="children()"
      [(child)]="child"
      [recipients]="recipients()"
      [recipient]="preChosen()"
      [state]="state()"
      [offline]="offline()"
      [phase]="phase()"
      [error]="error()"
      [sendDisabled]="sendDisabled()"
      [sending]="sending()"
      [(open)]="open"
      (confirm)="confirmed.push($event)"
      (retry)="retries = retries + 1"
      (changeRecipient)="phase.set('choose')"
      (send)="sent = sent + 1"
    >
      <div uiRecipientMessage data-testid="message-fields"><textarea name="body" aria-label="Mensaje"></textarea></div>
    </ui-recipient-sheet>
  `,
})
class Host {
  children = signal<RecipientChild[]>([SOFIA, MATEO]);
  child = signal('s1');
  recipients = signal<SheetRecipient[]>([TOMAS, OLGA, SCHOOL]);
  preChosen = signal<string | null>(null);
  state = signal<RecipientState>('ready');
  offline = signal(false);
  open = signal(true);
  phase = signal<RecipientPhase>('choose');
  error = signal<string | null>(null);
  sendDisabled = signal(false);
  sending = signal(false);
  confirmed: RecipientChoice[] = [];
  retries = 0;
  sent = 0;
}

function setup(configure?: (host: Host) => void) {
  vi.useFakeTimers();
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  configure?.(fixture.componentInstance);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    fixture.detectChanges();
  };
  const rows = () => [...el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
  const confirm = () => el.querySelector<HTMLButtonElement>('[data-testid="recipient-confirm"]') as HTMLButtonElement;
  return { fixture, el, host: fixture.componentInstance, settle, rows, confirm };
}

afterEach(() => vi.useRealTimers());

const many = (n: number): SheetRecipient[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    kind: 'teacher' as const,
    name: `Docente ${i}`,
    courses: [`Materia ${i}`],
  }));

describe('RecipientSheet', () => {
  it('folds accents and case', () => {
    expect(foldText('Matemáticas')).toBe('matematicas');
    expect(foldText('ÁNGEL Núñez')).toBe('angel nunez');
  });

  it('puts the homeroom first in what a teacher teaches', () => {
    expect(teachesText(TOMAS)).toBe('Consejero/a de 4.° B · Matemáticas');
    expect(teachesText(OLGA)).toBe('Ciencias');
  });

  it("@FR-COM-006.1 @FR-COM-006.3 draws a teacher's photo and the school's logo, else initials; a failed photo shows initials", () => {
    const { el, rows, fixture } = setup((h) =>
      h.recipients.set([
        { ...TOMAS, imageUrl: 'https://cdn.test/tomas.jpg' },
        { ...OLGA, color: 'hsl(10, 70%, 70%)' },
        { ...SCHOOL, logoUrl: 'https://cdn.test/logo.png', primaryColor: '#123456' },
      ]),
    );
    const [tomas, olga, school] = rows();
    expect(tomas.querySelector('ui-avatar img')?.getAttribute('src')).toBe('https://cdn.test/tomas.jpg');
    expect(olga.querySelector('ui-avatar img')).toBeNull();
    expect(olga.querySelector('ui-avatar')?.textContent?.trim()).toBe('OD');
    expect(school.querySelector('ui-avatar')?.classList.contains('ui-avatar--square')).toBe(true);
    expect(school.querySelector('ui-avatar img')?.getAttribute('src')).toBe('https://cdn.test/logo.png');
    tomas.querySelector('ui-avatar img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('button[role="radio"] ui-avatar img[src="https://cdn.test/tomas.jpg"]')).toBeNull();
    expect(rows()[0].querySelector('ui-avatar')?.textContent?.trim()).toBe('TD');
  });

  it('is titled "Nuevo mensaje" and expandable', () => {
    const { el } = setup();
    expect(el.querySelector('h2')?.textContent).toContain('Nuevo mensaje');
    expect(el.querySelector('dialog')?.getAttribute('data-size')).toBe('expandable');
  });

  it("shows Sobre with one pill per child and the chosen child's group and school, only with several", () => {
    const { el, host, fixture } = setup();
    const pills = [...el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    expect(pills.map((p) => p.textContent?.trim())).toEqual(
      ['SH Sofía', 'MH Mateo'].map((t) => expect.stringContaining(t.split(' ')[1])),
    );
    expect(pills[0].getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-testid="recipient-child-detail"]')?.textContent?.trim()).toBe(
      '4.° B · Colegio San Agustín',
    );
    host.child.set('s2');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="recipient-child-detail"]')?.textContent?.trim()).toBe(
      'Sin grupo · Colegio San Agustín',
    );
    TestBed.resetTestingModule();
    const one = setup((h) => h.children.set([SOFIA]));
    expect(one.el.querySelector('button[aria-pressed]')).toBeNull();
    expect(one.el.textContent).not.toContain('Sobre');
  });

  it('a pill asks for that child', () => {
    const { el, host, fixture } = setup();
    (el.querySelectorAll('button[aria-pressed]')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.child()).toBe('s2');
  });

  it('groups teachers under "Docentes de <grupo>" and the school under "Escuela"', () => {
    const { el, rows } = setup();
    const headings = [...el.querySelectorAll('[data-testid="recipient-heading"]')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Docentes de 4.° B', 'Escuela']);
    const all = rows();
    expect(all).toHaveLength(3);
    expect(all[0].textContent).toContain('Consejero/a de 4.° B · Matemáticas');
    expect(all[0].textContent).toContain('Horario de atención: Martes 2:00 p. m.');
    expect(all[1].textContent).not.toContain('Horario');
    expect(all[2].textContent).toContain('Personal de la escuela · Colegio San Agustín');
    expect(all[2].textContent).toContain('Pagos, documentos, horarios, transporte…');
  });

  it('omits Escuela when the school has no inbox, and says "Docentes" for a child without a group', () => {
    const { el, rows } = setup((h) => {
      h.recipients.set([OLGA]);
      h.child.set('s2');
    });
    expect(rows()).toHaveLength(1);
    const headings = [...el.querySelectorAll('[data-testid="recipient-heading"]')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Docentes']);
  });

  it('is a single choice; the button is disabled until one is picked and names them', () => {
    const { rows, confirm, fixture } = setup();
    expect(confirm().disabled).toBe(true);
    expect(confirm().textContent?.trim()).toBe('Escribir');
    rows()[1].click();
    fixture.detectChanges();
    expect(rows().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(confirm().disabled).toBe(false);
    expect(confirm().textContent?.trim()).toBe('Escribir a Olga Docente');
    rows()[2].click();
    fixture.detectChanges();
    expect(rows().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(confirm().textContent?.trim()).toBe('Escribir a la escuela');
  });

  it('confirming emits the child and the recipient and leaves the sheet to the app; closing otherwise emits nothing', async () => {
    const a = setup();
    a.rows()[0].click();
    a.fixture.detectChanges();
    a.confirm().click();
    await a.settle();
    expect(a.host.confirmed).toEqual([{ childId: 's1', recipient: TOMAS }]);
    expect(a.host.open()).toBe(true);
    TestBed.resetTestingModule();
    const b = setup();
    b.rows()[0].click();
    b.fixture.detectChanges();
    (b.el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await b.settle();
    expect(b.host.confirmed).toEqual([]);
    expect(b.host.open()).toBe(false);
  });

  it('starts from the pre-chosen teacher, and forgets a choice when it reopens', async () => {
    const { rows, confirm, host, settle, fixture } = setup((h) => h.preChosen.set('olga'));
    expect(rows()[1].getAttribute('aria-checked')).toBe('true');
    expect(confirm().textContent?.trim()).toBe('Escribir a Olga Docente');
    rows()[0].click();
    fixture.detectChanges();
    host.open.set(false);
    await settle();
    host.open.set(true);
    await settle();
    expect(rows()[0].getAttribute('aria-checked')).toBe('false');
    expect(rows()[1].getAttribute('aria-checked')).toBe('true');
  });

  it('another child clears the choice unless the same person teaches them', () => {
    const { rows, host, fixture, confirm } = setup();
    rows()[0].click(); // Tomás
    fixture.detectChanges();
    host.recipients.set([{ ...OLGA }, SCHOOL]);
    fixture.detectChanges();
    expect(rows().every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(confirm().disabled).toBe(true);

    rows()[0].click(); // Olga
    fixture.detectChanges();
    host.recipients.set([{ ...OLGA, courses: ['Ciencias 1.°'] }, TOMAS, SCHOOL]);
    fixture.detectChanges();
    expect(confirm().textContent?.trim()).toBe('Escribir a Olga Docente');
  });

  it("keeps the choice while the new child's list loads, then resolves it", () => {
    const { rows, host, fixture, confirm } = setup();
    rows()[1].click(); // Olga
    fixture.detectChanges();
    host.state.set('loading');
    host.recipients.set([]);
    fixture.detectChanges();
    expect(confirm().disabled).toBe(true);
    host.recipients.set([OLGA, SCHOOL]);
    host.state.set('ready');
    fixture.detectChanges();
    expect(confirm().textContent?.trim()).toBe('Escribir a Olga Docente');
  });

  it('shows the search only with more than eight recipients, filtering by name or course ignoring accents', () => {
    const few = setup((h) => h.recipients.set(many(8)));
    expect(few.el.querySelector('[data-testid="recipient-search"]')).toBeNull();
    TestBed.resetTestingModule();
    const { el, rows, fixture } = setup((h) =>
      h.recipients.set([...many(8), { id: 'x', kind: 'teacher', name: 'Ángela Núñez', courses: ['Educación física'] }]),
    );
    const search = el.querySelector('[data-testid="recipient-search"]') as HTMLInputElement;
    expect(search.getAttribute('placeholder')).toBe('Buscar docente o materia');
    const type = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    type('ANGELA');
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining('Ángela Núñez')]);
    type('educacion');
    expect(rows()).toHaveLength(1);
    type('materia 3');
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Docente 3');
    type('zzz');
    expect(rows()).toHaveLength(0);
    expect(el.querySelector('[data-testid="recipient-none"]')?.textContent).toContain('Sin resultados para «zzz».');
    type('');
    expect(rows()).toHaveLength(9);
  });

  it('keeps a choice that the search hides', () => {
    const { el, rows, fixture, confirm } = setup((h) => h.recipients.set(many(9)));
    rows()[0].click();
    fixture.detectChanges();
    const search = el.querySelector('[data-testid="recipient-search"]') as HTMLInputElement;
    search.value = 'Docente 5';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
    expect(confirm().textContent?.trim()).toBe('Escribir a Docente 0');
  });

  it('offline: the button is disabled with the reason, even with a choice', () => {
    const { el, rows, confirm, host, fixture } = setup((h) => h.offline.set(true));
    rows()[0].click();
    fixture.detectChanges();
    expect(confirm().disabled).toBe(true);
    expect(el.querySelector('[data-testid="recipient-offline"]')?.textContent).toContain(
      'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.',
    );
    host.offline.set(false);
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);
    expect(el.querySelector('[data-testid="recipient-offline"]')).toBeNull();
  });

  it('shows skeleton rows while loading, and "Reintentar" on error', () => {
    const loading = setup((h) => {
      h.state.set('loading');
      h.recipients.set([]);
    });
    expect(loading.el.querySelectorAll('[data-testid="recipient-skeleton"]')).toHaveLength(4);
    expect(loading.rows()).toHaveLength(0);
    expect(loading.confirm().disabled).toBe(true);
    TestBed.resetTestingModule();
    const failed = setup((h) => {
      h.state.set('error');
      h.recipients.set([]);
    });
    const retry = [...failed.el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reintentar'),
    ) as HTMLButtonElement;
    retry.click();
    expect(failed.host.retries).toBe(1);
  });

  it('says there is nobody to write to when the list is empty', () => {
    const { el, confirm } = setup((h) => h.recipients.set([]));
    expect(el.querySelector('[data-testid="recipient-empty"]')?.textContent).toContain(
      'Por ahora no hay docentes ni personal de la escuela a quien escribir sobre este hijo.',
    );
    expect(confirm().disabled).toBe(true);
  });

  describe('write phase (COM-006 FR .13)', () => {
    const para = (el: HTMLElement) => el.querySelector('[data-testid="recipient-para"]');
    const send = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('[data-testid="recipient-send"]') as HTMLButtonElement;

    function write(configure?: (host: Host) => void) {
      return setup((h) => {
        h.preChosen.set('tomas');
        h.phase.set('write');
        configure?.(h);
      });
    }

    it('@FR-COM-006.13 folds the list to "Para · avatar nombre · Cambiar" and shows the app\'s message fields', () => {
      const { el, rows, confirm } = write();
      expect(rows()).toHaveLength(0);
      expect(el.querySelector('button[aria-pressed]')).toBeNull();
      expect(confirm()).toBeNull();
      expect(para(el)?.textContent).toContain('Para');
      expect(el.querySelector('[data-testid="recipient-para-name"]')?.textContent?.trim()).toBe('Tomás Docente');
      expect(para(el)?.querySelector('ui-avatar')?.textContent?.trim()).toBe('TD');
      expect(el.querySelector('[data-testid="message-fields"] textarea')).not.toBeNull();
    });

    it('@FR-COM-006.13 the school is a square crest named "Personal de la escuela · …"', () => {
      const { el } = setup((h) => {
        h.preChosen.set('school-sa');
        h.phase.set('write');
      });
      expect(para(el)?.querySelector('ui-avatar')?.classList.contains('ui-avatar--square')).toBe(true);
      expect(el.querySelector('[data-testid="recipient-para-name"]')?.textContent?.trim()).toBe(
        'Personal de la escuela · Colegio San Agustín',
      );
    });

    it('@FR-COM-006.13 the footer is Enviar, disabled until the message is valid, and emits send', () => {
      const { el, host, fixture } = write((h) => h.sendDisabled.set(true));
      expect(send(el).textContent?.trim()).toBe('Enviar');
      expect(send(el).disabled).toBe(true);
      host.sendDisabled.set(false);
      fixture.detectChanges();
      send(el).click();
      expect(host.sent).toBe(1);
    });

    it('@BR-COM-006.7 busy sending: Enviar is disabled and cannot send twice', () => {
      const { el, host } = write((h) => h.sending.set(true));
      expect(send(el).disabled).toBe(true);
      expect(send(el).getAttribute('aria-busy')).toBe('true');
      send(el).click();
      expect(host.sent).toBe(0);
    });

    it('@BR-COM-006.7 shows the error as an alert above the button, and none in the choose phase', () => {
      const { el, host, fixture } = write((h) => h.error.set('No se pudo enviar. Intenta de nuevo.'));
      const alert = el.querySelector('[data-testid="recipient-error"]');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(alert?.textContent).toContain('No se pudo enviar. Intenta de nuevo.');
      host.phase.set('choose');
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="recipient-error"]')).toBeNull();
    });

    it('@FR-MOB-005.16 offline: Enviar is disabled with the reason', () => {
      const { el } = write((h) => h.offline.set(true));
      expect(send(el).disabled).toBe(true);
      expect(el.querySelector('[data-testid="recipient-offline"]')?.textContent).toContain(
        'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.',
      );
    });

    it('@FR-COM-006.13 Cambiar goes back to the list with the choice kept, and the typed text survives', () => {
      const { el, host, fixture, rows, confirm } = write();
      const box = el.querySelector('textarea') as HTMLTextAreaElement;
      box.value = 'Hola profe';
      (el.querySelector('[data-testid="recipient-change"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(host.phase()).toBe('choose');
      expect(rows()).toHaveLength(3);
      expect(rows()[0].getAttribute('aria-checked')).toBe('true');
      expect(confirm().textContent?.trim()).toBe('Escribir a Tomás Docente');
      host.phase.set('write');
      fixture.detectChanges();
      expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Hola profe');
    });
  });
});
