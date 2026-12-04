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
    student: { id: 'ana', name: 'Ana E2E' },
    lastMessageAt: '2026-12-01T10:00:00Z',
    lastMessagePreview: 'Buenos días',
    lastFromCounterpart: true,
    unread: 0,
    side: 'PARENT',
    reported: false,
    open: true,
    officeHours: 'Lunes a viernes, 2:00–3:00 p. m.',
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
});
