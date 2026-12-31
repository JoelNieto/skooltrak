import { Toast } from '#/ui';
import { InboxConversationDetail, InboxEvent } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import { inboxEn } from './i18n/inbox.en';
import { inboxEs } from './i18n/inbox.es';
import { INBOX_TEXTS } from './i18n/inbox.texts';
import Inbox, { eventText } from './inbox';

const API = '/api/v1/communication/inbox';
const SPANISH = differing(inboxEs, inboxEn);

const ana = { id: 'a', name: 'Ana', imageUrl: null, color: null };
const luis = { id: 'l', name: 'Luis', imageUrl: null, color: null };
const marta = { id: 'p', name: 'Marta', imageUrl: null, color: null };
const event = (over: Partial<InboxEvent>): InboxEvent => ({
  id: 'e',
  type: 'ASSIGNED',
  actor: ana,
  assignee: luis,
  category: null,
  createdAt: '2026-12-01T10:00:00Z',
  ...over,
});

const conversation = (over: Partial<InboxConversationDetail> = {}): InboxConversationDetail => ({
  id: 'I1',
  school: { id: 's1', name: 'Liceo' },
  parent: marta,
  student: { id: 'st', name: 'Sofía' },
  subject: 'Certificado',
  lastMessageAt: '2026-12-01T10:00:00Z',
  lastMessagePreview: 'Buenos días',
  awaitingAnswer: true,
  unread: 2,
  assignee: null,
  category: null,
  status: 'OPEN',
  resolvedAt: null,
  resolvedBy: null,
  messages: [{ id: 'm', body: 'Buenos días', sender: marta, fromParent: true, mine: false, createdAt: '2026-12-01T10:00:00Z' }],
  history: [],
  canTake: true,
  canReassign: true,
  canResolve: true,
  canReopen: false,
  canChangeCategory: true,
  ...over,
});

const schools = [
  { id: 's1', name: 'Liceo' },
  { id: 's2', name: 'Colegio' },
];

