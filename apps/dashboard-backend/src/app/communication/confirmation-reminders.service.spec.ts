jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('@/auth'),
  sendEmail: jest.fn(),
}));

import {
  ConfirmationRemindersService,
  dueRecipients,
  REMIND_AFTER_MS,
  reminderEmail,
} from './confirmation-reminders.service';

/**
 * COM-003-S05: one email reminder per member per post that asks for confirmation, 24 hours after it
 * was published (FR .21, BR .15). The audience of channel CH1 is u-ana and u-paula (their student and
 * parent records); u-teacher wrote the post.
 */
const now = new Date('2026-11-26T12:00:00Z');
const channel = {
  id: 'CH1',
  organizationId: 'org-1',
  scope: 'CLASS_GROUP',
  schoolId: 'S1',
  studyPlanId: null,
  classGroupId: 'G1',
  courseId: null,
  assignmentId: null,
  name: 'Avisos <7°A>',
  audienceStudents: true,
  audienceParents: true,
  archivedAt: null,
  closesAt: null,
  organization: { defaultLanguage: 'es' },
};
const person = (id: string, email: string) => ({
  id,
  email,
  name: null,
  firstName: id.replace('u-', ''),
  lastName: '',
});

function setup(
  opts: {
    confirmed?: string[];
    reminded?: string[];
    sendFails?: string[];
    languages?: Record<string, string>;
    defaultLanguage?: string;
    publishedAt?: Date;
  } = {},
) {
  const reminders: unknown[] = [];
  const sent: { to: string; subject: string; html: string }[] = [];
  const prisma = {
    channelPost: {
      findMany: jest.fn(async () => [
        {
          id: 'P1',
          authorId: 'u-teacher',
          createdAt: opts.publishedAt ?? new Date(now.getTime() - REMIND_AFTER_MS - 1),
          channel: { ...channel, organization: { defaultLanguage: opts.defaultLanguage ?? 'es' } },
        },
      ]),
    },
    student: {
      findMany: jest.fn(async () => [{ userId: 'u-ana', user: { name: null, firstName: 'Ana', lastName: 'E2E' } }]),
    },
    parent: {
      findMany: jest.fn(async () => [
        {
          userId: 'u-paula',
          user: { name: null, firstName: 'Paula', lastName: 'A' },
          students: [{ firstName: 'Ana', fatherName: 'E2E' }],
        },
      ]),
    },
    channelPostRead: { findMany: jest.fn(async () => (opts.confirmed ?? []).map((userId) => ({ userId }))) },
    channelPostReminder: {
      findMany: jest.fn(async () => (opts.reminded ?? []).map((userId) => ({ userId }))),
      create: jest.fn(async ({ data }) => reminders.push(data)),
    },
    user: {
      findMany: jest.fn(async ({ where }) =>
        [person('u-ana', 'ana@e2e.test'), person('u-paula', 'paula@e2e.test')]
          .filter((u) => where.id.in.includes(u.id))
          .map((u) => ({ ...u, language: opts.languages?.[u.id] ?? null })),
      ),
    },
  };
  const send = jest.fn(async (email: { to: string; subject: string; html: string }) => {
    if ((opts.sendFails ?? []).includes(email.to)) return { error: { message: 'rate limited' } };
    sent.push(email);
    return { data: { id: 'email-1' }, error: null };
  });
  return { service: new ConfirmationRemindersService(prisma as never, send), prisma, send, sent, reminders };
}

