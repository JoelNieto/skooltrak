import { CommPerson, DirectConversationDetail, DirectConversationSummary, SCHOOL_STAFF } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import Auth from '../auth/auth';
import { CommunicationApi } from './communication-api';
import { provideI18n } from '../core/i18n/i18n';
import Direct from './direct';
import { directMatcher } from './direct-route';

const API = '/api/v1/communication/direct';

const teacher = { id: 'u-t', name: 'Tomás Rivas', imageUrl: 'https://cdn/tomas.png', color: 'hsl(210, 70%, 70%)' };
const parent = { id: 'u-p', name: 'Marta Herrera', imageUrl: null, color: null };
const student = { id: 'st-1', name: 'Sofía Herrera', group: '6.° A', imageUrl: 'https://cdn/sofia.png', color: 'hsl(40, 70%, 70%)' };
const crest = { id: 'S1', name: 'Colegio San Agustín', logoUrl: 'https://cdn/logo.png', primaryColor: '#0000ff' };

const summary = (over: Partial<DirectConversationSummary>): DirectConversationSummary => ({
  id: 'D1',
  kind: 'TEACHER',
  organizationId: 'org-1',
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
  counterpartLabel: null,
  ...over,
});
/** The fields Detalles reads (COM-006 FR .7). */
const detailExtras = { startedBy: 'ME' as const, startedAt: '2026-11-30T09:00:00Z', messageCount: 1, studentCourses: [] as string[] };
const message = (id: string, mine: boolean, sender: CommPerson = mine ? teacher : parent) => ({
  id,
  body: `mensaje ${id}`,
  mine,
  sender,
  createdAt: '2026-12-01T10:00:00Z',
  readByCounterpart: false,
  mentions: [],
});

