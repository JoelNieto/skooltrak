import { Confirmation, Toast } from '#/ui';
import { ChannelDetail, ChannelSummary } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Store from '../core/store';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import Channel from './channel';
import ChannelForm from './channel-form';
import ChannelMembersPage from './channel-members';
import { ChannelReceipts, ChannelReplies } from './channel-replies';
import Channels from './channels';
import { managerRepliesLabel, reachSentence } from './channels-model';
import { channelsEn } from './i18n/channels.en';
import { channelsEs } from './i18n/channels.es';
import { CHANNELS_TEXTS } from './i18n/channels.texts';

const API = '/api/v1/communication';
const SPANISH = differing(channelsEs, channelsEn);

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();
const later = (days: number) => new Date(Date.now() + days * 24 * HOUR).toISOString();

const summary = (over: Partial<ChannelSummary> = {}): ChannelSummary => ({
  id: 'c1',
  scope: 'CLASS_GROUP',
  organizationId: 'org',
  targetName: '6.° A',
  schoolId: 's',
  schoolName: 'Liceo',
  studyPlanId: null,
  classGroupId: 'g',
  courseId: null,
  assignmentId: null,
  assignmentKey: null,
  closesAt: null,
  name: 'Sexto A',
  description: '',
  audienceStudents: true,
  audienceParents: true,
  studentsCanReply: false,
  parentsCanReply: true,
  replyVisibility: 'PRIVATE',
  archived: false,
  role: 'MANAGER',
  unread: 0,
  toAnswer: 1,
  lastPostAt: ago(1),
  lastPostPreview: 'Gira al Biomuseo',
  lastPostAuthor: { id: 'me', name: 'Ana Pérez' },
  lastPost: { author: { id: 'me', name: 'Ana Pérez' }, requiresConfirmation: true, stats: { audience: 31, read: 24, confirmed: 18 } },
  unconfirmedPosts: 1,
  reach: { students: 1, parents: 7 },
  courseColor: null,
  courseIcon: null,
  children: [],
  ...over,
});

const detail = (over: Partial<ChannelDetail> = {}): ChannelDetail =>
  ({
    ...summary(),
    canReply: true,
    posts: [
      {
        id: 'p1',
        author: { id: 'me', name: 'Ana Pérez' },
        body: 'Gira al Biomuseo',
        mentions: [],
        createdAt: ago(2),
        requiresConfirmation: true,
        pinned: true,
        readAt: null,
        confirmedAt: null,
        replyCount: 1,
        conversations: 1,
        toAnswer: 1,
        stats: { audience: 31, read: 24, confirmed: 18 },
      },
    ],
    ...over,
  }) as ChannelDetail;

const attention = {
  toAnswer: {
    total: 3,
    items: [
      { channelId: 'c1', channelName: 'Sexto A', postId: 'p1', author: { id: 'u', name: 'Luis' }, preview: '¿Hora?', createdAt: ago(30), threadUserId: 'u' },
    ],
  },
  unconfirmed: [{ channelId: 'c1', channelName: 'Sexto A', postId: 'p1', preview: 'Gira', confirmed: 1, audience: 4 }],
};

