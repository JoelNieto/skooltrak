import type { ChannelReceipt, ChannelReplyThread, ChannelReplyVisibilityKey } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { ChannelReceipts, ChannelReplies } from './channel-replies';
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
        provideI18n(),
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

  it("names the reply box in the reader's language, without a reload @FR-LOC-001.7", async () => {
    const el = await setup({ manager: true, visibility: 'PRIVATE' }, [
      { member: { id: 'm1', name: 'Ana' }, replies: [reply('r1', 'Hola')] },
    ]);
    const i18n = TestBed.inject(I18n);

    await i18n.load('en');
    i18n.activate('en');
    fixture.detectChanges();
    await fixture.whenStable();

    const box = el.querySelector('[role=textbox]');
    expect(box?.getAttribute('aria-label')).toBe('Reply to Ana…');
    expect(box?.getAttribute('aria-placeholder')).toBe('Reply to Ana…');
    i18n.activate('es');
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

/** COM-005 FR .16: the receipts list, opened on who is missing. */
describe('ChannelReceipts', () => {
  const person = (id: string, readAt: string | null, confirmedAt: string | null): ChannelReceipt => ({
    user: { id, name: `Persona ${id}` },
    kind: 'PARENT',
    students: [],
    readAt,
    confirmedAt,
  });
  const receipts = [
    person('a', '2026-11-20T10:00:00Z', '2026-11-20T10:05:00Z'),
    person('b', '2026-11-20T10:00:00Z', null),
    person('c', null, null),
  ];
  const api = { receipts: vi.fn().mockResolvedValue(receipts) };

  async function setup(inputs: { requiresConfirmation: boolean; missingOnly?: boolean }) {
    await TestBed.configureTestingModule({
      imports: [ChannelReceipts],
      providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), { provide: CommunicationApi, useValue: api }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChannelReceipts);
    fixture.componentRef.setInput('channelId', 'c1');
    fixture.componentRef.setInput('postId', 'p1');
    fixture.componentRef.setInput('requiresConfirmation', inputs.requiresConfirmation);
    if (inputs.missingOnly !== undefined) fixture.componentRef.setInput('missingOnly', inputs.missingOnly);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, names: () => [...el.querySelectorAll('tbody tr td:first-child .text-ink-strong')].map((n) => n.textContent) };
  }

  it('lists everyone by default, so the ?view=receipts link keeps working @FR-COM-005.16', async () => {
    const { names } = await setup({ requiresConfirmation: true });
    expect(names()).toEqual(['Persona a', 'Persona b', 'Persona c']);
  });

  it('opens on the members who have not confirmed, and goes back to everyone @FR-COM-005.16', async () => {
    const { fixture, el, names } = await setup({ requiresConfirmation: true, missingOnly: true });
    expect(names()).toEqual(['Persona b', 'Persona c']);
    (el.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(names()).toEqual(['Persona a', 'Persona b', 'Persona c']);
  });

  it('opens on the members who have not read when the post asks for no confirmation @FR-COM-005.16', async () => {
    const { names } = await setup({ requiresConfirmation: false, missingOnly: true });
    expect(names()).toEqual(['Persona c']);
  });
});
