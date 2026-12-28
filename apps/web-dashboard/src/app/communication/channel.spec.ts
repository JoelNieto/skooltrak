import type { ChannelDetail, ChannelSummary } from '@/shared';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Toast } from '#/ui';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Channel from './channel';
import { CommunicationApi } from './communication-api';

const detail: ChannelDetail = {
  id: 'general',
  scope: 'COURSE',
  organizationId: 'org',
  targetName: 'Matemáticas 7°',
  schoolId: 's',
  schoolName: 'Escuela',
  studyPlanId: null,
  classGroupId: null,
  courseId: 'math',
  assignmentId: null,
  assignmentKey: null,
  closesAt: null,
  name: 'General',
  description: 'Dudas de la clase',
  audienceStudents: true,
  audienceParents: false,
  studentsCanReply: true,
  parentsCanReply: false,
  replyVisibility: 'PUBLIC',
  archived: false,
  role: 'MEMBER',
  unread: 1,
  toAnswer: 0,
  lastPostAt: '2026-11-20T10:00:00Z',
  lastPostPreview: 'Traigan compás',
  lastPostAuthor: null,
  lastPost: null,
  unconfirmedPosts: 0,
  reach: null,
  courseColor: null,
  courseIcon: null,
  children: [],
  canReply: true,
  posts: [
    {
      id: 'p1',
      body: 'Traigan compás el viernes.',
      author: null,
      createdAt: '2026-11-20T10:00:00Z',
      requiresConfirmation: false,
      pinned: false,
      readAt: null,
      confirmedAt: null,
      replyCount: 0,
      toAnswer: 0,
      conversations: 0,
      stats: null,
    },
  ],
};

