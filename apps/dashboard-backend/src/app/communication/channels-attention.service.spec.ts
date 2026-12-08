import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ChannelsService } from './channels.service';

/** COM-005-S05: *Esperan tu respuesta* and *Falta confirmar* (FR .13, BR .6). Org-1: group G1 with 2 students and 1 parent. */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');

const NOW = Date.now();
const hours = (n: number) => new Date(NOW - n * 60 * 60 * 1000);
const day = (n: number) => hours(n * 24);
const ana = { id: 'u-admin', name: 'Ana Pérez', firstName: 'Ana', lastName: 'Pérez' };

const channel = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  organizationId: 'org-1',
  scope: 'CLASS_GROUP',
  schoolId: 'S1',
  studyPlanId: null,
  classGroupId: 'G1',
  courseId: null,
  assignmentId: null,
  name: id,
  description: '',
  audienceStudents: true,
  audienceParents: true,
  studentsCanReply: false,
  parentsCanReply: true,
  replyVisibility: 'PRIVATE',
  archivedAt: null,
  closesAt: null,
  organization: { name: 'Org' },
  school: { name: 'Escuela' },
  studyPlan: null,
  classGroup: { name: '6.° A' },
  course: null,
  assignment: null,
  ...over,
});

const placement = (organizationId: string) => ({
  id: 'x',
  firstName: 'A',
  fatherName: 'B',
  organizationId,
  schoolId: 'S1',
  classGroupId: 'G1',
  classGroup: { studyPlanId: 'P1' },
  courseEnrollments: [],
});
const students = [
  ...['u-s1', 'u-s2'].map((userId) => ({ ...placement('org-1'), userId })),
  { ...placement('org-2'), userId: 'u-other-s' },
];
const parents = [
  { userId: 'u-p1', organizationId: 'org-1', students: [placement('org-1')] },
  { userId: 'u-other-p', organizationId: 'org-2', students: [placement('org-2')] },
];

const reply = (id: string, channelId: string, postId: string, from: 'PARENT' | 'TEACHER', createdAt: Date, over: Record<string, unknown> = {}) => ({
  id,
  postId,
  authorId: from === 'PARENT' ? 'u-p1' : 'u-admin',
  threadUserId: null,
  createdAt,
  body: `**${id}** texto`,
  post: { channelId },
  author: { ...ana, id: from === 'PARENT' ? 'u-p1' : 'u-admin', role: { name: from } },
  ...over,
});

interface Setup {
  channels?: Record<string, unknown>[];
  replies?: ReturnType<typeof reply>[];
  posts?: Record<string, unknown>[];
  reads?: { postId: string; userId: string; confirmedAt: Date | null }[];
  teacherId?: string | null;
}

function setup({ channels = [], replies = [], posts = [], reads = [], teacherId = null }: Setup = {}) {
  const rows = [...channels, channel('CH-other-org', { organizationId: 'org-2' })];
  const orgOf = (where: { organizationId?: string | { in: string[] } }) =>
    typeof where.organizationId === 'string' ? [where.organizationId] : (where.organizationId?.in ?? []);
  const prisma = {
    teacher: { findFirst: jest.fn(async () => (teacherId ? { id: teacherId } : null)) },
    channel: {
      findMany: jest.fn(async ({ where }) =>
        where.id?.in?.length === 0 ? [] : rows.filter((c) => c.organizationId === where.organizationId),
      ),
    },
    student: { findMany: jest.fn(async ({ where }) => students.filter((s) => orgOf(where).includes(s.organizationId))) },
    parent: { findMany: jest.fn(async ({ where }) => parents.filter((p) => orgOf(where).includes(p.organizationId))) },
    channelPost: {
      // honours the query's channels and window, as the database would
      findMany: jest.fn(async ({ where }) =>
        posts.filter((p) => (where.channelId.in as string[]).includes(p.channelId as string) && (p.createdAt as Date) >= where.createdAt.gte),
      ),
    },
    channelPostRead: { findMany: jest.fn(async ({ where }) => reads.filter((r) => (where.postId.in as string[]).includes(r.postId))) },
    channelReply: {
      findMany: jest.fn(async ({ where }) =>
        where.id
          ? replies.filter((r) => (where.id.in as string[]).includes(r.id))
          : replies.filter((r) => (where.post.channelId.in as string[]).includes(r.post.channelId)),
      ),
    },
  };
  const queries = () =>
    Object.values(prisma).reduce((n, model) => n + Object.values(model).reduce((m, fn) => m + fn.mock.calls.length, 0), 0);
  return { service: new ChannelsService(prisma as never, noMentions), prisma, queries };
}