/** COM-006-S01 (FR .1–.4): the avatars in the list, the header and the thread. */
describe('Direct avatars', () => {
  let fixture: ComponentFixture<Direct>;
  let http: HttpTestingController;

  async function render(role: 'TEACHER' | 'PARENT', list: DirectConversationSummary[], detail: DirectConversationDetail) {
    await TestBed.configureTestingModule({
      imports: [Direct],
      providers: [
        provideRouter([]),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: CommunicationApi,
          useValue: { refreshUnread: vi.fn() },
        },
        { provide: Auth, useValue: { isParent: () => role === 'PARENT', isStudent: () => false, isTeacher: () => role === 'TEACHER', hasPermission: () => false, user: () => ({ userId: 'me' }) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Direct);
    fixture.componentRef.setInput('id', 'D1');
    fixture.detectChanges();
    http.expectOne(API).flush(list);
    http.expectOne(`${API}/D1`).flush(detail);
    // Not `whenStable()`: the page's refresh timer never lets it settle.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const imgs = (el: Element) => [...el.querySelectorAll('ui-avatar img')].map((i) => i.getAttribute('src'));
  const initials = (el: Element) => [...el.querySelectorAll('ui-avatar')].map((a) => a.textContent?.trim());

  // jsdom has no scrollTo; the thread pane scrolls to the newest message.
  beforeAll(() => {
    Element.prototype.scrollTo = vi.fn() as never;
  });
  afterEach(() => TestBed.resetTestingModule());

  it("shows the parent's initials, the student's corner photo and the group chip to the teacher @FR-COM-006.1 @FR-COM-006.2", async () => {
    const c = summary({});
    const el = await render('TEACHER', [c], {
      ...c,
      side: 'STAFF',
      reported: false,
      open: true,
      officeHours: null,
      ...detailExtras,
      messages: [message('m1', false), message('m2', false), message('m3', true), message('m4', false)],
    });
    const row = el.querySelector('aside ui-avatar-stack') as HTMLElement;
    const [main, corner] = Array.from(row.querySelectorAll('ui-avatar'));
    expect(main.textContent?.trim()).toBe('MH');
    expect(main.getAttribute('aria-hidden')).toBe('true');
    expect(corner.hasAttribute('corner')).toBe(true);
    expect(corner.querySelector('img')?.getAttribute('src')).toBe('https://cdn/sofia.png');

    expect(el.querySelector('[data-testid=student-chip]')?.textContent?.replace(/\s+/g, ' ').trim()).toContain('Sobre Sofía Herrera · 6.° A');

    // Thread: the avatar and name on the first message of each run of the parent's messages, none on the teacher's.
    const thread = el.querySelector('lib-thread-scroll-pane') as HTMLElement;
    expect(thread.querySelectorAll('ui-avatar')).toHaveLength(2);
    expect([...thread.querySelectorAll('lib-message-bubble')].map((b) => b.querySelector('p.type-caption')?.textContent?.trim() ?? null)).toEqual([
      'Marta Herrera',
      null,
      null,
      'Marta Herrera',
    ]);
  });

  it('lays the thread out as the design: day separators, own messages with the read receipt, the time under a run @FR-COM-006.1', async () => {
    const day = (daysAgo: number, h: number) => {
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      d.setHours(h, 40, 0, 0);
      return d.toISOString();
    };
    const c = summary();
    const el = await render('TEACHER', [c], {
      ...c,
      side: 'STAFF',
      reported: false,
      open: true,
      officeHours: null,
      ...detailExtras,
      messages: [
        { ...message('m1', false), createdAt: day(1, 9) },
        { ...message('m2', false), createdAt: day(1, 10) },
        { ...message('m3', true), createdAt: day(0, 15), readByCounterpart: true },
        { ...message('m4', false), createdAt: day(0, 16) },
      ],
    });
    const thread = el.querySelector('lib-thread-scroll-pane') as HTMLElement;
    expect([...thread.querySelectorAll('[data-testid=day-separator]')].map((p) => p.textContent?.trim())).toEqual(['Ayer', 'Hoy']);
    const metas = [...thread.querySelectorAll('lib-message-bubble')].map((b) => b.querySelector('[data-testid=bubble-meta]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null);
    // Their run shows its time once, under the last message; own messages show theirs with the receipt.
    expect(metas).toEqual([null, '10:40 a. m.', '3:40 p. m. · Leído', '4:40 p. m.']);
    expect(thread.querySelector('lib-message-bubble svg')).toBeTruthy();
  });

  it("draws the counterpart's photo, and falls back to initials when it fails to load @FR-COM-006.1 @FR-COM-006.4", async () => {
    const c = summary({ counterpart: teacher, student: null });
    const el = await render('PARENT', [c], { ...c, side: 'PARENT', reported: false, open: true, officeHours: null, ...detailExtras, messages: [message('m1', false, teacher)] });
    const header = el.querySelector('header') as HTMLElement;
    expect(imgs(header)).toEqual(['https://cdn/tomas.png']);
    header.querySelector('ui-avatar img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(header.querySelector('ui-avatar img')).toBeNull();
    expect(initials(header)).toEqual(['TR']);
    // No student: no corner avatar and no chip.
    expect(el.querySelector('aside [corner]')).toBeNull();
    expect(el.querySelector('[data-testid=student-chip]')).toBeNull();
  });

  it("shows the school's crest, square, for a parent's inbox conversation, never a person @FR-COM-006.3", async () => {
    const c = summary({ kind: 'SCHOOL_INBOX', counterpart: SCHOOL_STAFF, school: crest, subject: 'Certificado', inboxStatus: 'RECEIVED', category: 'Documentos' });
    const el = await render('PARENT', [c], { ...c, side: 'PARENT', reported: false, open: true, officeHours: null, ...detailExtras, messages: [message('m1', false, SCHOOL_STAFF)] });
    const rowMain = el.querySelector('aside ui-avatar-stack ui-avatar') as HTMLElement;
    expect(rowMain.classList).toContain('ui-avatar--square');
    expect(rowMain.querySelector('img')?.getAttribute('src')).toBe('https://cdn/logo.png');
    const bubbleAvatar = el.querySelector('lib-thread-scroll-pane ui-avatar') as HTMLElement;
    expect(bubbleAvatar.classList).toContain('ui-avatar--square');
    expect(el.querySelector('header ui-avatar')?.classList).toContain('ui-avatar--square');
  });
});

/** COM-006-S03 (FR .5, .6): search, the Todas · Sin leer · Por responder filter, the list's states and keeping the list while choosing a row. */
describe('Direct list', () => {
  let http: HttpTestingController;

  const rowsOf = (el: Element) => [...el.querySelectorAll('aside ul a[uiPersonRow]')];
  const names = (el: Element) => rowsOf(el).map((a) => a.querySelector('.text-sm .truncate')?.textContent?.trim());
  const tick = async (fixture: ComponentFixture<unknown>) => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  const angela = { id: 'u-a', name: 'Ángela Núñez', imageUrl: null, color: null };
  const luis = { id: 'u-l', name: 'Luis Pérez', imageUrl: null, color: null };
  const ana = { id: 'st-2', name: 'Ana Pérez', group: '5.° B', imageUrl: null, color: null };
  const list = [
    summary({ id: 'D1', counterpart: angela, student, unread: 2, lastFromCounterpart: true, subject: null }),
    summary({ id: 'D2', counterpart: luis, student: ana, unread: 0, lastFromCounterpart: false, subject: 'Reunión de padres' }),
    summary({ id: 'D3', counterpart: parent, student: null, unread: 1, lastFromCounterpart: false, kind: 'SCHOOL_INBOX', subject: 'Constancia', category: 'Documentos' }),
  ];

  async function render(role: 'TEACHER' | 'PARENT', flush: DirectConversationSummary[] | 'error' | 'wait' = list) {
    await TestBed.configureTestingModule({
      imports: [Direct],
      providers: [
        provideRouter([]),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: { refreshUnread: vi.fn() } },
        { provide: Auth, useValue: { isParent: () => role === 'PARENT', isStudent: () => false, isTeacher: () => role === 'TEACHER', hasPermission: () => false, user: () => ({ userId: 'me' }) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Direct);
    fixture.detectChanges();
    const req = http.expectOne(API);
    if (flush === 'error') req.flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
    else if (flush !== 'wait') req.flush(flush);
    await tick(fixture);
    await tick(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance, req };
  }

  async function type(fixture: ComponentFixture<unknown>, el: HTMLElement, text: string) {
    const input = el.querySelector('[data-testid=direct-search]') as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await tick(fixture);
  }

  const tab = (el: Element, label: string) => [...el.querySelectorAll('aside [role=tab]')].find((t) => t.textContent?.includes(label)) as HTMLElement;

  afterEach(() => TestBed.resetTestingModule());

  describe('Nuevo mensaje (COM-006-S05)', () => {
    // jsdom has no modal <dialog>: a stand-in with the same open / close contract.
    beforeAll(() => {
      const proto = HTMLDialogElement.prototype;
      proto.showModal = function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
      proto.close = function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      };
    });
    const opener = (el: Element) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Nuevo mensaje') as HTMLButtonElement;

    it('opens the dialog from the header button, without touching the conversation pane @FR-COM-006.10', async () => {
      const { fixture, el } = await render('TEACHER');
      expect(el.querySelector('[data-testid=staff-new-message]')).toBeNull();
      expect(el.querySelector('section')?.textContent).toContain('Elige una conversación');
      const cmp = fixture.componentInstance as unknown as { newMessageOpen: { (): boolean } };
      opener(el).click();
      fixture.detectChanges();
      expect(cmp.newMessageOpen()).toBe(true);
      expect(el.querySelector('section')?.textContent).toContain('Elige una conversación');
      expect(el.querySelector('[data-testid=parent-new-message]')).toBeNull();
    });

    it('gives a parent the parent dialog', async () => {
      const { fixture, el } = await render('PARENT');
      opener(el).click();
      fixture.detectChanges();
      http.expectOne('/api/v1/home/parent/children').flush({ defaultStudentId: null, children: [] });
      await tick(fixture);
      expect(el.querySelector('[data-testid=parent-new-message]')).not.toBeNull();
    });

    it('reloads the list and opens the conversation that was started @FR-COM-006.10', async () => {
      const { fixture, cmp } = await render('TEACHER');
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      cmp.onSent('D9');
      await tick(fixture);
      expect(navigate).toHaveBeenCalledWith(['/communication/direct', 'D9']);
      http.expectOne(API).flush(list);
    });
  });

  it('labels the search for the staff and for the parent @FR-COM-006.6', async () => {
    const staff = await render('TEACHER');
    const input = staff.el.querySelector('[data-testid=direct-search]') as HTMLInputElement;
    expect(input.getAttribute('aria-label')).toBe('Buscar acudiente o estudiante');
    expect(input.placeholder).toBe('Buscar acudiente o estudiante');
    TestBed.resetTestingModule();

    const parentView = await render('PARENT');
    expect((parentView.el.querySelector('[data-testid=direct-search]') as HTMLInputElement).getAttribute('aria-label')).toBe('Buscar docente o asunto');
  });

  it('finds conversations by counterpart, student, subject and category, ignoring accents and case @FR-COM-006.6', async () => {
    const { fixture, el } = await render('TEACHER');
    expect(names(el)).toEqual(['Ángela Núñez', 'Luis Pérez', 'Marta Herrera']);

    await type(fixture, el, 'angela NUNEZ');
    expect(names(el)).toEqual(['Ángela Núñez']);

    await type(fixture, el, 'sofia');
    expect(names(el)).toEqual(['Ángela Núñez']);

    await type(fixture, el, 'ana perez');
    expect(names(el)).toEqual(['Luis Pérez']);

    await type(fixture, el, 'REUNION');
    expect(names(el)).toEqual(['Luis Pérez']);

    await type(fixture, el, 'documentos');
    expect(names(el)).toEqual(['Marta Herrera']);

    await type(fixture, el, 'zzz');
    expect(el.querySelector('[data-testid=direct-list-empty]')?.textContent?.trim()).toBe('Ninguna conversación coincide con «zzz»');

    await type(fixture, el, '');
    expect(names(el)).toHaveLength(3);
  });

  it('counts Todas, Sin leer and Por responder over the whole list and filters the rows @FR-COM-006.6', async () => {
    const { fixture, el } = await render('TEACHER');
    expect(tab(el, 'Todas').textContent).toContain('3');
    expect(tab(el, 'Sin leer').textContent).toContain('2');
    expect(tab(el, 'Por responder').textContent).toContain('1');
    // The count sits inline in the label, on the one row (the tablist is a single flex row).
    expect(tab(el, 'Todas').textContent?.replace(/\s+/g, ' ').trim()).toBe('Todas · 3');
    expect(tab(el, 'Sin leer').textContent?.replace(/\s+/g, ' ').trim()).toBe('Sin leer · 2');
    expect(tab(el, 'Por responder').textContent?.replace(/\s+/g, ' ').trim()).toBe('Por responder · 1');
    expect(tab(el, 'Sin leer').querySelector('.truncate')).toBeTruthy();
    expect(el.querySelector('aside [role=tablist]')?.classList).toContain('ui-tab-list-fill');

    tab(el, 'Sin leer').click();
    await tick(fixture);
    expect(names(el)).toEqual(['Ángela Núñez', 'Marta Herrera']);

    tab(el, 'Por responder').click();
    await tick(fixture);
    expect(names(el)).toEqual(['Ángela Núñez']);

    // The search narrows the rows, not the counts.
    await type(fixture, el, 'luis');
    expect(tab(el, 'Todas').textContent).toContain('3');
    expect(tab(el, 'Por responder').textContent).toContain('1');
  });

  it("shows each row's time short: the clock today, Ayer yesterday, never the long date @FR-COM-006.6", async () => {
    const at = (daysAgo: number) => {
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      d.setHours(12, 0, 0, 0);
      return d.toISOString();
    };
    const { el } = await render('TEACHER', [summary({ id: 'D1', lastMessageAt: at(1) }), summary({ id: 'D2', lastMessageAt: at(0) })]);
    const times = rowsOf(el).map((a) => a.querySelector('.shrink-0.whitespace-nowrap')?.textContent?.trim());
    expect(times[0]).toBe('Ayer');
    expect(times[1]).toBe('12:00\u00a0p.\u00a0m.');
  });

  it('says Por responder on a row whose last message came from the other side and nothing is unread @FR-COM-006.6', async () => {
    const { el } = await render('TEACHER', [summary({ id: 'D1', unread: 0, lastFromCounterpart: true }), summary({ id: 'D2', unread: 0, lastFromCounterpart: false })]);
    const rows = rowsOf(el);
    expect(rows[0].textContent).toContain('Por responder');
    expect(rows[1].textContent).not.toContain('Por responder');
  });

  it('says what is empty: nothing unread, nothing to answer @FR-COM-006.6', async () => {
    const { fixture, el } = await render('TEACHER', [summary({ id: 'D1', unread: 0, lastFromCounterpart: false })]);
    tab(el, 'Sin leer').click();
    await tick(fixture);
    expect(el.querySelector('[data-testid=direct-list-empty]')?.textContent?.trim()).toBe('Nada sin leer');
    tab(el, 'Por responder').click();
    await tick(fixture);
    expect(el.querySelector('[data-testid=direct-list-empty]')?.textContent?.trim()).toBe('Nada por responder');
  });

  it('shows the empty text and no controls when there are no conversations @FR-COM-006.6', async () => {
    const { el } = await render('TEACHER', []);
    expect(el.querySelector('[data-testid=direct-list-empty]')?.textContent?.trim()).toBe('Aún no hay conversaciones.');
    expect(el.querySelector('[data-testid=direct-search]')).toBeNull();
  });

  it('shows skeleton rows with avatar circles on the first load only', async () => {
    const { fixture, el, cmp, req } = await render('TEACHER', 'wait');
    expect(el.querySelectorAll('[data-testid=direct-list-skeleton] [uiSkeleton].rounded-full')).toHaveLength(5);
    expect(el.querySelector('aside [uiSpinner]')).toBeNull();

    req.flush(list);
    await tick(fixture);
    expect(el.querySelector('[data-testid=direct-list-skeleton]')).toBeNull();
    expect(names(el)).toHaveLength(3);

    // A refresh keeps the rows on screen.
    cmp.list.reload();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid=direct-list-skeleton]')).toBeNull();
    expect(names(el)).toHaveLength(3);
    http.expectOne(API).flush(list);
  });

  it('shows an inline error with Reintentar that loads the list again', async () => {
    const { fixture, el } = await render('TEACHER', 'error');
    expect(el.querySelector('aside lib-empty-state')?.textContent).toContain('No se pudieron cargar las conversaciones');
    (el.querySelector('aside lib-empty-state button') as HTMLButtonElement).click();
    fixture.detectChanges();
    http.expectOne(API).flush(list);
    await tick(fixture);
    expect(el.querySelector('aside lib-empty-state')).toBeNull();
    expect(names(el)).toHaveLength(3);
  });

  it('keeps the rows when a background refresh fails', async () => {
    const { fixture, el, cmp } = await render('TEACHER');
    cmp.list.reload();
    fixture.detectChanges();
    await tick(fixture);
    http.expectOne(API).flush({}, { status: 500, statusText: 'Server Error' });
    await tick(fixture);
    expect(names(el)).toHaveLength(3);
    expect(el.querySelector('aside lib-empty-state')).toBeNull();
  });

  it('marks the open row with aria-current and names the row by person and student @FR-COM-006.5', async () => {
    const { fixture, el } = await render('TEACHER');
    fixture.componentRef.setInput('id', 'D1');
    http.match(`${API}/D1`);
    fixture.detectChanges();
    const current = rowsOf(el).filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0].textContent?.replace(/\s+/g, ' ')).toMatch(/Ángela Núñez.*Sobre Sofía Herrera/);
  });
});

/** COM-006-S03 FR .5: choosing a row changes the conversation and the URL without reloading the list. */
describe('Direct list routing', () => {
  afterEach(() => TestBed.resetTestingModule());
  beforeAll(() => {
    Element.prototype.scrollTo = vi.fn() as never;
  });

  it('keeps one page and one list request from the bare list to a conversation and to another @FR-COM-006.5', async () => {
    const a = summary({ id: 'D1' });
    const b = summary({ id: 'D2', counterpart: { id: 'u-x', name: 'Luis Pérez', imageUrl: null, color: null } });
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ matcher: directMatcher, component: Direct }], withComponentInputBinding()),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: { refreshUnread: vi.fn() } },
        { provide: Auth, useValue: { isParent: () => false, isStudent: () => false, isTeacher: () => true, hasPermission: () => false, user: () => ({ userId: 'me' }) } },
      ],
    }).compileComponents();
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/communication/direct');
    const page = harness.routeDebugElement?.componentInstance;
    http.expectOne(API).flush([a, b]);
    await harness.fixture.whenStable().catch(() => undefined);
    harness.detectChanges();
    const rows = () => harness.routeNativeElement?.querySelectorAll('aside ul a[uiPersonRow]').length;
    expect(rows()).toBe(2);

    const go = async (url: string, id: string) => {
      await harness.navigateByUrl(url);
      harness.detectChanges();
      // Choosing a row asks only for the conversation; the list stays on screen the whole time.
      http.expectNone(API);
      expect(rows()).toBe(2);
      expect(harness.routeDebugElement?.componentInstance).toBe(page);
      http.expectOne(`${API}/${id}`).flush({ ...a, id, side: 'STAFF', reported: false, open: true, officeHours: null, ...detailExtras, messages: [message('m1', false)] });
      await new Promise((resolve) => setTimeout(resolve));
      harness.detectChanges();
      // Opening marks it read: the page refreshes the list in the background, rows kept.
      for (const r of http.match(API)) r.flush([a, b]);
      harness.detectChanges();
      expect(rows()).toBe(2);
      expect(harness.routeNativeElement?.querySelector('[data-testid=direct-list-skeleton]')).toBeNull();
    };
    await go('/communication/direct/D1', 'D1');
    await go('/communication/direct/D2', 'D2');
    expect((harness.routeNativeElement?.querySelector('aside [aria-current=page]') as HTMLElement).textContent).toContain('Luis Pérez');

    await harness.navigateByUrl('/communication/direct');
    harness.detectChanges();
    expect(harness.routeDebugElement?.componentInstance).toBe(page);
    expect(rows()).toBe(2);
    expect(harness.routeNativeElement?.querySelector('aside [aria-current=page]')).toBeNull();
  });
});