/** ACA-001 FR .26, BR .20: the COM-003 channel view embedded in a course's Canales tab. */
describe('Channel', () => {
  let fixture: ComponentFixture<Channel>;
  const api = {
    channel: vi.fn().mockResolvedValue(detail),
    markChannelRead: vi.fn().mockResolvedValue({ marked: 1 }),
    refreshUnread: vi.fn(),
    createPost: vi.fn().mockResolvedValue({}),
    replies: vi.fn().mockResolvedValue([]),
    receipts: vi.fn().mockResolvedValue([]),
    confirm: vi.fn().mockResolvedValue({}),
  };

  async function setup(embedded: boolean, link: Record<string, string> = {}, rail: ChannelSummary[] = []) {
    await TestBed.configureTestingModule({
      imports: [Channel],
      providers: [
        provideRouter([]),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: api },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Channel);
    fixture.componentRef.setInput('id', 'general');
    fixture.componentRef.setInput('embedded', embedded);
    for (const [name, value] of Object.entries(link)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    if (!embedded) {
      // The rail's list request (FR-COM-005.14) keeps the app unstable until it is answered.
      const http = TestBed.inject(HttpTestingController);
      (await vi.waitFor(() => http.expectOne('/api/v1/communication/channels'))).flush(rail);
    }
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => vi.clearAllMocks());

  it('embedded: a compact header with "Abrir en pantalla completa" and no page header @FR-ACA-001.26', async () => {
    const el = await setup(true);
    expect(el.querySelector('lib-page-header')).toBeNull();
    expect(el.querySelector('h2')?.textContent).toContain('General');
    const full = [...el.querySelectorAll('a')].find((a) => a.textContent?.includes('Abrir en pantalla completa'));
    expect(full?.getAttribute('href')).toBe('/communication/channels/general');
    expect(el.textContent).toContain('Traigan compás el viernes.');
  });

  it('embedded, for a manager: "Configurar" and the composer @FR-ACA-001.27', async () => {
    api.channel.mockResolvedValueOnce({ ...detail, role: 'MANAGER', unread: 0 });
    const el = await setup(true);
    const buttons = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(buttons).toContain('Configurar');
    expect(el.querySelector('lib-composer [role=textbox]')?.getAttribute('aria-label')).toBe('Mensaje');
    expect(el.querySelector('[data-placeholder]')?.getAttribute('data-placeholder')).toBe('Escribe un aviso para General…');
    expect(api.markChannelRead).not.toHaveBeenCalled();
  });

  it("names the composer in the reader's language, without a reload @FR-LOC-001.7", async () => {
    api.channel.mockResolvedValueOnce({ ...detail, role: 'MANAGER', unread: 0 });
    const el = await setup(true);
    const i18n = TestBed.inject(I18n);

    await i18n.load('en');
    i18n.activate('en');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.querySelector('lib-composer [role=textbox]')?.getAttribute('aria-label')).toBe('Message');
    expect(el.querySelector('[data-placeholder]')?.getAttribute('data-placeholder')).toBe('Write an announcement for General…');
    i18n.activate('es');
  });

  it("shows an assignment channel's pinned post and when it closes @FR-COM-003.17 @FR-COM-003.18", async () => {
    api.channel.mockResolvedValueOnce({
      ...detail,
      scope: 'ASSIGNMENT',
      assignmentId: 'a1',
      closesAt: '2099-12-04T12:00:00Z',
      posts: [{ ...detail.posts[0], pinned: true, body: 'Preguntas sobre «Fracciones».' }],
    });
    const el = await setup(false);
    expect(el.textContent).toContain('Fijado');
    expect(el.textContent).toContain('Cierra el 4 dic 2099');
  });

  it('says when a closed Q&A channel closed @FR-COM-003.18', async () => {
    api.channel.mockResolvedValueOnce({
      ...detail,
      scope: 'ASSIGNMENT',
      archived: true,
      closesAt: '2020-03-02T12:00:00Z',
    });
    const el = await setup(false);
    expect(el.textContent).toContain('Este canal de preguntas cerró el 2 mar 2020');
  });

  it('draws the mentions of a post as chips and leaves key-only ones as text @FR-ACA-003.7', async () => {
    api.channel.mockResolvedValueOnce({
      ...detail,
      posts: [
        {
          ...detail.posts[0],
          body: 'Se extiende #MAT7-12 y MAT7-13 hasta el viernes',
          mentions: [
            { key: 'MAT7-12', assignmentId: 'a1', title: 'Guía 4: fracciones', courseName: 'Matemáticas 7°' },
            { key: 'MAT7-13' },
          ],
        },
      ],
    });
    const el = await setup(true);
    const chips = [...el.querySelectorAll('a[href="/assignments/MAT7-12"]')];
    expect(chips).toHaveLength(1);
    expect(chips[0].getAttribute('aria-label')).toBe('Asignación MAT7-12, Guía 4: fracciones');
    expect(el.querySelector('lib-message-text')?.textContent).toBe(
      'Se extiende MAT7-12 · Guía 4: fracciones y MAT7-13 hasta el viernes',
    );
    expect(el.querySelector('a[href="/assignments/MAT7-13"]')).toBeNull();
  });

  describe('deep link from the attention panel @FR-COM-005.13', () => {
    it("opens the post's replies and scrolls to the post", async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      const el = await setup(false, { post: 'p1', thread: 'u-parent' });
      expect(el.querySelector('app-channel-replies')).not.toBeNull();
      expect(el.querySelector('app-channel-receipts')).toBeNull();
      expect(api.replies).toHaveBeenCalledWith('general', 'p1');
      await vi.waitFor(() => expect(scroll).toHaveBeenCalled());
      expect(el.querySelector('#post-p1')).not.toBeNull();
    });

    it("opens a manager's receipts with view=receipts", async () => {
      api.channel.mockResolvedValueOnce({
        ...detail,
        role: 'MANAGER',
        posts: [{ ...detail.posts[0], requiresConfirmation: true, stats: { audience: 31, read: 24, confirmed: 18 } }],
      });
      const el = await setup(false, { post: 'p1', view: 'receipts' });
      expect(el.querySelector('app-channel-receipts')).not.toBeNull();
      expect(api.receipts).toHaveBeenCalledWith('general', 'p1');
    });

    it('ignores a post that is not in the channel', async () => {
      const el = await setup(false, { post: 'nope' });
      expect(el.querySelector('app-channel-replies')).toBeNull();
    });
  });

  it('on its own page has the breadcrumb and the channel header', async () => {
    const el = await setup(false);
    expect(el.querySelector('lib-page-header')).toBeNull();
    expect(el.querySelector('ui-breadcrumbs')?.textContent).toContain('Canales');
    expect(el.querySelector('h1')?.textContent).toContain('General');
    expect(el.textContent).not.toContain('Abrir en pantalla completa');
  });

  it('marks the posts read and tells the host (FR-COM-003.8)', async () => {
    const read = vi.fn();
    await TestBed.configureTestingModule({
      imports: [Channel],
      providers: [
        provideRouter([]),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: api },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Channel);
    fixture.componentInstance.read.subscribe(read);
    fixture.componentRef.setInput('id', 'general');
    fixture.componentRef.setInput('embedded', true);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(api.markChannelRead).toHaveBeenCalledWith('general');
  });

  describe('publishing with the composer @FR-COM-005.3 @FR-COM-005.6 @FR-COM-005.7', () => {
    const manager = { ...detail, role: 'MANAGER' as const, unread: 0, reach: { students: 31, parents: 54 } };

    async function draft(el: HTMLElement, body: string, confirm = false) {
      fixture.componentInstance.draft.set(body);
      fixture.componentInstance.requireConfirmation.set(confirm);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return () => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Publicar')) as HTMLButtonElement;
    }

    it('shows the channel reach in the composer footer', async () => {
      api.channel.mockResolvedValueOnce(manager);
      const el = await setup(true);
      await draft(el, 'Hola');
      expect(el.querySelector('.lib-composer-reach')?.textContent).toContain('Llega a 31 estudiantes y 54 acudientes');
    });

    it('publishes the body and the switch, then empties the composer and reloads', async () => {
      api.channel.mockResolvedValue(manager);
      const el = await setup(true);
      const toast = TestBed.inject(Toast);
      const success = vi.spyOn(toast, 'showSuccess');
      const publish = await draft(el, '**Gira**\n- uno', true);
      publish().click();
      await vi.waitFor(() => expect(api.createPost).toHaveBeenCalledWith('general', '**Gira**\n- uno', true));
      await vi.waitFor(() => expect(fixture.componentInstance.draft()).toBe(''));
      expect(fixture.componentInstance.requireConfirmation()).toBe(false);
      expect(fixture.componentInstance.publishError()).toBeNull();
      expect(success).toHaveBeenCalledWith('Publicado');
      await vi.waitFor(() => expect(api.channel).toHaveBeenCalledTimes(2));
      api.channel.mockResolvedValue(detail);
    });

    it('keeps the draft and the switch when publishing fails, and shows the error above the footer', async () => {
      api.channel.mockResolvedValue(manager);
      api.createPost.mockRejectedValueOnce(new HttpErrorResponse({ status: 500, error: { message: 'No se pudo guardar' } }));
      const el = await setup(true);
      const publish = await draft(el, 'Hola a todos', true);
      publish().click();
      await vi.waitFor(() => expect(fixture.componentInstance.publishError()).toBe('No se pudo guardar'));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el.querySelector('lib-composer [role=alert]')?.textContent).toContain('No se pudo guardar');
      expect(fixture.componentInstance.draft()).toBe('Hola a todos');
      expect(fixture.componentInstance.requireConfirmation()).toBe(true);
      expect(publish().disabled).toBe(false);
      api.channel.mockResolvedValue(detail);
    });
  });

  const summary = (over: Partial<ChannelSummary>): ChannelSummary => ({ ...detail, ...over }) as ChannelSummary;
  const manager = {
    ...detail,
    role: 'MANAGER' as const,
    scope: 'CLASS_GROUP' as const,
    targetName: 'Primaria',
    audienceParents: true,
    studentsCanReply: false,
    parentsCanReply: true,
    replyVisibility: 'PRIVATE' as const,
    unread: 0,
    reach: { students: 31, parents: 54 },
  };
  const asking = {
    ...detail.posts[0],
    requiresConfirmation: true,
    author: { id: 'u-ana', name: 'Ana Castillo' },
  };
  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  describe('rail @FR-COM-005.14', () => {
    const list = [
      summary({ id: 'a', name: '6.° A', scope: 'CLASS_GROUP', role: 'MANAGER', toAnswer: 3, unread: 0 }),
      summary({ id: 'general', name: 'General', unread: 2, lastPostAt: '2026-11-21T10:00:00Z' }),
      summary({ id: 'b', name: '6.° B', unread: 4, lastPostAt: '2026-11-19T10:00:00Z' }),
      summary({ id: 'q', name: 'Guía 4', unread: 0, scope: 'ASSIGNMENT', assignmentKey: 'MAT7-12', closesAt: '2099-12-15T12:00:00Z' }),
      summary({ id: 'old', name: 'Viejo', archived: true }),
    ];

    async function withList() {
      return setup(false, {}, list);
    }

    it('lists the channels with "Todos los canales" on top, the current one selected, and hides below 1024 px', async () => {
      const el = await withList();
      const rail = el.querySelector('[data-testid=channel-rail]') as HTMLElement;
      expect(rail.className).toContain('hidden');
      expect(rail.className).toContain('lg:block');
      expect(text(rail.querySelector('a'))).toBe('Todos los canales');
      expect(rail.querySelector('a')?.getAttribute('href')).toBe('/communication/channels');
      const items = [...rail.querySelectorAll('li a')];
      expect(items.map((a) => text(a.querySelector('.truncate')))).toEqual(['6.° A', 'General', '6.° B', 'Guía 4']);
      expect(items.filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.getAttribute('href'))).toEqual([
        '/communication/channels/general',
      ]);
      expect(rail.querySelectorAll('ui-channel-tile')).toHaveLength(4);
    });

    it('shows the unread count to members, por responder to managers, and the key with the closing date', async () => {
      const el = await withList();
      const items = [...el.querySelectorAll('[data-testid=channel-rail] li a')];
      const badge = (name: string) => items.find((a) => text(a.querySelector('.truncate')) === name)?.querySelector('[uiBadge]');
      expect(badge('6.° B')?.getAttribute('aria-label')).toBe('4 sin leer');
      // The channel being read (just marked read) shows no count.
      expect(badge('General')).toBeNull();
      expect(badge('6.° A')?.getAttribute('aria-label')).toBe('3 por responder');
      expect(badge('Guía 4')).toBeNull();
      expect(text(items.find((a) => text(a.querySelector('.truncate')) === 'Guía 4'))).toContain('MAT7-12 · Cierra el 15 dic');
    });

    it('is not drawn, nor its list fetched, when the channel is embedded @BR-ACA-001.20', async () => {
      const el = await setup(true);
      expect(el.querySelector('[data-testid=channel-rail]')).toBeNull();
      TestBed.inject(HttpTestingController).expectNone('/api/v1/communication/channels');
    });
  });

  describe('header @FR-COM-005.15', () => {
    it('gives a manager the level, reach and reply-rule chips with Miembros and Configurar', async () => {
      api.channel.mockResolvedValueOnce(manager);
      const el = await setup(false);
      const chips = [...el.querySelectorAll('[data-testid=channel-chips] [uiBadge]')].map((b) => text(b));
      expect(chips).toEqual(['Grupo · Primaria', '31 estudiantes · 54 acudientes', 'Responden acudientes, en privado']);
      expect(el.querySelector('[data-testid=channel-header] ui-channel-tile')).not.toBeNull();
      const actions = [...el.querySelectorAll('[data-testid=channel-header] [uiButton]')].map((b) => text(b));
      expect(actions).toEqual(['Miembros', 'Configurar']);
      // FR-COM-005.22: Miembros is a real link to the members page.
      const link = [...el.querySelectorAll('[data-testid=channel-header] a')].find((a) => text(a) === 'Miembros');
      expect(link?.getAttribute('href')).toBe(`/communication/channels/${manager.id}/members`);
    });

    it('omits a reach side the channel does not address', async () => {
      api.channel.mockResolvedValueOnce({ ...manager, reach: { students: 31, parents: null } });
      const el = await setup(false);
      expect(text(el.querySelectorAll('[data-testid=channel-chips] [uiBadge]')[1])).toBe('31 estudiantes');
    });

    it('gives a member the audience instead of the reach, and no actions', async () => {
      const el = await setup(false);
      const chips = [...el.querySelectorAll('[data-testid=channel-chips] [uiBadge]')].map((b) => text(b));
      expect(chips).toEqual(['Curso · Matemáticas 7°', 'Estudiantes', 'Responden estudiantes, en público']);
      expect(el.querySelector('[data-testid=channel-header] button')).toBeNull();
    });

    it("adds an assignment channel's key and closing date", async () => {
      api.channel.mockResolvedValueOnce({ ...manager, scope: 'ASSIGNMENT', assignmentKey: 'MAT7-12', closesAt: '2099-12-04T12:00:00Z' });
      const el = await setup(false);
      const chips = [...el.querySelectorAll('[data-testid=channel-chips] [uiBadge]')];
      expect(text(chips.find((b) => b.classList.contains('font-mono')))).toBe('MAT7-12');
      expect(text(chips.at(-1))).toBe('Cierra el 4 dic 2099');
      expect(chips.at(-1)?.classList.contains('badge-warning')).toBe(true);
    });

    it('keeps the compact header when embedded, with the same chips', async () => {
      const el = await setup(true);
      expect(el.querySelector('[data-testid=channel-header]')).toBeNull();
      expect(el.querySelector('h2')?.textContent).toContain('General');
      expect(el.querySelector('[data-testid=channel-chips]')).not.toBeNull();
    });
  });

  describe("manager's post footer @FR-COM-005.16 @BR-COM-005.8", () => {
    const post = {
      ...asking,
      stats: { audience: 31, read: 24, confirmed: 18 },
      replyCount: 7,
      conversations: 4,
      toAnswer: 3,
    };
    const footer = (el: HTMLElement) => text(el.querySelector('[data-testid=post-footer]'));

    it('shows the meters, who is missing and the conversations waiting', async () => {
      api.channel.mockResolvedValueOnce({ ...manager, posts: [post] });
      const el = await setup(false);
      expect(footer(el)).toContain('Leído 24 de 31');
      expect(footer(el)).toContain('Confirmado 18 de 31');
      expect(footer(el)).toContain('Ver quién falta (13)');
      expect(footer(el)).toContain('4 conversaciones · 3 por responder');
      const meters = [...el.querySelectorAll('ui-meter progress')];
      expect(meters.map((m) => m.getAttribute('aria-label'))).toEqual(['Leído 24 de 31', 'Confirmado 18 de 31']);
      expect(meters[0].classList.contains('progress-primary')).toBe(true);
      expect(meters[1].classList.contains('progress-success')).toBe(true);
      expect(text(el.querySelector('article header'))).toContain('Pide confirmación');
    });

    it('counts who has not read when the post asks for no confirmation, and hides the link at 0', async () => {
      api.channel.mockResolvedValueOnce({
        ...manager,
        replyVisibility: 'PUBLIC',
        posts: [{ ...post, requiresConfirmation: false, stats: { audience: 31, read: 30, confirmed: 0 }, replyCount: 1, toAnswer: 0 }],
      });
      let el = await setup(false);
      expect(footer(el)).toContain('Ver quién falta (1)');
      expect(footer(el)).not.toContain('Confirmado');
      expect(footer(el)).toContain('1 respuesta');
      expect(footer(el)).not.toContain('por responder');
      TestBed.resetTestingModule();
      api.channel.mockResolvedValueOnce({ ...manager, posts: [{ ...post, stats: { audience: 31, read: 31, confirmed: 31 } }] });
      el = await setup(false);
      expect(footer(el)).not.toContain('Ver quién falta');
    });

    it('opens the receipts filtered to the members who have not confirmed, and back to everyone', async () => {
      api.channel.mockResolvedValueOnce({ ...manager, posts: [post] });
      api.receipts.mockResolvedValueOnce([
        { user: { id: 'u1', name: 'Ana' }, kind: 'PARENT', students: [], readAt: '2026-11-20T10:00:00Z', confirmedAt: '2026-11-20T10:05:00Z' },
        { user: { id: 'u2', name: 'Beto' }, kind: 'PARENT', students: [], readAt: '2026-11-20T10:00:00Z', confirmedAt: null },
      ]);
      const el = await setup(false);
      const button = [...el.querySelectorAll('button')].find((b) => text(b) === 'Ver quién falta (13)') as HTMLButtonElement;
      button.click();
      fixture.detectChanges();
      await vi.waitFor(() => expect(el.querySelectorAll('app-channel-receipts tbody tr').length).toBe(1));
      expect(text(el.querySelector('app-channel-receipts tbody'))).toContain('Beto');
      const all = [...el.querySelectorAll('app-channel-receipts button')].find((b) => text(b).startsWith('Todos')) as HTMLButtonElement;
      all.click();
      fixture.detectChanges();
      expect(el.querySelectorAll('app-channel-receipts tbody tr').length).toBe(2);
    });
  });

  describe("member's post footer @FR-COM-005.17", () => {
    const footer = (el: HTMLElement) => text(el.querySelector('[data-testid=post-footer]'));

    it('asks to confirm, with a button that is full width on phones, until confirmed', async () => {
      api.channel.mockResolvedValueOnce({ ...detail, posts: [asking] });
      const el = await setup(false);
      expect(footer(el)).toContain('Ana Castillo pide que confirmes que lo leíste.');
      const button = [...el.querySelectorAll('[data-testid=post-footer] button')].find((b) => text(b) === 'Confirmar lectura');
      expect(button?.className).toContain('w-full');
      expect(text(el.querySelector('article header'))).toContain('Nuevo');
      expect(text(el.querySelector('article header'))).toContain('Pide confirmación');
    });

    it('confirms and tells when, in success colour', async () => {
      api.channel.mockResolvedValueOnce({ ...detail, posts: [asking] });
      api.channel.mockResolvedValueOnce({ ...detail, posts: [{ ...asking, readAt: '2026-11-20T10:00:00Z', confirmedAt: '2026-11-20T15:30:00Z' }] });
      const el = await setup(false);
      ([...el.querySelectorAll('button')].find((b) => text(b) === 'Confirmar lectura') as HTMLButtonElement).click();
      await vi.waitFor(() => expect(text(el.querySelector('[data-testid=post-footer] p'))).toContain('Confirmaste el 20 nov 2026, '));
      expect(el.querySelector('[data-testid=post-footer] p')?.className).toContain('text-success');
      expect(footer(el)).not.toContain('pide que confirmes');
    });

    it('shows "Tu conversación con {author} ({n})" in a PRIVATE channel', async () => {
      api.channel.mockResolvedValueOnce({
        ...detail,
        replyVisibility: 'PRIVATE',
        posts: [{ ...detail.posts[0], author: { id: 'u-ana', name: 'Ana Castillo' }, replyCount: 2 }],
      });
      const el = await setup(false);
      expect(footer(el)).toContain('Tu conversación con Ana Castillo (2)');
    });

    it('keeps "Respuestas (n)" in a PUBLIC channel and shows no manager figures', async () => {
      api.channel.mockResolvedValueOnce({ ...detail, posts: [{ ...detail.posts[0], replyCount: 2 }] });
      const el = await setup(false);
      expect(footer(el)).toContain('Respuestas (2)');
      expect(footer(el)).not.toContain('por responder');
      expect(el.querySelector('ui-meter')).toBeNull();
    });
  });
});