describe('ChannelsService.attention (COM-005-S05)', () => {
  it('lists the oldest waiting replies first, the total and their details @FR-COM-005.13', async () => {
    const { service } = setup({
      channels: [channel('A'), channel('B'), channel('C')],
      replies: [
        reply('r1', 'A', 'PA', 'PARENT', hours(30)),
        reply('r2', 'B', 'PB', 'PARENT', hours(20)),
        reply('r3', 'C', 'PC', 'PARENT', hours(10)),
        reply('r4', 'A', 'PA2', 'PARENT', hours(5)),
        reply('r5', 'B', 'PB2', 'PARENT', hours(1)),
      ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    });
    const result = await service.attention(admin, 3);
    expect(result.toAnswer.total).toBe(5);
    expect(result.toAnswer.items.map((i) => i.postId)).toEqual(['PA', 'PB', 'PC']);
    expect(result.toAnswer.items[0]).toEqual({
      channelId: 'A',
      channelName: 'A',
      postId: 'PA',
      threadUserId: null,
      author: { id: 'u-p1', name: 'Ana Pérez' },
      preview: 'r1 texto',
      createdAt: hours(30).toISOString(),
    });
    expect((await service.attention(admin, 1)).toAnswer.items).toHaveLength(1);
  });

  it('tells PRIVATE conversations from PUBLIC threads @BR-COM-003.12', async () => {
    const { service } = setup({
      channels: [channel('PRIV'), channel('PUB', { replyVisibility: 'PUBLIC' })],
      replies: [
        reply('a1', 'PRIV', 'P1', 'PARENT', hours(50), { threadUserId: 'u-p1' }),
        reply('a2', 'PRIV', 'P1', 'PARENT', hours(40), { threadUserId: 'u-p1' }), // same conversation: one item, since a1
        reply('b1', 'PRIV', 'P1', 'PARENT', hours(39), { threadUserId: 'u-p2', authorId: 'u-p2' }),
        reply('b2', 'PRIV', 'P1', 'TEACHER', hours(38), { threadUserId: 'u-p2' }), // answered
        reply('c1', 'PUB', 'P2', 'PARENT', hours(37)),
        reply('c2', 'PUB', 'P2', 'TEACHER', hours(36)), // answers c1
        reply('c3', 'PUB', 'P2', 'PARENT', hours(2)),
        reply('c4', 'PUB', 'P2', 'PARENT', hours(1)),
      ],
    });
    const { toAnswer } = await service.attention(admin, 10);
    expect(toAnswer.total).toBe(3);
    expect(toAnswer.items.map((i) => [i.channelId, i.threadUserId, i.preview])).toEqual([
      ['PRIV', 'u-p1', 'a1 texto'],
      ['PUB', null, 'c3 texto'],
      ['PUB', null, 'c4 texto'],
    ]);
  });

  it('lists up to 5 posts of the last 30 days that someone has not confirmed, newest first @BR-COM-005.6', async () => {
    const post = (id: string, channelId: string, createdAt: Date) => ({ id, channelId, body: `_${id}_ pide`, createdAt });
    const { service } = setup({
      channels: [channel('A'), channel('B')],
      posts: [
        post('P-old', 'A', day(40)), // outside the window
        post('P-3d', 'A', day(3)),
        post('P-1d', 'B', day(1)),
        post('P-done', 'B', day(2)), // everyone confirmed
        ...[4, 5, 6, 7, 8].map((n) => post(`P-${n}d`, 'A', day(n))),
      ],
      reads: [
        { postId: 'P-3d', userId: 'u-s1', confirmedAt: day(2) },
        { postId: 'P-3d', userId: 'u-outsider', confirmedAt: day(2) }, // not in the audience
        ...['u-s1', 'u-s2', 'u-p1'].map((userId) => ({ postId: 'P-done', userId, confirmedAt: day(1) })),
        { postId: 'P-old', userId: 'u-s1', confirmedAt: null },
      ],
    });
    const { unconfirmed } = await service.attention(admin);
    expect(unconfirmed.map((p) => p.postId)).toEqual(['P-1d', 'P-3d', 'P-4d', 'P-5d', 'P-6d']);
    expect(unconfirmed[1]).toEqual({
      channelId: 'A',
      channelName: 'A',
      postId: 'P-3d',
      preview: 'P-3d pide',
      confirmed: 1,
      audience: 3,
      createdAt: day(3).toISOString(),
    });
  });

  it('leaves out closed and archived channels @BR-COM-005.6', async () => {
    const { service } = setup({
      channels: [channel('OPEN'), channel('ARCH', { archivedAt: day(2) }), channel('CLOSED', { closesAt: day(1) })],
      replies: ['OPEN', 'ARCH', 'CLOSED'].map((id, i) => reply(`r${i}`, id, `P${i}`, 'PARENT', hours(30 - i))),
      posts: ['OPEN', 'ARCH', 'CLOSED'].map((id) => ({ id: `P-${id}`, channelId: id, body: 'x', createdAt: day(1) })),
    });
    const result = await service.attention(admin);
    expect(result.toAnswer.items.map((i) => i.channelId)).toEqual(['OPEN']);
    expect(result.toAnswer.total).toBe(1);
    expect(result.unconfirmed.map((p) => p.channelId)).toEqual(['OPEN']);
  });

  it("never shows another organization's channels @BR-COM-003.3", async () => {
    const { service } = setup({
      channels: [channel('A')],
      replies: [reply('r1', 'CH-other-org', 'PX', 'PARENT', hours(30)), reply('r2', 'A', 'PA', 'PARENT', hours(2))],
      posts: [{ id: 'PX', channelId: 'CH-other-org', body: 'x', createdAt: day(1) }],
    });
    const result = await service.attention(admin);
    expect(result.toAnswer.items.map((i) => i.channelId)).toEqual(['A']);
    expect(result.unconfirmed).toEqual([]);
  });

  it('is empty for a teacher who manages nothing, and for a parent @FR-COM-005.13', async () => {
    const empty = { toAnswer: { total: 0, items: [] }, unconfirmed: [] };
    const teacher = setup({ channels: [channel('A')], replies: [reply('r1', 'A', 'PA', 'PARENT', hours(30))], teacherId: null });
    expect(await teacher.service.attention(user('u-t', 'TEACHER'))).toEqual(empty);
    const family = setup({ channels: [channel('A')], replies: [reply('r1', 'A', 'PA', 'PARENT', hours(30))] });
    expect(await family.service.attention(user('u-p1', 'PARENT'))).toEqual(empty);
    expect(family.prisma.channelReply.findMany).not.toHaveBeenCalled();
  });

  it('runs the same queries for 3 channels and for 33 @COM-005 §8', async () => {
    const build = (extra: number) => {
      const ids = ['A', 'B', ...Array.from({ length: extra }, (_, i) => `X${i}`)];
      return setup({
        channels: ids.map((id) => channel(id)),
        replies: ids.map((id, i) => reply(`r${i}`, id, `P${i}`, 'PARENT', hours(30 - i * 0.1))),
        posts: ids.map((id) => ({ id: `P-${id}`, channelId: id, body: 'x', createdAt: day(1) })),
      });
    };
    const small = build(1);
    await small.service.attention(admin);
    const big = build(31);
    const result = await big.service.attention(admin);
    expect(result.toAnswer.total).toBe(33);
    // managed channels + replies + 4 figures (students, parents, asking posts, reads) + details of the oldest = 7
    expect(big.queries()).toBe(small.queries());
    expect(big.queries()).toBe(7);
  });
});
