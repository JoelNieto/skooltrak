import type { ChannelDetail } from '@/shared';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Toast } from '#/ui';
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
  };

  async function setup(embedded: boolean, link: Record<string, string> = {}) {
    await TestBed.configureTestingModule({
      imports: [Channel],
      providers: [
        provideRouter([]),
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
    expect(el.textContent).toContain('Cierra el 04/12/2099');
  });

  it('says when a closed Q&A channel closed @FR-COM-003.18', async () => {
    api.channel.mockResolvedValueOnce({
      ...detail,
      scope: 'ASSIGNMENT',
      archived: true,
      closesAt: '2020-03-02T12:00:00Z',
    });
    const el = await setup(false);
    expect(el.textContent).toContain('Este canal de preguntas cerró el 02/03/2020');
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

  it('on its own page keeps the page header', async () => {
    const el = await setup(false);
    expect(el.querySelector('lib-page-header')).not.toBeNull();
    expect(el.textContent).not.toContain('Abrir en pantalla completa');
  });

  it('marks the posts read and tells the host (FR-COM-003.8)', async () => {
    const read = vi.fn();
    await TestBed.configureTestingModule({
      imports: [Channel],
      providers: [
        provideRouter([]),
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
});