describe('Confirmation reminders (COM-003-S05)', () => {
  it('emails each member who hasn’t confirmed, once, and records it @FR-COM-003.21 @BR-COM-003.15', async () => {
    const { service, sent, reminders } = setup();
    await expect(service.remindDue(now)).resolves.toEqual({ sent: 2, failed: 0 });
    expect(sent.map((e) => e.to).sort()).toEqual(['ana@e2e.test', 'paula@e2e.test']);
    expect(reminders).toEqual([
      { postId: 'P1', userId: 'u-ana' },
      { postId: 'P1', userId: 'u-paula' },
    ]);
  });

  it('skips who confirmed and who was already reminded @BR-COM-003.15', async () => {
    const { service, sent } = setup({ confirmed: ['u-ana'], reminded: ['u-paula'] });
    await expect(service.remindDue(now)).resolves.toEqual({ sent: 0, failed: 0 });
    expect(sent).toEqual([]);
  });

  it('records nothing for a failed send, so it is retried next hour @BR-COM-003.15', async () => {
    const { service, reminders } = setup({ sendFails: ['paula@e2e.test'] });
    await expect(service.remindDue(now)).resolves.toEqual({ sent: 1, failed: 1 });
    expect(reminders).toEqual([{ postId: 'P1', userId: 'u-ana' }]);
  });

  it('only looks at posts asking for confirmation 24 h ago, in open channels @BR-COM-003.15 @BR-COM-003.11', async () => {
    const { service, prisma } = setup();
    await service.remindDue(now);
    const where = (prisma.channelPost.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0]
      .where;
    expect(where).toMatchObject({
      requiresConfirmation: true,
      deletedAt: null,
      createdAt: { lte: new Date(now.getTime() - REMIND_AFTER_MS) },
      channel: { archivedAt: null, OR: [{ closesAt: null }, { closesAt: { gt: now } }] },
    });
  });

  it('never reminds the author, nor anyone twice', () => {
    expect(dueRecipients(['a', 'b', 'b', 'author'], ['a'], [], 'author')).toEqual(['b']);
  });

  it('names the channel and the date, links to it, escapes them, and never copies the post (§8)', () => {
    const { subject, html, text } = reminderEmail({
      name: '<b>Paula</b> Díaz',
      channel: 'Avisos <7°A>',
      publishedAt: new Date('2026-11-25T12:00:00Z'),
      url: 'https://app.example/communication/channels/CH1',
      language: 'es',
    });
    expect(subject).toBe('Confirma la lectura en «Avisos <7°A>»');
    expect(html).toContain('Hola &lt;b&gt;Paula&lt;/b&gt;,');
    expect(html).not.toContain('<b>');
    expect(text).toContain('https://app.example/communication/channels/CH1');
    expect(html).toContain('«Avisos &lt;7°A&gt;»');
    expect(html).toContain('25 de noviembre de 2026');
    expect(html).toContain('href="https://app.example/communication/channels/CH1"');
    expect(html).not.toContain('<7°A>');
  });

  it('writes to each member in their own language, else the channel organization’s @FR-LOC-001.11 @BR-LOC-001.4', async () => {
    const { service, sent, prisma } = setup({ defaultLanguage: 'en', languages: { 'u-ana': 'es' } });
    await service.remindDue(now);
    expect(Object.fromEntries(sent.map((e) => [e.to, e.subject]))).toEqual({
      'ana@e2e.test': 'Confirma la lectura en «Avisos <7°A>»',
      'paula@e2e.test': 'Confirm that you read “Avisos <7°A>”',
    });
    // One query of each kind for the post, however many people it reminds.
    expect(prisma.channelPost.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.channelPost.findMany.mock.calls[0]).toMatchObject([
      { select: { channel: { include: { organization: { select: { defaultLanguage: true } } } } } },
    ]);
    expect(prisma.user.findMany.mock.calls[0][0]).toMatchObject({ select: { language: true } });
  });

  it('says Panama’s day for a post published at 8 p.m. there @BR-LOC-001.7', async () => {
    // 8 p.m. of November 24 in Panama is the 25th in UTC.
    const { service, sent } = setup({ publishedAt: new Date('2026-11-25T01:00:00Z'), languages: { 'u-paula': 'en' } });
    await service.remindDue(now);
    const [ana, paula] = sent;
    expect(ana.html).toContain('24 de noviembre de 2026');
    expect(paula.html).toContain('November 24, 2026');
  });
});
