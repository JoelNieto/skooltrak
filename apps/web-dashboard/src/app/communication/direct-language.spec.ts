import { Toast } from '#/ui';
import { DirectConversationDetail, DirectReport, DirectReview, SCHOOL_STAFF } from '@/shared';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import Direct from './direct';
import { DirectNewMessageDialog } from './direct-new-message-dialog';
import { DirectPreferencesDialog } from './direct-preferences-dialog';
import { DirectReportDialog } from './direct-report-dialog';
import DirectReports from './direct-reports';
import { directEn } from './i18n/direct.en';
import { directEs } from './i18n/direct.es';
import { DIRECT_TEXTS } from './i18n/direct.texts';
import { storedReasonText } from './report-reasons';

const API = '/api/v1/communication/direct';
const CHILDREN = '/api/v1/home/parent/children';
const SPANISH = differing(directEs, directEn);

const teacher = { id: 'u-t', name: 'Tomás Rivas', imageUrl: null, color: null };
const parent = { id: 'u-p', name: 'Marta Herrera', imageUrl: null, color: null };
const student = { id: 'st-1', name: 'Sofía Herrera', group: '6.° A', imageUrl: null, color: null };
const school = { id: 'S1', name: 'Colegio San Agustín', logoUrl: null, primaryColor: '#0000ff' };

const conversation = (over: Partial<DirectConversationDetail> = {}): DirectConversationDetail => ({
  id: 'D1',
  kind: 'TEACHER',
  organizationId: 'org',
  counterpart: parent,
  subject: null,
  inboxStatus: null,
  category: null,
  school: null,
  student,
  lastMessageAt: '2026-12-01T10:00:00Z',
  lastMessagePreview: 'Hola',
  lastFromCounterpart: true,
  unread: 0,
  counterpartLabel: 'Acudiente · Colegio San Agustín',
  side: 'STAFF',
  reported: false,
  open: true,
  officeHours: null,
  startedBy: 'ME',
  startedAt: '2026-11-30T15:00:00Z',
  messageCount: 12,
  studentCourses: ['Ciencias'],
  messages: [{ id: 'm', body: 'Hola profe', mine: false, sender: parent, createdAt: '2026-12-01T10:00:00Z', readByCounterpart: false, mentions: [] }],
  ...over,
});

const report = (over: Partial<DirectReport> = {}): DirectReport => ({
  id: 'r1',
  conversationId: 'D1',
  staff: { id: SCHOOL_STAFF.id, name: 'Personal de la escuela · Liceo' },
  parent,
  student: { id: 'st-1', name: 'Sofía Herrera' },
  reportedBy: parent,
  reason: 'Acoso o amenazas: me escribe de noche',
  createdAt: '2026-12-01T10:00:00Z',
  resolvedAt: null,
  resolvedBy: null,
  resolution: null,
  ...over,
});

