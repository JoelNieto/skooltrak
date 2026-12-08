import type { ChannelReplyThread, ChannelReplyVisibilityKey } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { ChannelReplies } from './channel-replies';
import { CommunicationApi } from './communication-api';

const reply = (id: string, body: string) => ({
  id,
  body,
  author: { id: 'u-' + id, name: 'Alguien' },
  fromManager: false,
  createdAt: '2026-11-20T10:00:00Z',
});

/** COM-005 FR .8 / .9: the reply box of a post and the line that says who will see the reply. */
describe('ChannelReplies', () => {
  let fixture: ComponentFixture<ChannelReplies>;
  const api = { replies: vi.fn(), reply: vi.fn() };

  async function setup(inputs: { manager: boolean; visibility: ChannelReplyVisibilityKey }, threads: ChannelReplyThread[]) {
    api.replies.mockResolvedValue(threads);
    await TestBed.configureTestingModule({
      imports: [ChannelReplies],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: api },
        { provide: Auth, useValue: { user: () => ({ userId: 'me' }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ChannelReplies);
    fixture.componentRef.setInput('channelId', 'c1');
    fixture.componentRef.setInput('postId', 'p1');
    fixture.componentRef.setInput('canReply', true);
    fixture.componentRef.setInput('manager', inputs.manager);
    fixture.componentRef.setInput('visibility', inputs.visibility);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const notes = (el: HTMLElement) => [...el.querySelectorAll('.lib-composer-audience')].map((n) => n.textContent?.trim());

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => TestBed.resetTestingModule());

  it('a member in a PRIVATE channel: only the teachers see the reply @FR-COM-005.9', async () => {
    const el = await setup({ manager: false, visibility: 'PRIVATE' }, [{ member: null, replies: [] }]);
    expect(notes(el)).toEqual(['Tu respuesta solo la ven los docentes del canal']);
  });

  it('a member in a PUBLIC channel: every member sees the reply @FR-COM-005.9', async () => {
    const el = await setup({ manager: false, visibility: 'PUBLIC' }, [{ member: null, replies: [reply('r1', 'Hola')] }]);
    expect(notes(el)).toEqual(['Todos los miembros del canal ven tu respuesta']);
  });

  it("a manager in a member's private conversation names the member twice @FR-COM-005.9", async () => {
    const el = await setup({ manager: true, visibility: 'PRIVATE' }, [
      { member: { id: 'm1', name: 'Mamá de Sofía R.' }, replies: [reply('r1', 'Hola')] },
    ]);
    expect(notes(el)).toEqual(['Conversación privada con Mamá de Sofía R. · solo la ven Mamá de Sofía R. y los docentes del canal']);
    expect(el.querySelector('[role=textbox]')?.getAttribute('aria-label')).toBe('Responder a Mamá de Sofía R.…');
  });

  it('a manager replying in a PUBLIC channel gets the PUBLIC line @FR-COM-005.9', async () => {
    const el = await setup({ manager: true, visibility: 'PUBLIC' }, [{ member: null, replies: [reply('r1', 'Hola')] }]);
    expect(notes(el)).toEqual(['Todos los miembros del canal ven tu respuesta']);
  });

  it('uses the reply size composer with the 5,000 character limit @FR-COM-005.8', async () => {
    const el = await setup({ manager: false, visibility: 'PUBLIC' }, [{ member: null, replies: [] }]);
    expect(el.querySelector('lib-composer[data-size=reply]')).not.toBeNull();
    expect(el.querySelector('lib-thread-composer')).toBeNull();
    expect([...el.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['Formato', 'Enviar']));
  });

  it('keeps the draft and shows the error when the server fails; clears it once saved @FR-COM-005.8', async () => {
    const el = await setup({ manager: false, visibility: 'PUBLIC' }, [{ member: null, replies: [] }]);
    const cmp = fixture.componentInstance;
    api.reply.mockRejectedValueOnce(new Error('boom'));
    cmp.setDraft(undefined, 'Hola');
    await cmp.send('Hola');
    fixture.detectChanges();
    expect(cmp.drafts()['public']).toBe('Hola');
    expect(el.querySelector('.lib-composer-error')).not.toBeNull();
    api.reply.mockResolvedValueOnce({});
    await cmp.send('Hola');
    expect(cmp.drafts()['public']).toBe('');
    expect(cmp.errors()['public']).toBeNull();
  });
});