describe('School inbox in English and Spanish (LOC-001-S12)', () => {
  let fixture: ComponentFixture<Inbox>;
  const showSuccess = vi.fn();
  const showError = vi.fn();

  beforeAll(() => {
    Element.prototype.scrollTo = vi.fn() as never;
  });
  beforeEach(() => {
    showSuccess.mockReset();
    showError.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { hasPermission: () => false, user: () => ({ userId: 'me' }) } },
        { provide: Toast, useValue: { showSuccess, showError } },
      ],
    });
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const click = (label: string) => {
    const button = [...element().querySelectorAll('button')].find((b) => b.textContent?.replace(/\s+/g, ' ').trim() === label);
    expect(button, label).toBeDefined();
    button?.click();
  };
  const answers = (c = conversation()) => ({
    [API]: [c],
    [`${API}/schools`]: schools,
    [`${API}/I1`]: c,
    [`${API}/categories`]: [{ id: 'k', name: 'Pagos', active: true }],
    [`${API}/handlers`]: [{ userId: 'l', name: 'Luis' }],
  });

  async function render(served: Record<string, unknown>, id?: string) {
    fixture = TestBed.createComponent(Inbox);
    if (id) fixture.componentRef.setInput('id', id);
    await serve(fixture, served);
  }

  it('writes every line of the history, in both languages @FR-LOC-001.7', async () => {
    const t = TestBed.inject(I18n).area(INBOX_TEXTS);
    const events = [
      event({ type: 'RESOLVED' }),
      event({ type: 'RESOLVED', actor: null }),
      event({ type: 'REOPENED', actor: marta }),
      event({ type: 'REOPENED' }),
      event({ type: 'REOPENED', actor: null }),
      event({ type: 'UNASSIGNED' }),
      event({ type: 'UNASSIGNED', assignee: null }),
      event({ type: 'CATEGORY_CHANGED', category: { id: 'k', name: 'Pagos' } }),
      event({ type: 'CATEGORY_CHANGED', actor: null }),
      event({ actor: null }),
      event({ actor: null, assignee: null }),
      event({ assignee: ana }),
      event({}),
      event({ assignee: null }),
    ];
    const lines = () => events.map((e) => eventText(e, t, marta.id));
    expect(lines()).toEqual([
      'Ana marcó la conversación como resuelta',
      'Alguien marcó la conversación como resuelta',
      'Marta escribió de nuevo y la conversación se reabrió',
      'Ana reabrió la conversación',
      'Alguien reabrió la conversación',
      'Luis dejó de atender la bandeja; la conversación quedó sin asignar',
      'alguien dejó de atender la bandeja; la conversación quedó sin asignar',
      'Ana cambió la categoría a Pagos',
      'Alguien cambió la categoría a —',
      'Asignada automáticamente por categoría a Luis',
      'Asignada automáticamente por categoría a alguien',
      'Ana tomó la conversación',
      'Ana asignó la conversación a Luis',
      'Ana asignó la conversación a alguien',
    ]);
    await speakEnglish();
    expect(lines()).toEqual([
      'Ana marked the conversation as resolved',
      'Someone marked the conversation as resolved',
      'Marta wrote again and the conversation reopened',
      'Ana reopened the conversation',
      'Someone reopened the conversation',
      'Luis stopped attending the inbox; the conversation is now unassigned',
      'Someone stopped attending the inbox; the conversation is now unassigned',
      'Ana changed the category to Pagos',
      'Someone changed the category to —',
      'Automatically assigned to Luis by category',
      'Automatically assigned to someone by category',
      'Ana took the conversation',
      'Ana assigned the conversation to Luis',
      'Ana assigned the conversation to someone',
    ]);
  });

  it('reads in Spanish, then in English while open, keeping the draft @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await render(answers(), 'I1');
    shows('Bandeja de la escuela', 'Todas', 'Asignadas a mí', 'Todas las escuelas', 'Sin asignar', '2 sin leer', 'Por responder');
    shows('Sobre Sofía', 'Sin categoría', 'Cambiar categoría…', 'Reasignar a…', 'Marcar como resuelta', 'El acudiente verá tu respuesta como «Personal de la escuela».');
    fixture.componentInstance.replyDraft.set('A medias');
    await speakEnglish();
    await serve(fixture, {});
    shows('School inbox', 'All', 'Assigned to me', 'All schools', 'Unassigned', '2 unread', 'To answer');
    shows('About Sofía', 'No category', 'Change category…', 'Reassign to…', 'Mark as resolved', 'The guardian will see your reply as “School staff”.');
    shows('Certificado', 'Buenos días');
    expect(fixture.componentInstance.replyDraft()).toBe('A medias');
    inEnglish();
  });

  it('reads a resolved, categorised conversation in English', async () => {
    await speakEnglish();
    const c = conversation({
      status: 'RESOLVED',
      resolvedBy: ana,
      assignee: luis,
      category: { id: 'k2', name: 'Otros' },
      canTake: false,
      canResolve: false,
      canReopen: true,
      unread: 0,
      history: [event({ type: 'RESOLVED' })],
    });
    await render({ ...answers(c), [`${API}/schools`]: [schools[0]], [`${API}/categories`]: [{ id: 'k', name: 'Pagos', active: false }] }, 'I1');
    shows('Resolved by Ana', 'Assigned to Luis', 'Reopen', 'Pagos (inactive)', 'All categories', 'Ana marked the conversation as resolved');
    inEnglish();
  });

  it('writes the empty inbox', async () => {
    await speakEnglish();
    await render({ [API]: [], [`${API}/schools`]: [] });
    shows('No messages in the inbox.', 'Choose a conversation', 'General questions from guardians arrive here.');
    inEnglish();
  });

  it('confirms in English, and shows a refusal as the API says it @FR-LOC-001.9', async () => {
    await speakEnglish();
    await render(answers(), 'I1');
    click('Take');
    await serve(fixture, { ...answers(), [`${API}/I1/assign`]: {} });
    expect(showSuccess).toHaveBeenCalledWith('Conversation taken');
    click('Mark as resolved');
    await serve(fixture, { ...answers(), [`${API}/I1/resolve`]: new Failure(409, { message: 'Someone else already took this conversation' }) });
    expect(showError).toHaveBeenCalledWith('Someone else already took this conversation');
  });

  it("keeps a refused reply's reason, then our own text after a switch", async () => {
    await speakEnglish();
    await render(answers(), 'I1');
    const sent = fixture.componentInstance.send('Hi');
    TestBed.inject(HttpTestingController)
      .expectOne(`${API}/I1/messages`)
      .flush({ message: 'This conversation is closed' }, { status: 403, statusText: 'Forbidden' });
    await sent;
    expect(fixture.componentInstance.sendError()).toBe('This conversation is closed');
    TestBed.inject(I18n).activate('es');
    expect(fixture.componentInstance.sendError()).toBe('Algo salió mal. Inténtalo de nuevo.');
  });

  it('says the list could not be loaded, and retries', async () => {
    await speakEnglish();
    await render({ [API]: new Failure(), [`${API}/schools`]: [] });
    shows('Couldn’t load the conversations', 'Try again');
    expect(screen()).not.toContain('No messages in the inbox.');
    inEnglish();
    click('Try again');
    await serve(fixture, answers());
    shows('Certificado');
  });

  it('keeps the rows, the conversation and the draft when a poll fails', async () => {
    await speakEnglish();
    await render(answers(), 'I1');
    const inbox = fixture.componentInstance;
    inbox.replyDraft.set('Halfway');
    inbox.list.reload();
    inbox.conversation.reload();
    await serve(fixture, { [API]: new Failure(), [`${API}/I1`]: new Failure() });
    shows('Certificado', 'About Sofía');
    expect(screen()).not.toContain('Couldn’t load');
    expect(element().querySelector('lib-composer')).not.toBeNull();
    expect(inbox.replyDraft()).toBe('Halfway');
  });

  it('never shows the rows of one filter as another’s', async () => {
    await speakEnglish();
    await render(answers());
    click('Resolved');
    fixture.detectChanges();
    expect(screen()).not.toContain('Certificado');
    expect(screen()).not.toContain('No messages in the inbox.');
    await serve(fixture, { [API]: new Failure() });
    shows('Couldn’t load the conversations', 'Try again');
    expect(screen()).not.toContain('Certificado');
  });

  it('drops a conversation the API now refuses', async () => {
    await speakEnglish();
    await render(answers(), 'I1');
    fixture.componentInstance.conversation.reload();
    await serve(fixture, { ...answers(), [`${API}/I1`]: new Failure(403) });
    shows('Conversation not available');
    expect(screen()).not.toContain('About Sofía');
  });

  it.each([
    [404, 'Conversation not available'],
    [500, 'Couldn’t load the conversation'],
  ])('says the conversation could not be opened (%i), and retries', async (status, title) => {
    await speakEnglish();
    await render({ ...answers(), [`${API}/I1`]: new Failure(status) }, 'I1');
    shows(title, 'Try again');
    inEnglish();
    click('Try again');
    await serve(fixture, answers());
    shows('About Sofía');
  });

  it('still lists the inbox when the schools cannot be loaded', async () => {
    await render({ ...answers(), [`${API}/schools`]: new Failure() });
    shows('Certificado');
  });
});