const tomas = { userId: 'u-t', name: 'Tomás Rivas', courses: ['Ciencias'], homeroomOf: '6.° A', officeHours: 'Lunes 3 pm', imageUrl: null, color: null };
const inbox = { ...school, categories: [{ id: 'k', name: 'Pagos' }] };
const oneChild = { defaultStudentId: 'st-1', children: [{ studentId: 'st-1', name: 'Sofía Herrera' }] };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Direct messages in English and Spanish (LOC-001-S12)', () => {
  let fixture: ComponentFixture<unknown>;
  let role: 'TEACHER' | 'PARENT';
  const auth = {
    hasPermission: () => false,
    isParent: () => role === 'PARENT',
    isStudent: () => false,
    isTeacher: () => role === 'TEACHER',
    user: () => ({ id: 'me', userId: 'me' }),
  };
  const showSuccess = vi.fn();
  const showError = vi.fn();
  const matchMedia = window.matchMedia;

  beforeAll(() => {
    Element.prototype.scrollTo = vi.fn() as never;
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
    role = 'TEACHER';
    localStorage.clear();
    showSuccess.mockReset();
    showError.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: auth },
        { provide: Toast, useValue: { showSuccess, showError } },
      ],
    });
  });
  afterEach(() => {
    window.matchMedia = matchMedia;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) => element().querySelector<T>(selector) as T;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const buttons = () => [...element().querySelectorAll('button')];
  const click = (label: string) => {
    const button = buttons().find((b) => b.textContent?.replace(/\s+/g, ' ').trim() === label);
    expect(button, label).toBeDefined();
    button?.click();
  };
  const type = (selector: string, value: string) => {
    const field = q<HTMLInputElement>(selector);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  /** A window this wide, for the `min-width` queries. */
  const width = (px: number) => {
    window.matchMedia = ((query: string) => ({
      matches: px >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  };

  /** Renders and leaves what it asks for unanswered. */
  function ask(component: Type<unknown>, inputs: Record<string, unknown>) {
    const created = TestBed.createComponent(component);
    fixture = created;
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    created.detectChanges();
    TestBed.tick();
  }

  async function render(component: Type<unknown>, answers: Record<string, unknown>, inputs: Record<string, unknown> = {}) {
    const created = TestBed.createComponent(component);
    fixture = created;
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }

  const page = (c: DirectConversationDetail) => ({ [API]: [c], [`${API}/D1`]: c });

  describe('the page', () => {
    it('reads in Spanish, then in English while open, keeping the draft and asking the API again @FR-LOC-001.7', async () => {
      width(1400);
      const before = conversation();
      await render(Direct, page(before), { id: 'D1' });
      shows('Mensajes directos', 'Todas · 1', 'Por responder · 1', 'Sobre Sofía Herrera · 6.° A', 'Detalles');
      shows('Iniciada por ti el 30 nov 2026', '12 mensajes', 'Tus cursos con Sofía Herrera: Ciencias', 'Reportar conversación');
      (fixture.componentInstance as Direct).replyDraft.set('A medias');

      await speakEnglish();
      fixture.detectChanges();
      TestBed.tick();
      // What is on screen stays while the API is asked again.
      expect(element().querySelector('lib-thread-scroll-pane')).not.toBeNull();
      expect(element().querySelector('[data-testid=direct-list-skeleton]')).toBeNull();
      const after = conversation({ counterpartLabel: 'Guardian · Colegio San Agustín' });
      await serve(fixture, page(after));
      shows('Direct messages', 'All · 1', 'To answer · 1', 'About Sofía Herrera · 6.° A', 'Details', 'Guardian · Colegio San Agustín');
      shows('Started by you on Nov 30, 2026', '12 messages', 'Your courses with Sofía Herrera: Ciencias', 'Report conversation');
      shows('Hola profe', 'Marta Herrera');
      expect((fixture.componentInstance as Direct).replyDraft()).toBe('A medias');
      inEnglish();
    });

    it('keeps the list, the open conversation and the draft when a poll fails', async () => {
      width(1400);
      await speakEnglish();
      await render(Direct, page(conversation()), { id: 'D1' });
      const direct = fixture.componentInstance as Direct;
      direct.replyDraft.set('Halfway');
      direct.list.reload();
      direct.conversation.reload();
      await serve(fixture, { [API]: new Failure(), [`${API}/D1`]: new Failure() });
      shows('Marta Herrera', 'Hola profe');
      expect(screen()).not.toContain('Couldn’t load');
      expect(element().querySelector('lib-composer')).not.toBeNull();
      expect(direct.replyDraft()).toBe('Halfway');
    });

    it('asks again in the new language once a request in flight settles', async () => {
      width(1400);
      ask(Direct, { id: 'D1' });
      await speakEnglish();
      fixture.detectChanges();
      TestBed.tick();
      // The first requests are still unanswered: they were asked for in Spanish.
      const after = conversation({ counterpartLabel: 'Guardian · Colegio San Agustín' });
      const http = TestBed.inject(HttpTestingController);
      for (const request of http.match(() => true)) {
        if (request.cancelled) continue;
        expect(request.request.headers.get('Accept-Language')).toBe('es');
        request.flush(request.request.url === API ? [conversation()] : conversation());
      }
      await serve(fixture, page(after));
      shows('Guardian · Colegio San Agustín');
    });

    it('writes one message and who else started it @FR-LOC-001.7', async () => {
      width(1400);
      await speakEnglish();
      await render(Direct, page(conversation({ messageCount: 1, startedBy: 'COUNTERPART' })), { id: 'D1' });
      shows('1 message', 'Started by Marta Herrera on Nov 30, 2026');
      expect(screen()).not.toContain('1 messages');
      inEnglish();
    });

    it("follows the school staff's name on an inbox conversation, told apart by id", async () => {
      width(1400);
      role = 'PARENT';
      await speakEnglish();
      const c = conversation({
        kind: 'SCHOOL_INBOX',
        side: 'PARENT',
        counterpart: { ...SCHOOL_STAFF, name: 'School staff' },
        school,
        inboxStatus: 'IN_PROGRESS',
        startedBy: 'COUNTERPART',
      });
      await render(Direct, page(c), { id: 'D1' });
      shows('Colegio San Agustín', 'In progress', 'Started by the school on');
      inEnglish();
    });

    it.each([
      [{ kind: 'SCHOOL_INBOX', side: 'PARENT', school }, 'you no longer have active children at Colegio San Agustín.'],
      [{ side: 'PARENT', counterpart: teacher }, 'Tomás Rivas no longer teaches Sofía Herrera.'],
      [{}, 'you no longer teach Sofía Herrera.'],
    ] as Partial<DirectConversationDetail>[][] | [Partial<DirectConversationDetail>, string][])(
      'says why a conversation is closed %#',
      async (over, sentence) => {
        await speakEnglish();
        await render(Direct, page(conversation({ ...(over as object), open: false })), { id: 'D1' });
        shows(`This conversation is closed: ${sentence as string}`);
        inEnglish();
      },
    );

    it('writes the empty list and a search without matches', async () => {
      await speakEnglish();
      await render(Direct, { [API]: [] });
      shows('No conversations yet.', 'Choose a conversation', 'Or start a new one with a guardian.', 'New message');
      inEnglish();
      (fixture.componentInstance as Direct).search.set('zzz');
      fixture.detectChanges();
      shows('No conversation matches “zzz”');
    });

    it('says the conversations could not be loaded, and retries', async () => {
      await speakEnglish();
      await render(Direct, { [API]: new Failure() });
      shows('Couldn’t load the conversations', 'Try again');
      inEnglish();
      click('Try again');
      await serve(fixture, { [API]: [conversation()] });
      shows('Marta Herrera');
    });

    it.each([
      [404, 'Conversation not available'],
      [500, 'Couldn’t load the conversation'],
    ])('says the conversation could not be opened (%i), and retries', async (status, title) => {
      await speakEnglish();
      await render(Direct, { [API]: [], [`${API}/D1`]: new Failure(status) }, { id: 'D1' });
      shows(title, 'Try again');
      inEnglish();
      click('Try again');
      await serve(fixture, page(conversation()));
      shows('Hola profe');
    });

    it('returns focus to the sheet’s close button after a report in English', async () => {
      width(800);
      await speakEnglish();
      const answers = { ...page(conversation()), [`${API}/D1/report`]: {} };
      await render(Direct, answers, { id: 'D1' });
      q('[data-testid=details-toggle]').click();
      await serve(fixture, answers);
      q('[data-testid=report-open]').click();
      await serve(fixture, answers);
      [...element().querySelectorAll<HTMLButtonElement>('app-direct-report ui-option-row button')][0].click();
      fixture.detectChanges();
      q('[data-testid=report-send]').click();
      await serve(fixture, { ...page(conversation({ reported: true })), [`${API}/D1/report`]: {} });
      await sleep(400);
      fixture.detectChanges();
      expect(showSuccess).toHaveBeenCalledWith('Conversation reported');
      const close = document.activeElement as HTMLElement;
      expect(close.hasAttribute('data-sheet-close')).toBe(true);
      expect(close.closest('dialog')?.querySelector('[data-testid=details-sheet]')).not.toBeNull();
    });
  });

  describe('the new message dialog', () => {
    const inputs = { role: 'parent', drafts: new Map(), open: true };
    const answers = { [CHILDREN]: oneChild, [`${API}/teachers`]: [tomas], [`${API}/schools`]: [inbox] };

    it('reads in Spanish, then in English, keeping what was typed @FR-LOC-001.7', async () => {
      await render(DirectNewMessageDialog, answers, inputs);
      shows('Nuevo mensaje', '¿A quién?', 'Personal de la escuela · Colegio San Agustín', 'Docentes de 6.° A', 'Consejero/a de 6.° A · Ciencias', 'Atiende: Lunes 3 pm');
      q<HTMLButtonElement>('ui-option-row button[aria-checked], ui-option-row button').click();
      await serve(fixture, {});
      type('textarea', 'Buenos días');
      shows('Categoría', 'Te responde el personal de la escuela, sin nombre propio.');

      await speakEnglish();
      await serve(fixture, {});
      shows('New message', 'To whom?', 'School staff · Colegio San Agustín', 'Teachers of 6.° A', 'Homeroom teacher of 6.° A · Ciencias', 'Office hours: Lunes 3 pm');
      shows('Category', 'School staff will reply, without a personal name.', 'Pagos');
      expect(q<HTMLTextAreaElement>('textarea').value).toBe('Buenos días');
      inEnglish();
    });

    it("names the child in the note about a teacher's conversation", async () => {
      await speakEnglish();
      await render(DirectNewMessageDialog, { ...answers, [`${API}/schools`]: [] }, inputs);
      q<HTMLButtonElement>('ui-option-row button').click();
      await serve(fixture, {});
      shows('If you’ve already talked with this teacher about Sofía Herrera, that conversation opens.');
      inEnglish();
    });

    it.each([
      [CHILDREN, 'Couldn’t load your children.'],
      [`${API}/teachers`, 'Couldn’t load the teachers.'],
      [`${API}/schools`, 'Couldn’t load the school inbox.'],
    ])('says %s could not be loaded, and retries', async (path, line) => {
      await speakEnglish();
      await render(DirectNewMessageDialog, { ...answers, [path]: new Failure() }, inputs);
      shows(line, 'Try again');
      inEnglish();
      click('Try again');
      await serve(fixture, answers);
      expect(screen()).not.toContain(line);
      shows('Tomás Rivas', 'School staff · Colegio San Agustín');
    });

    it('keeps the refusal for a child whose teachers can’t be written to @FR-LOC-001.9', async () => {
      await speakEnglish();
      await render(DirectNewMessageDialog, { ...answers, [`${API}/teachers`]: new Failure(403) }, inputs);
      shows('You can’t write to this child’s teachers.');
      expect(screen()).not.toContain('Try again');
    });

    it('says the search could not be completed, and retries', async () => {
      await speakEnglish();
      const staff = { role: 'staff', drafts: new Map(), open: true };
      const recipients = `${API}/recipients`;
      await render(DirectNewMessageDialog, { [recipients]: new Failure() }, staff);
      await sleep(300);
      await serve(fixture, { [recipients]: new Failure() });
      shows('Couldn’t complete the search.', 'Search student or guardian');
      inEnglish();
      click('Try again');
      await sleep(300);
      await serve(fixture, { [recipients]: [] });
      shows('No matching guardians with an account.');
    });
  });

  describe('the preferences', () => {
    const PREFERENCES = `${API}/preferences`;
    const stored = { [PREFERENCES]: { acceptsParentMessages: true, officeHours: '' } };

    it('reads in Spanish, then in English @FR-LOC-001.7', async () => {
      await render(DirectPreferencesDialog, stored, { open: true });
      shows('Preferencias', 'Recibir mensajes de acudientes', 'Máximo 120 caracteres. Solo informativo.', 'Guardar');
      await speakEnglish();
      await serve(fixture, {});
      shows('Preferences', 'Receive messages from guardians', 'Up to 120 characters. For information only.', 'Save', 'Office hours');
      inEnglish();
    });

    it.each([
      [400, 'Office hours can have up to 120 characters', false],
      [500, 'Something broke', true],
    ])('puts a %i refusal of saving where it belongs, in English @FR-LOC-001.9', async (status, message, inAlert) => {
      await speakEnglish();
      await render(DirectPreferencesDialog, stored, { open: true });
      q('[data-testid=preferences-save]').click();
      await serve(fixture, { [PREFERENCES]: new Failure(status, { message }) });
      shows(message);
      expect(!!element().querySelector('[data-testid=preferences-error]')).toBe(inAlert);
    });
  });

  describe('the report', () => {
    const REPORT = `${API}/D1/report`;

    it('lists the reasons in the reader’s language and sends the stored Spanish @BR-LOC-001.8', async () => {
      await speakEnglish();
      await render(DirectReportDialog, {}, { conversationId: 'D1', open: true });
      shows('Report conversation', 'What happened?', 'Inappropriate language', 'Harassment or threats', 'Other reason', 'Tell us more');
      inEnglish();
      [...element().querySelectorAll<HTMLButtonElement>('ui-option-row button')][1].click();
      type('textarea', 'at night');
      fixture.detectChanges();
      q('[data-testid=report-send]').click();
      fixture.detectChanges();
      const request = TestBed.inject(HttpTestingController).expectOne(REPORT);
      expect(request.request.body).toEqual({ reason: 'Acoso o amenazas: at night' });
      request.flush({});
    });

    it('shows a stored listed reason in the reader’s language, and anything else as written', async () => {
      const t = TestBed.inject(I18n).area(DIRECT_TEXTS);
      const read = () => ['Lenguaje inapropiado', 'Otro motivo: Acoso o amenazas: otra vez', 'Spam'].map((r) => storedReasonText(r, t));
      expect(read()).toEqual(['Lenguaje inapropiado', 'Otro motivo: Acoso o amenazas: otra vez', 'Spam']);
      await speakEnglish();
      expect(read()).toEqual(['Inappropriate language', 'Other reason: Acoso o amenazas: otra vez', 'Spam']);
    });
  });

  describe('the reported conversations', () => {
    const REPORTS = `${API}/reports`;
    const REVIEW = `${API}/reports/conversations/D1`;
    const review: DirectReview = {
      conversationId: 'D1',
      staff: { id: SCHOOL_STAFF.id, name: 'Personal de la escuela · Liceo' },
      parent,
      student: { id: 'st-1', name: 'Sofía Herrera' },
      messages: [],
      reports: [report()],
      accesses: [],
    };

    it('reads in Spanish, then in English without opening the conversation again @FR-LOC-001.7', async () => {
      await render(DirectReports, { [REPORTS]: [report()], [REVIEW]: review }, { id: 'D1' });
      shows('Conversaciones reportadas', 'Abierto', 'Reportó Marta Herrera', 'Acoso o amenazas: me escribe de noche', 'Resolver reporte');
      await speakEnglish();
      fixture.detectChanges();
      TestBed.tick();
      const http = TestBed.inject(HttpTestingController);
      http.expectNone(REVIEW);
      await serve(fixture, { [REPORTS]: [report({ staff: { id: SCHOOL_STAFF.id, name: 'School staff · Liceo' } })] });
      shows('Reported conversations', 'Open', 'Reported by Marta Herrera', 'Harassment or threats: me escribe de noche', 'Resolve report');
      shows('School staff · Liceo · Marta Herrera', 'About Sofía Herrera', 'No messages.', 'Recorded access');
      expect(screen()).not.toContain('Personal de la escuela');
      inEnglish();
    });

    it('asks for the list again after a switch mid-request, reading the conversation once', async () => {
      ask(DirectReports, { id: 'D1' });
      await speakEnglish();
      fixture.detectChanges();
      TestBed.tick();
      const http = TestBed.inject(HttpTestingController);
      http.expectOne(REPORTS).flush([report()]);
      http.expectOne(REVIEW).flush(review);
      await sleep(0);
      TestBed.tick();
      await sleep(0);
      expect(http.expectOne(REPORTS).request.headers.get('Accept-Language')).toBe('en');
      http.expectNone(REVIEW);
    });

    it.each([
      [404, 'Only conversations with an open report can be reviewed.'],
      [500, 'Check your connection and try again.'],
    ])('says why a conversation can’t be reviewed (%i)', async (status, line) => {
      await speakEnglish();
      await render(DirectReports, { [REPORTS]: [], [REVIEW]: new Failure(status) }, { id: 'D1' });
      shows(line, 'No reported conversations');
      inEnglish();
      expect(screen().includes('Try again')).toBe(status === 500);
      if (status !== 500) return;
      click('Try again');
      await serve(fixture, { [REVIEW]: review });
      shows('Read only: you can’t write in this conversation.');
    });

    it('confirms a resolved report in English', async () => {
      await speakEnglish();
      const answers = { [REPORTS]: [report()], [REVIEW]: review, [`${REPORTS}/r1/resolve`]: {} };
      await render(DirectReports, answers, { id: 'D1' });
      type('textarea', 'Talked');
      fixture.detectChanges();
      click('Resolve report');
      await serve(fixture, answers);
      expect(showSuccess).toHaveBeenCalledWith('Report resolved');
    });
  });
});
