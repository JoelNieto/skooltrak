import { ChannelDetail } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { Unread } from '../core/unread';
import { ChannelView } from './channel-view';

const detail = {
  id: 'c1',
  organizationId: 'org-a',
  schoolId: null,
  name: 'Avisos 7°',
  targetName: '7°A',
  archived: false,
  canReply: false,
  posts: [
    {
      id: 'p1',
      body: 'Reunión de padres el jueves',
      author: { id: 't', name: 'Tomás Docente' },
      createdAt: '2026-12-01T10:00:00Z',
      requiresConfirmation: true,
      pinned: false,
      readAt: null,
      confirmedAt: null,
      replyCount: 0,
      toAnswer: 0,
      conversations: 0,
      stats: null,
    },
  ],
} as unknown as ChannelDetail;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ChannelView (MOB-003-S02)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ChannelView>;
  let refresh: ReturnType<typeof vi.fn>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  async function open(overrides: Partial<ChannelDetail> = {}): Promise<HTMLElement> {
    refresh = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [ChannelView],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Unread, useValue: { refresh } },
        { provide: MySchools, useValue: { schools: signal([]) } },
        { provide: Session, useValue: { user: signal({ id: 'paula' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChannelView);
    fixture.componentRef.setInput('id', 'c1');
    await settle();
    http.expectOne('/api/v1/communication/channels/c1').flush({ ...detail, ...overrides });
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => http.verify());

  it('@FR-MOB-003.7 marks the channel read on opening, and refreshes the tab count', async () => {
    const el = await open();
    const read = http.expectOne('/api/v1/communication/channels/c1/read');
    expect(read.request.method).toBe('POST');
    read.flush({});
    await settle();
    expect(refresh).toHaveBeenCalled();
    expect(el.textContent).toContain('Reunión de padres el jueves');
  });

  it('still shows the posts when the read mark fails', async () => {
    const el = await open();
    http.expectOne('/api/v1/communication/channels/c1/read').flush({}, { status: 500, statusText: 'Error' });
    await settle();
    expect(el.textContent).toContain('Reunión de padres el jueves');
  });

  it('@FR-MOB-003.5 confirms reading a post that asks for it', async () => {
    const el = await open();
    http.expectOne('/api/v1/communication/channels/c1/read').flush({});
    await settle();

    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Confirmar lectura'))?.click();
    await settle();
    http.expectOne('/api/v1/communication/channels/c1/posts/p1/confirm').flush({});
    await settle();
    expect(el.querySelector('[data-testid="confirmed"]')?.textContent).toContain('Lectura confirmada');
  });

  it('@BR-MOB-003.5 shows a failed confirmation and lets the guardian retry', async () => {
    const el = await open();
    http.expectOne('/api/v1/communication/channels/c1/read').flush({});
    await settle();

    const button = () => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Confirmar lectura'));
    button()?.click();
    await settle();
    http.expectOne('/api/v1/communication/channels/c1/posts/p1/confirm').flush({}, { status: 500, statusText: 'Error' });
    await settle();
    expect(el.textContent).toContain('No se pudo confirmar');
    expect(button()).toBeTruthy();

    button()?.click();
    await settle();
    http.expectOne('/api/v1/communication/channels/c1/posts/p1/confirm').flush({});
    await settle();
    expect(el.querySelector('[data-testid="confirmed"]')).toBeTruthy();
  });

  describe('replies (MOB-003-S03)', () => {
    const repliesUrl = '/api/v1/communication/channels/c1/posts/p1/replies';
    const post = (replyCount: number) => [{ ...detail.posts[0], requiresConfirmation: false, replyCount }];
    const reply = (id: string, authorId: string, name: string, body: string, fromManager = false) => ({
      id,
      body,
      author: { id: authorId, name },
      fromManager,
      createdAt: '2026-12-02T10:00:00Z',
    });
    const toggle = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.replies-toggle');

    async function openWithReplies(overrides: Partial<ChannelDetail>): Promise<HTMLElement> {
      const el = await open(overrides);
      http.expectOne('/api/v1/communication/channels/c1/read').flush({});
      await settle();
      return el;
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

    function type(el: HTMLElement, text: string): void {
      const field = el.querySelector<HTMLTextAreaElement>('mob-composer textarea');
      if (!field) throw new Error('no composer');
      field.value = text;
      field.dispatchEvent(new Event('input'));
    }

    it('@FR-MOB-003.5 opens a post’s replies and sends one; it shows as hers and the count follows', async () => {
      const el = await openWithReplies({ canReply: true, replyVisibility: 'PRIVATE', posts: post(1) });
      expect(toggle(el)?.textContent?.trim()).toBe('1 respuesta · Responder');

      toggle(el)?.click();
      await settle();
      http.expectOne(repliesUrl).flush([{ member: { id: 'paula', name: 'Paula' }, replies: [reply('r1', 't', 'Tomás Docente', '¿Alguna duda?', true)] }]);
      await settle();
      expect(el.textContent).toContain('Solo tú y quienes administran el canal ven tus respuestas.');

      type(el, 'Sí, ¿a qué hora es?');
      await settle();
      el.querySelector<HTMLFormElement>('mob-composer form')?.dispatchEvent(new Event('submit'));
      await settle();
      const sent = http.expectOne(repliesUrl);
      expect(sent.request.method).toBe('POST');
      expect(sent.request.body).toEqual({ body: 'Sí, ¿a qué hora es?' });
      sent.flush({
        member: { id: 'paula', name: 'Paula' },
        replies: [reply('r1', 't', 'Tomás Docente', '¿Alguna duda?', true), reply('r2', 'paula', 'Paula', 'Sí, ¿a qué hora es?')],
      });
      await settle();

      const mine = el.querySelector('[data-reply="r2"]');
      expect(mine?.classList).toContain('mine');
      expect(mine?.textContent).toContain('Tú');
      expect(el.querySelector('[data-reply="r1"]')?.textContent).toContain('Docente');
      expect(toggle(el)?.textContent?.trim()).toBe('2 respuestas · Responder');
      expect(el.querySelector<HTMLTextAreaElement>('mob-composer textarea')?.value).toBe('');
    });

    it('@FR-ACA-003.9 "#" in a reply asks for the channel’s course and school', async () => {
      const el = await openWithReplies({ canReply: true, replyVisibility: 'PUBLIC', posts: post(1), courseId: 'course-1', schoolId: 'sch-1' });
      toggle(el)?.click();
      await settle();
      http.expectOne(repliesUrl).flush([{ member: null, replies: [reply('r1', 't', 'Tomás Docente', 'Hola', true)] }]);
      await settle();
      expect(await hashRequest(el, 'mob-composer textarea', http)).toEqual({ studentId: null, courseId: 'course-1', schoolId: 'sch-1' });
    });

    it('@BR-MOB-003.9 a failed reply keeps the text and says so', async () => {
      const el = await openWithReplies({ canReply: true, replyVisibility: 'PUBLIC', posts: post(0) });
      expect(toggle(el)?.textContent?.trim()).toBe('Responder');
      toggle(el)?.click();
      await settle();
      http.expectOne(repliesUrl).flush([{ member: null, replies: [] }]);
      await settle();
      expect(el.textContent).toContain('Todos en el canal ven las respuestas.');

      type(el, 'Gracias');
      await settle();
      el.querySelector<HTMLFormElement>('mob-composer form')?.dispatchEvent(new Event('submit'));
      await settle();
      http.expectOne(repliesUrl).flush({}, { status: 500, statusText: 'Error' });
      await settle();

      expect(el.querySelector('mob-composer [role="alert"]')?.textContent).toContain('No se pudo enviar. Intenta de nuevo.');
      expect(el.querySelector<HTMLTextAreaElement>('mob-composer textarea')?.value).toBe('Gracias');
    });

    it('offers no reply where parents can’t reply, only reading the replies there are', async () => {
      const el = await openWithReplies({ canReply: false, posts: post(2) });
      expect(toggle(el)?.textContent?.trim()).toBe('Ver 2 respuestas');
      toggle(el)?.click();
      await settle();
      http.expectOne(repliesUrl).flush([{ member: null, replies: [reply('r1', 't', 'Tomás Docente', 'Hola', true), reply('r2', 'x', 'Otra familia', 'Gracias')] }]);
      await settle();
      expect(el.querySelectorAll('[data-reply]').length).toBe(2);
      expect(el.querySelector('mob-composer')).toBeNull();
    });

    it('offers nothing on a post without replies where parents can’t reply', async () => {
      const el = await openWithReplies({ canReply: false, posts: post(0) });
      expect(toggle(el)).toBeNull();
    });
  });

  describe('mention chips (ACA-003-S04)', () => {
    const MENTION = {
      key: 'MAT7-12',
      assignmentId: 'A1',
      title: 'Guía 4: fracciones',
      courseName: 'Matemáticas 7°',
      courseId: 'C1',
      studentId: 'ana',
    };
    const repliesUrl = '/api/v1/communication/channels/c1/posts/p1/replies';

    it('@FR-ACA-003.7 a post shows the chip, and its replies too', async () => {
      const el = await open({
        canReply: true,
        replyVisibility: 'PUBLIC',
        posts: [{ ...detail.posts[0], requiresConfirmation: false, replyCount: 1, body: 'Se extiende #MAT7-12 hasta el viernes', mentions: [MENTION] }],
      });
      http.expectOne('/api/v1/communication/channels/c1/read').flush({});
      await settle();

      const post = el.querySelector('[data-post="p1"] .body');
      expect(post?.querySelector('a')?.getAttribute('href')).toBe('/courses/ana/C1/assignments/A1');
      expect(post?.textContent?.trim()).toBe('Se extiende MAT7-12 · Guía 4: fracciones hasta el viernes');
      expect(post?.querySelectorAll('p')).toHaveLength(1);

      el.querySelector<HTMLButtonElement>('.replies-toggle')?.click();
      await settle();
      http
        .expectOne(repliesUrl)
        .flush([
          {
            member: null,
            replies: [
              { id: 'r1', body: 'Gracias por MAT7-12', author: { id: 't', name: 'Tomás Docente' }, fromManager: true, createdAt: '2026-12-02T10:00:00Z', mentions: [MENTION] },
              { id: 'r2', body: 'Y MAT7-13', author: { id: 'x', name: 'Otra familia' }, fromManager: false, createdAt: '2026-12-02T11:00:00Z', mentions: [{ key: 'MAT7-13' }] },
            ],
          },
        ]);
      await settle();
      const first = el.querySelector('[data-reply="r1"] .reply-body');
      expect(first?.querySelector('a')?.getAttribute('href')).toBe('/courses/ana/C1/assignments/A1');
      expect(first?.textContent?.trim()).toBe('Gracias por MAT7-12 · Guía 4: fracciones');
      // No details for this reader: the plain key.
      const second = el.querySelector('[data-reply="r2"] .reply-body');
      expect(second?.querySelector('a')).toBeNull();
      expect(second?.textContent?.trim()).toBe('Y MAT7-13');
    });

    it('@FR-ACA-003.7 a post without mentions (older response) stays plain text', async () => {
      const el = await open();
      http.expectOne('/api/v1/communication/channels/c1/read').flush({});
      await settle();
      expect(el.querySelector('[data-post="p1"] a')).toBeNull();
      expect(el.querySelector('[data-post="p1"] .body')?.textContent?.trim()).toBe('Reunión de padres el jueves');
    });
  });
});