describe('Channels in English and Spanish (LOC-001-S12)', () => {
  let fixture: ComponentFixture<unknown>;
  const auth = {
    hasPermission: () => true,
    isParent: () => false,
    isStudent: () => false,
    isTeacher: () => false,
    meId: () => 'me',
    user: () => ({ userId: 'me' }),
    userInitials: () => 'AP',
  };
  const showSuccess = vi.fn();

  beforeEach(() => {
    showSuccess.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: auth },
        { provide: Store, useValue: { currentSchool: () => ({ id: 's' }) } },
        { provide: Toast, useValue: { showSuccess, showError: vi.fn() } },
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

  async function render(component: Type<unknown>, answers: Record<string, unknown>, inputs: Record<string, unknown> = {}) {
    const created = TestBed.createComponent(component);
    fixture = created;
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }

  it('writes counts of one and of several, in both languages @FR-LOC-001.7', async () => {
    const t = TestBed.inject(I18n).area(CHANNELS_TEXTS);
    const counts = () => [
      managerRepliesLabel('PRIVATE', 1, 1, t),
      managerRepliesLabel('PRIVATE', 2, 2, t),
      managerRepliesLabel('PUBLIC', 1, 1, t),
      managerRepliesLabel('PUBLIC', 2, 2, t),
      reachSentence({ students: 31, parents: 1 }, t),
      reachSentence({ students: null, parents: 2 }, t),
    ];
    expect(counts()).toEqual([
      '1 conversación',
      '2 conversaciones',
      '1 respuesta',
      '2 respuestas',
      'Llega a 31 estudiantes y 1 acudiente',
      'Llega a 2 acudientes',
    ]);
    await speakEnglish();
    expect(counts()).toEqual([
      '1 conversation',
      '2 conversations',
      '1 reply',
      '2 replies',
      'Reaches 31 students and 1 guardian',
      'Reaches 2 guardians',
    ]);
  });

  describe('the list', () => {
    const answers = {
      [`${API}/channels`]: [summary()],
      [`${API}/channels/attention`]: attention,
    };

    it('reads in Spanish, with one channel @FR-LOC-001.7', async () => {
      await render(Channels, answers);
      shows('Canales', 'Nuevo canal', '1 canal', 'Grupos', '1 por responder', 'Leído 24 de 31', 'Confirmado 18', 'Ver las 3', 'Tú:');
      shows('Grupo · 6.° A · Estudiantes y acudientes · Responden acudientes, en privado');
    });

    it('switches to English while open, with names as written @BR-LOC-001.8', async () => {
      await render(Channels, answers);
      await speakEnglish();
      await serve(fixture, answers);
      shows('Channels', 'New channel', '1 channel', 'Groups', '1 to answer', 'Read 24 of 31', 'Confirmed 18', 'View all (3)', 'You:');
      shows('Group · 6.° A · Students and guardians · Guardians can reply, privately', 'Sexto A', 'Gira al Biomuseo');
      inEnglish();
    });

    it('counts several channels', async () => {
      await speakEnglish();
      await render(Channels, { ...answers, [`${API}/channels`]: [summary(), summary({ id: 'c2' })] });
      shows('2 channels');
      inEnglish();
    });

    it('says it could not be loaded, and retries', async () => {
      await speakEnglish();
      await render(Channels, { [`${API}/channels`]: new Failure() });
      shows('Couldn’t load the channels', 'Try again');
      inEnglish();
      click('Try again');
      await serve(fixture, answers);
      shows('1 channel');
    });
  });

  it('says "View" for a single reply waiting', async () => {
    await speakEnglish();
    await render(Channels, {
      [`${API}/channels`]: [summary()],
      [`${API}/channels/attention`]: { ...attention, toAnswer: { ...attention.toAnswer, total: 1 } },
    });
    shows('| View |');
    expect(screen()).not.toContain('View all');
  });

  describe('a channel', () => {
    const answers = { [`${API}/channels/c1`]: detail(), [`${API}/channels`]: [summary()] };

    it('reads in Spanish for its manager @FR-LOC-001.7', async () => {
      await render(Channel, answers, { id: 'c1' });
      shows('1 estudiante · 7 acudientes', 'Fijado', 'Pide confirmación', 'Leído 24 de 31', 'Confirmado 18 de 31');
      shows('Ver quién falta (13)', 'Ver detalle', '1 conversación', '· 1 por responder');
    });

    it('switches to English while open @FR-LOC-001.7 @BR-LOC-001.8', async () => {
      await render(Channel, answers, { id: 'c1' });
      await speakEnglish();
      await serve(fixture, answers);
      shows('1 student · 7 guardians', 'Pinned', 'Asks for confirmation', 'Read 24 of 31', 'Confirmed 18 of 31');
      shows('See who’s missing (13)', 'View details', '1 conversation', '· 1 to answer');
      shows('Gira al Biomuseo', 'Post by Ana Pérez');
      inEnglish();
    });

    it('reads in English for a member, with whole sentences for confirming', async () => {
      await speakEnglish();
      const member = detail({ role: 'MEMBER', replyVisibility: 'PRIVATE', reach: null });
      member.posts[0] = { ...member.posts[0], stats: undefined, replyCount: 2 };
      await render(Channel, { ...answers, [`${API}/channels/c1`]: member }, { id: 'c1' });
      shows('Ana Pérez asks you to confirm you’ve read this.', 'Confirm you’ve read it', 'Your conversation with Ana Pérez (2)');
      inEnglish();
    });

    it('says the other channels could not be listed, and retries', async () => {
      await speakEnglish();
      await render(Channel, { ...answers, [`${API}/channels`]: new Failure() }, { id: 'c1' });
      shows('Couldn’t load the channels', 'Try again');
      inEnglish();
      click('Try again');
      await serve(fixture, answers);
      expect(screen()).not.toContain('Couldn’t load the channels');
      shows('Sexto A');
    });

    it('keeps the channel, the rail and the draft when a poll fails', async () => {
      await speakEnglish();
      await render(Channel, answers, { id: 'c1' });
      const channel = fixture.componentInstance as Channel;
      channel.draft.set('Halfway');
      channel.detail.reload();
      channel.channels.reload();
      await serve(fixture, { [`${API}/channels/c1`]: new Failure(), [`${API}/channels`]: new Failure() });
      shows('Gira al Biomuseo', 'Sexto A');
      expect(screen()).not.toContain('Couldn’t load');
      expect(element().querySelector('lib-composer')).not.toBeNull();
      expect(channel.draft()).toBe('Halfway');
      channel.detail.reload();
      await serve(fixture, { [`${API}/channels/c1`]: new Failure(404) });
      shows('Channel not available');
    });

    it('asks in English before deleting a post', async () => {
      await speakEnglish();
      const confirm = vi.spyOn(TestBed.inject(Confirmation), 'confirm').mockReturnValue(of(false));
      await render(Channel, answers, { id: 'c1' });
      element().querySelector<HTMLButtonElement>('[aria-label="Delete post"]')?.click();
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete post',
          message: 'Members will no longer see it. This can’t be undone.',
          confirmText: 'Delete',
        }),
      );
    });

    it('says when a question channel closed', async () => {
      await speakEnglish();
      const closed = detail({ archived: true, closesAt: '2026-03-10T15:00:00.000Z' });
      await render(Channel, { ...answers, [`${API}/channels/c1`]: closed }, { id: 'c1' });
      shows('This question channel closed on Mar 10, 2026: you can read it');
      inEnglish();
    });

    it("shows a refused post's reason, then our own text after a switch @FR-LOC-001.9", async () => {
      await speakEnglish();
      await render(Channel, answers, { id: 'c1' });
      const channel = fixture.componentInstance as Channel;
      const sent = channel.publish({ body: 'Hi', requiresConfirmation: false });
      TestBed.inject(HttpTestingController)
        .expectOne(`${API}/channels/c1/posts`)
        .flush({ message: 'This channel is archived' }, { status: 403, statusText: 'Forbidden' });
      await sent;
      expect(channel.publishError()).toBe('This channel is archived');
      const i18n = TestBed.inject(I18n);
      i18n.activate('es');
      expect(channel.publishError()).toBe('Algo salió mal. Inténtalo de nuevo.');
    });

    it.each([
      [404, 'Channel not available', 'It doesn’t exist or you’re no longer part of it.'],
      [500, 'Couldn’t load the channel', 'Check your connection and try again.'],
    ])('says it could not be opened (%i), and retries', async (status, title, hint) => {
      await speakEnglish();
      await render(Channel, { ...answers, [`${API}/channels/c1`]: new Failure(status) }, { id: 'c1' });
      shows(title, hint);
      inEnglish();
      click('Try again');
      await serve(fixture, answers);
      shows('Gira al Biomuseo');
    });
  });

  describe('the form', () => {
    const targets = { [`${API}/channels/targets`]: [{ id: 't', name: '6.° A', context: null }] };

    it('reads in Spanish @FR-LOC-001.7', async () => {
      await render(ChannelForm, targets);
      shows('Nuevo canal', 'Nivel', 'A quién se dirige el canal.', 'Audiencia', 'Crear canal', 'Selecciona…');
    });

    it('switches to English while open', async () => {
      await render(ChannelForm, targets);
      await speakEnglish();
      await serve(fixture, targets);
      shows('New channel', 'Level', 'Who the channel is for.', 'Audience', 'Create channel', 'Select…', 'Course', 'Study plan');
      inEnglish();
    });

    it('says the channel to edit could not be loaded, without a blank form, and retries', async () => {
      await speakEnglish();
      await render(ChannelForm, { [`${API}/channels/c1`]: new Failure() }, { id: 'c1' });
      shows('Couldn’t load the channel', 'Try again');
      expect(element().querySelector('form')).toBeNull();
      inEnglish();
      click('Try again');
      await serve(fixture, { [`${API}/channels/c1`]: detail() });
      shows('Edit channel', 'Archive channel', 'Who sees the replies?');
      inEnglish();
    });

    it('says the groups or courses could not be loaded, and retries', async () => {
      await speakEnglish();
      await render(ChannelForm, { [`${API}/channels/targets`]: new Failure() });
      shows('Couldn’t load the options.');
      click('Try again');
      await serve(fixture, targets);
      expect(screen()).not.toContain('Couldn’t load the options.');
    });

    it("shows a refusal's reason @FR-LOC-001.9", async () => {
      await speakEnglish();
      await render(ChannelForm, { [`${API}/channels/c1`]: detail() }, { id: 'c1' });
      click('Archive channel');
      await serve(fixture, { [`${API}/channels/c1`]: new Failure(403, { message: 'You can’t manage this channel' }) });
      shows('You can’t manage this channel');
    });

    it('confirms an archived channel in English', async () => {
      await speakEnglish();
      await render(ChannelForm, { [`${API}/channels/c1`]: detail() }, { id: 'c1' });
      click('Archive channel');
      await serve(fixture, { [`${API}/channels/c1`]: detail({ archived: true }) });
      expect(showSuccess).toHaveBeenCalledWith('Channel archived');
      shows('Reopen channel');
    });
  });

  describe('the members', () => {
    const members = {
      channelName: 'Sexto A',
      students: [{ userId: 's1', name: 'Beto', kind: 'STUDENT', group: '6.° A', children: [] }],
      parents: [
        { userId: 'p1', name: 'Rosa', kind: 'PARENT', group: null, children: [{ id: '1', name: 'Beto' }] },
        { userId: 'p2', name: 'Iván', kind: 'PARENT', group: null, children: [] },
      ],
    };
    const answers = { [`${API}/channels/c1/members`]: members };

    it('reads in Spanish, then in English @FR-LOC-001.7', async () => {
      await render(ChannelMembersPage, answers, { id: 'c1' });
      shows('Miembros', 'Llega a 1 estudiante y 2 acudientes', 'Estudiante · 6.° A', 'Acudiente de Beto');
      await speakEnglish();
      await serve(fixture, answers);
      shows('Members', 'Reaches 1 student and 2 guardians', 'Student · 6.° A', 'Guardian of Beto', 'Guardians');
      inEnglish();
    });

    it('says they could not be loaded', async () => {
      await speakEnglish();
      await render(ChannelMembersPage, { [`${API}/channels/c1/members`]: new Failure() }, { id: 'c1' });
      shows('Couldn’t load the members', 'Try again');
      inEnglish();
    });
  });

  describe('the replies and receipts', () => {
    const inputs = { channelId: 'c1', postId: 'p1' };
    const REPLIES = `${API}/channels/c1/posts/p1/replies`;
    const RECEIPTS = `${API}/channels/c1/posts/p1/receipts`;
    const threads = [
      {
        member: { id: 'u', name: 'Rosa' },
        replies: [{ id: 'r', author: { id: 't', name: 'Ana Pérez' }, body: 'Sí', mentions: [], createdAt: ago(1), fromManager: true }],
      },
    ];
    const receipts = [
      { user: { id: 'p', name: 'Rosa' }, kind: 'PARENT', students: ['Beto', 'Ana'], readAt: null, confirmedAt: null },
    ];

    it('reads the replies in Spanish, then in English @FR-LOC-001.7', async () => {
      await render(ChannelReplies, { [REPLIES]: threads }, { ...inputs, manager: true, canReply: true });
      shows('Ana Pérez · Administrador del canal', 'Conversación privada con Rosa · solo la ven Rosa y los docentes del canal');
      await speakEnglish();
      await serve(fixture, {});
      shows('Ana Pérez · Channel manager', 'Private conversation with Rosa · only Rosa and the channel’s teachers see it');
      inEnglish();
    });

    it('says there are no replies yet, in English', async () => {
      await speakEnglish();
      await render(ChannelReplies, { [REPLIES]: [] }, inputs);
      shows('No replies yet.');
      inEnglish();
    });

    it('says the replies could not be loaded, and retries', async () => {
      await speakEnglish();
      await render(ChannelReplies, { [REPLIES]: new Failure() }, inputs);
      shows('Couldn’t load the replies.');
      inEnglish();
      click('Try again');
      await serve(fixture, { [REPLIES]: threads });
      shows('Ana Pérez · Channel manager');
    });

    it('reads the receipts in Spanish, then in English', async () => {
      await render(ChannelReceipts, { [RECEIPTS]: receipts }, { ...inputs, requiresConfirmation: true });
      shows('Todos (1)', 'Sin confirmar (1)', 'Acudiente de Beto, Ana');
      await speakEnglish();
      await serve(fixture, {});
      shows('All (1)', 'Not confirmed (1)', 'Guardian of Beto, Ana', 'Name', 'Confirmed');
      inEnglish();
    });

    it('says the receipts could not be loaded, and retries', async () => {
      await speakEnglish();
      await render(ChannelReceipts, { [RECEIPTS]: new Failure() }, inputs);
      shows('Couldn’t load the details.');
      inEnglish();
      click('Try again');
      await serve(fixture, { [RECEIPTS]: receipts });
      shows('All (1)');
    });
  });
});
