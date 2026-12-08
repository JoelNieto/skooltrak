import { DirectConversationDetail } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Connectivity } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { DirectView } from './direct-view';

const URL = '/api/v1/communication/direct/d1';

function conversation(overrides: Partial<DirectConversationDetail> = {}): DirectConversationDetail {
  return {
    id: 'd1',
    kind: 'TEACHER',
    organizationId: 'org-a',
    counterpart: { id: 't', name: 'Tomás Docente' },
    subject: null,
    inboxStatus: null,
    category: null,
    school: null,
    student: { id: 'ana', name: 'Ana E2E', group: null, imageUrl: null, color: null },
    lastMessageAt: '2026-12-01T10:00:00Z',
    lastMessagePreview: 'Buenos días',
    lastFromCounterpart: true,
    unread: 0,
    counterpartLabel: null,
    side: 'PARENT',
    reported: false,
    open: true,
    officeHours: 'Lunes a viernes, 2:00–3:00 p. m.',
    startedBy: 'COUNTERPART',
    startedAt: '2026-12-01T09:00:00Z',
    messageCount: 1,
    studentCourses: [],
    messages: [
      { id: 'm1', body: 'Buenos días', mine: false, sender: { id: 't', name: 'Tomás Docente' }, createdAt: '2026-12-01T10:00:00Z', readByCounterpart: false },
    ],
    ...overrides,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-003-S03: replying in a direct conversation (FR-MOB-003.6, BR-MOB-003.9). */
describe('DirectView (MOB-003-S03)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<DirectView>;
  const haptics = { light: vi.fn(), success: vi.fn(), error: vi.fn(), selection: vi.fn() };
  beforeEach(() => Object.values(haptics).forEach((f) => f.mockClear()));

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  async function open(c: DirectConversationDetail): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [DirectView],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Unread, useValue: { refresh: vi.fn().mockResolvedValue(undefined) } },
        { provide: MySchools, useValue: { schools: signal([]) } },
        { provide: Haptics, useValue: haptics },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DirectView);
    fixture.componentRef.setInput('id', 'd1');
    await settle();
    http.expectOne(URL).flush(c);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function write(el: HTMLElement, text: string): Promise<void> {
    const field = el.querySelector<HTMLTextAreaElement>('mob-composer textarea');
    if (!field) throw new Error('no composer');
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLFormElement>('mob-composer form')?.dispatchEvent(new Event('submit'));
    await settle();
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

  const bubbles = (el: HTMLElement) => [...el.querySelectorAll('[data-message] .bubble')].map((b) => b.textContent?.trim());

  afterEach(() => http.verify());

  it('@FR-MOB-003.6 sends a message, shows it last as hers and empties the box', async () => {
    const el = await open(conversation());
    expect(el.textContent).toContain('Horario de atención: Lunes a viernes, 2:00–3:00 p. m.');

    await write(el, 'Gracias, lo revisamos hoy.');
    const req = http.expectOne(`${URL}/messages`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ body: 'Gracias, lo revisamos hoy.' });
    req.flush({ id: 'm2', createdAt: '2026-12-03T09:00:00Z' });
    await settle();

    expect(bubbles(el).at(-1)).toContain('Gracias, lo revisamos hoy.');
    expect(el.querySelector<HTMLTextAreaElement>('mob-composer textarea')?.value).toBe('');
    // FR-MOB-001.21: a light success tap once it is sent.
    expect(haptics.success).toHaveBeenCalledTimes(1);
    expect(haptics.error).not.toHaveBeenCalled();
  });

  it('@BR-MOB-003.9 a failed send keeps the text and asks to try again; the retry sends it', async () => {
    const el = await open(conversation());
    await write(el, 'Gracias');
    http.expectOne(`${URL}/messages`).flush({}, { status: 0, statusText: 'Unknown Error' });
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No se pudo enviar. Intenta de nuevo.');
    expect(el.querySelector<HTMLTextAreaElement>('mob-composer textarea')?.value).toBe('Gracias');
    expect(bubbles(el)).toHaveLength(1);
    // FR-MOB-001.21: an error tap, with the message shown today.
    expect(haptics.error).toHaveBeenCalledTimes(1);
    expect(haptics.success).not.toHaveBeenCalled();

    el.querySelector<HTMLFormElement>('mob-composer form')?.dispatchEvent(new Event('submit'));
    await settle();
    http.expectOne(`${URL}/messages`).flush({ id: 'm2', createdAt: '2026-12-03T09:00:00Z' });
    await settle();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(bubbles(el)).toHaveLength(2);
  });

  it('@BR-MOB-003.9 a conversation closed meanwhile says so in the server’s words and drops the box', async () => {
    const el = await open(conversation());
    await write(el, 'Hola');
    http.expectOne(`${URL}/messages`).flush({ message: 'Esta conversación está cerrada' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    http.expectOne(URL).flush(conversation({ open: false }));
    await settle();

    expect(el.querySelector('mob-composer')).toBeNull();
    expect(el.querySelector('[data-testid="conversation-closed"]')?.textContent).toContain('Esta conversación está cerrada');
  });

  it('@FR-MOB-003.11 offline, the box is read-only and says why', async () => {
    const el = await open(conversation());
    TestBed.inject(Connectivity).markOffline();
    await settle();
    expect(el.querySelector<HTMLTextAreaElement>('mob-composer textarea')?.readOnly).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('mob-composer button[type="submit"]')?.disabled).toBe(true);
    expect(el.querySelector('[data-testid="offline-note"]')?.textContent).toContain('Sin conexión');
    TestBed.inject(Connectivity).markOnline();
  });

  it('a closed conversation is readable, without a box', async () => {
    const el = await open(conversation({ open: false }));
    expect(bubbles(el)).toHaveLength(1);
    expect(el.querySelector('mob-composer')).toBeNull();
    expect(el.querySelector('[data-testid="conversation-closed"]')).not.toBeNull();
  });

  it('a school conversation shows its status and asks to write to the school', async () => {
    const el = await open(
      conversation({ kind: 'SCHOOL_INBOX', counterpart: { id: 'school-staff', name: 'Personal de la escuela' }, subject: 'Constancia', inboxStatus: 'RECEIVED', officeHours: null }),
    );
    expect(el.querySelector('[data-testid="inbox-status"]')?.textContent?.trim()).toBe('Recibido');
    expect(el.querySelector('mob-composer textarea')?.getAttribute('placeholder')).toBe('Escribe a la escuela…');
  });

  describe('avatars (COM-006 FR .1-.4)', () => {
    const tomas = { id: 't', name: 'Tomás Docente', imageUrl: 'https://cdn.test/tomas.jpg', color: 'hsl(210, 70%, 70%)' };
    const msg = (id: string, mine: boolean, at: string, sender: object | null = mine ? null : tomas) =>
      ({ id, body: `Mensaje ${id}`, mine, sender, createdAt: at, readByCounterpart: false }) as never;
    const sofia = { id: 'st1', name: 'Sofía Herrera', group: '6.° A', imageUrl: null, color: null };

    it('@FR-COM-006.1 the bar shows the counterpart’s photo, else initials on their colour', async () => {
      const el = await open(conversation({ counterpart: tomas }));
      expect(el.querySelector('mob-thread-bar mob-row-avatar img')?.getAttribute('src')).toBe('https://cdn.test/tomas.jpg');
      TestBed.resetTestingModule();
      const bare = await open(conversation({ counterpart: { id: 't', name: 'Tomás Docente', imageUrl: null, color: 'hsl(10, 70%, 70%)' } }));
      expect(bare.querySelector('mob-thread-bar mob-row-avatar img')).toBeNull();
      expect(bare.querySelector('mob-thread-bar mob-row-avatar')?.textContent?.trim()).toBe('TD');
      expect(bare.querySelector<HTMLElement>('mob-thread-bar mob-row-avatar .face')?.style.getPropertyValue('--face-bg')).toMatch(/^var\(--color-course-/);
    });

    it('@FR-COM-006.4 the bar falls back to initials when the photo no longer loads', async () => {
      const el = await open(conversation({ counterpart: tomas }));
      el.querySelector('mob-thread-bar mob-row-avatar img')?.dispatchEvent(new Event('error'));
      await settle();
      expect(el.querySelector('mob-thread-bar mob-row-avatar img')).toBeNull();
      expect(el.querySelector('mob-thread-bar mob-row-avatar')?.textContent?.trim()).toBe('TD');
    });

    it('@FR-COM-006.2 the bar says "Sobre {student} · {group}", without the group when there is none', async () => {
      const el = await open(conversation({ student: sofia }));
      expect(el.querySelector('mob-thread-bar .sub')?.textContent).toContain('Sobre Sofía Herrera · 6.° A');
      TestBed.resetTestingModule();
      const bare = await open(conversation({ student: { ...sofia, group: null } }));
      expect(bare.querySelector('mob-thread-bar .sub')?.textContent).toContain('Sobre Sofía Herrera');
      expect(bare.querySelector('mob-thread-bar .sub')?.textContent).not.toContain('6.° A');
    });

    it('@FR-COM-006.14 the bar says "Sobre {student} · {label}" when the counterpart has a label', async () => {
      const el = await open(conversation({ student: sofia, counterpartLabel: 'Consejero/a de 6.° A, Ciencias' }));
      expect(el.querySelector('mob-thread-bar .sub')?.textContent?.trim()).toBe('Sobre Sofía Herrera · Consejero/a de 6.° A, Ciencias');
      expect(el.querySelector('mob-thread-bar mob-row-avatar')).not.toBeNull();
    });

    it('@FR-COM-006.14 the school inbox keeps its subject and the category is not repeated in the line', async () => {
      const el = await open(
        conversation({
          kind: 'SCHOOL_INBOX',
          subject: 'Constancia de estudios',
          counterpartLabel: 'Documentos',
          counterpart: { id: 'school-staff', name: 'Personal de la escuela', imageUrl: null, color: null },
          student: sofia,
        }),
      );
      expect(el.querySelector('mob-thread-bar .sub')?.textContent).toContain('Constancia de estudios · Sobre Sofía Herrera · 6.° A');
      expect(el.querySelector('mob-thread-bar .sub')?.textContent).not.toContain('Documentos');
    });

    it('@FR-COM-006.3 a parent’s inbox conversation shows the school’s crest in the bar and on the other side’s messages', async () => {
      const el = await open(
        conversation({
          kind: 'SCHOOL_INBOX',
          counterpart: { id: 'school-staff', name: 'Personal de la escuela', imageUrl: null, color: null },
          school: { id: 's1', name: 'Colegio Norte', logoUrl: 'https://cdn.test/logo.png', primaryColor: '#123456' },
          messages: [msg('m1', false, '2026-12-01T10:00:00Z', { id: 'school-staff', name: 'Personal de la escuela' })],
        }),
      );
      expect(el.querySelector('mob-thread-bar mob-school-crest img')?.getAttribute('src')).toBe('https://cdn.test/logo.png');
      expect(el.querySelector('[data-testid="thread-avatar"] mob-school-crest')).not.toBeNull();
      expect(el.querySelector('[data-testid="thread-sender"]')?.textContent?.trim()).toBe('Personal de la escuela');
    });

    it('@FR-COM-006.1 the first message of each run of the other side carries the avatar and name; her own none', async () => {
      const el = await open(
        conversation({
          messages: [
            msg('m1', false, '2026-12-01T10:00:00Z'),
            msg('m2', false, '2026-12-01T10:01:00Z'),
            msg('m3', true, '2026-12-01T10:02:00Z'),
            msg('m4', false, '2026-12-01T10:03:00Z'),
          ],
        }),
      );
      const rows = [...el.querySelectorAll('[data-message]')];
      expect(rows.map((r) => !!r.querySelector('[data-testid="thread-avatar"]'))).toEqual([true, false, false, true]);
      expect(rows.map((r) => r.querySelector('[data-testid="thread-sender"]')?.textContent?.trim() ?? null)).toEqual(['Tomás Docente', null, null, 'Tomás Docente']);
      // Later messages of the run keep the avatar's place, hers do not have one.
      expect(rows.map((r) => !!r.querySelector('.lead'))).toEqual([true, true, false, true]);
      expect(rows[0].querySelector('[data-testid="thread-avatar"] img')?.getAttribute('src')).toBe('https://cdn.test/tomas.jpg');
    });

    it('@FR-COM-006.1 a run starts again after a day separator', async () => {
      const el = await open(conversation({ messages: [msg('m1', false, '2026-12-01T10:00:00Z'), msg('m2', false, '2026-12-02T10:00:00Z')] }));
      expect([...el.querySelectorAll('[data-message]')].map((r) => !!r.querySelector('[data-testid="thread-avatar"]'))).toEqual([true, true]);
    });
  });

  describe('mention chips (ACA-003-S04)', () => {
    const FULL = {
      key: 'MAT7-12',
      assignmentId: 'A1',
      title: 'Guía 4: fracciones',
      courseName: 'Matemáticas 7°',
      courseId: 'C1',
      studentId: 'ana',
    };
    const withMention = (mention: object) =>
      conversation({
        messages: [
          { id: 'm1', body: 'Revisen MAT7-12 antes del viernes', mine: false, sender: { id: 't', name: 'Tomás Docente' }, createdAt: '2026-12-01T10:00:00Z', readByCounterpart: false, mentions: [mention] } as never,
        ],
      });
    const chips = (el: HTMLElement) => [...el.querySelectorAll<HTMLAnchorElement>('[data-message] a')];

    it('@FR-ACA-003.7 shows the key as a chip that opens the child’s assignment page', async () => {
      const el = await open(withMention(FULL));
      const [chip] = chips(el);
      expect(chips(el)).toHaveLength(1);
      expect(chip.textContent?.trim()).toBe('MAT7-12 · Guía 4: fracciones');
      expect(chip.getAttribute('href')).toBe('/courses/ana/C1/assignments/A1');
      expect(chip.classList.contains('tap')).toBe(true);
      expect(el.querySelector('[data-message] .bubble')?.textContent?.trim()).toBe('Revisen MAT7-12 · Guía 4: fracciones antes del viernes');
      // The bubble keeps its paragraph, with the line breaks as written.
      expect(el.querySelectorAll('[data-message] .bubble p')).toHaveLength(1);
    });

    it('@FR-ACA-003.7 keeps plain text without details, or without the child to open it for', async () => {
      for (const mention of [{ key: 'MAT7-12' }, { ...FULL, studentId: undefined }, { ...FULL, courseId: undefined }]) {
        TestBed.resetTestingModule();
        const el = await open(withMention(mention));
        expect(chips(el)).toHaveLength(0);
        expect(el.querySelector('[data-message] .bubble')?.textContent?.trim()).toBe('Revisen MAT7-12 antes del viernes');
        http.verify();
      }
    });

    it('@FR-ACA-003.7 renders a message from before mentions existed (no field at all) as text', async () => {
      const el = await open(conversation());
      expect(chips(el)).toHaveLength(0);
      expect(bubbles(el)).toEqual(['Buenos días']);
    });

    it('@FR-ACA-003.7 shows a sent message with a key as text, then swaps in the server’s with the chip', async () => {
      const el = await open(conversation());
      await write(el, 'Sobre MAT7-12, gracias');
      http.expectOne(`${URL}/messages`).flush({ id: 'm2', createdAt: '2026-12-03T09:00:00Z' });
      await settle();
      // Right away: plain, in place, as hers.
      expect(bubbles(el).at(-1)).toBe('Sobre MAT7-12, gracias');
      expect(chips(el)).toHaveLength(0);

      // The conversation is read again; the server's message carries what this reader may open.
      const reread = conversation();
      reread.messages.push({
        id: 'm2',
        body: 'Sobre MAT7-12, gracias',
        mine: true,
        sender: null,
        createdAt: '2026-12-03T09:00:00Z',
        readByCounterpart: false,
        mentions: [FULL],
      } as never);
      http.expectOne(URL).flush(reread);
      await settle();
      expect(chips(el)).toHaveLength(1);
      expect(bubbles(el)).toHaveLength(2);
      expect(bubbles(el).at(-1)).toBe('Sobre MAT7-12 · Guía 4: fracciones, gracias');
      expect(chips(el)[0].getAttribute('href')).toBe('/courses/ana/C1/assignments/A1');
    });

    it('does not read the conversation again after a message without a key', async () => {
      const el = await open(conversation());
      await write(el, 'Gracias, lo revisamos hoy.');
      http.expectOne(`${URL}/messages`).flush({ id: 'm2', createdAt: '2026-12-03T09:00:00Z' });
      await settle();
      http.expectNone(URL);
      expect(bubbles(el)).toHaveLength(2);
    });
  });

  describe('Detalles (COM-006 FR .14, BR .4, .6)', () => {
    const bar = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('mob-thread-bar [data-testid="details-open"]');

    it('the bar is a button with aria-haspopup, aria-expanded and aria-controls that opens the sheet', async () => {
      const el = await open(conversation({ counterpartLabel: 'Matemáticas' }));
      const button = bar(el);
      expect(button).not.toBeNull();
      expect(button?.getAttribute('aria-haspopup')).toBe('dialog');
      expect(button?.getAttribute('aria-expanded')).toBe('false');
      expect(button?.getAttribute('aria-controls')).toBe('direct-details');
      expect(el.querySelector('#direct-details')).not.toBeNull();
      // The title is still the page's heading, and the button names whom it is about.
      expect(el.querySelector('mob-thread-bar h1')?.textContent?.trim()).toBe('Tomás Docente');
      expect(button?.getAttribute('aria-label')).toBe('Detalles de Tomás Docente');
      expect(el.querySelector('dialog[open]')).toBeNull();

      button?.click();
      await settle();
      expect(bar(el)?.getAttribute('aria-expanded')).toBe('true');
      const dialog = el.querySelector('dialog[open]');
      expect(dialog?.textContent).toContain('Detalles');
      expect(dialog?.querySelector('[data-testid="details-name"]')?.textContent?.trim()).toBe('Tomás Docente');
      expect(dialog?.querySelector('[data-testid="counterpart-label"]')?.textContent?.trim()).toBe('Matemáticas');
    });

    it('Listo closes the sheet and the bar is collapsed again, with no request', async () => {
      const el = await open(conversation());
      bar(el)?.click();
      await settle();
      el.querySelector<HTMLButtonElement>('[data-testid="details-done"]')?.click();
      await settle();
      expect(bar(el)?.getAttribute('aria-expanded')).toBe('false');
      await new Promise((resolve) => setTimeout(resolve, 350));
      expect(el.querySelector('dialog[open]')).toBeNull();
    });

    it('a report sent from the sheet marks the conversation as reported, without reading it again', async () => {
      const el = await open(conversation());
      bar(el)?.click();
      await settle();
      el.querySelector<HTMLButtonElement>('[data-testid="report-open"]')?.click();
      await settle();
      el.querySelector<HTMLButtonElement>('ui-option-row button[role="radio"]')?.click();
      await settle();
      el.querySelector<HTMLButtonElement>('[data-testid="report-send"]')?.click();
      await settle();
      const req = http.expectOne(`${URL}/report`);
      expect(req.request.body).toEqual({ reason: 'Lenguaje inapropiado' });
      req.flush({});
      await settle();
      http.expectNone(URL);
      expect(el.querySelector('[data-testid="details-reported"]')?.textContent).toContain('Reportada');
      expect(el.querySelector('[data-testid="report-open"]')).toBeNull();
    });

    it('a conversation that is already reported shows Reportada from the start', async () => {
      const el = await open(conversation({ reported: true }));
      bar(el)?.click();
      await settle();
      expect(el.querySelector('[data-testid="details-reported"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="report-open"]')).toBeNull();
    });
  });

  it('@FR-ACA-003.9 "#" in the box asks for the conversation’s child', async () => {
    const el = await open(conversation());
    expect(await hashRequest(el, 'mob-composer textarea', http)).toEqual({ studentId: 'ana', courseId: null, schoolId: null });
  });
});
