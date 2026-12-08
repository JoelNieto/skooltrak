import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ChannelsService } from './channels.service';

/** COM-005-S08: `channels/recent` for managers (FR .18, BR .8). Org-1: group G1 with 2 students and 1 parent (3 accounts). */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const parent = user('u-p1', 'PARENT');

const NOW = Date.now();
const hours = (n: number) => new Date(NOW - n * 60 * 60 * 1000);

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
  audienceStudents: true,
  audienceParents: true,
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
const post = (id: string, ch: ReturnType<typeof channel>, ageHours: number, over: Record<string, unknown> = {}) => ({
  id,
  body: 'Texto',
  createdAt: hours(ageHours),
  requiresConfirmation: false,
  channelId: ch.id,
  authorId: 'u-admin',
  channel: ch,
  author: null,
  reads: [],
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

const reply = (postId: string, from: 'PARENT' | 'TEACHER', threadUserId: string | null = null) => ({
  postId,
  authorId: from === 'PARENT' ? 'u-p1' : 'u-admin',
  threadUserId,
  author: { role: { name: from } },
});

interface Setup {
  posts: ReturnType<typeof post>[];
  channels?: ReturnType<typeof channel>[];
  reads?: { postId: string; userId: string; confirmedAt: Date | null }[];
  replies?: ReturnType<typeof reply>[];
}

function setup({ posts, channels, reads = [], replies = [] }: Setup) {
  const rows = channels ?? [...new Map(posts.map((p) => [p.channelId, p.channel])).values()];
  const orgOf = (where: { organizationId?: string | { in: string[] } }) =>
    typeof where.organizationId === 'string' ? [where.organizationId] : (where.organizationId?.in ?? []);
  const prisma = {
    teacher: { findFirst: jest.fn(async () => null) },
    channel: {
      findMany: jest.fn(async ({ where }) =>
        rows.filter((c) => c.organizationId === where.AND[0].organizationId && (where.AND[1].id.in as string[]).includes(c.id)),
      ),
    },
    student: {
      findMany: jest.fn(async ({ where }) =>
        where.parents?.some?.userId === 'u-p1' ? [placement('org-1')] : students.filter((s) => orgOf(where).includes(s.organizationId)),
      ),
    },
    parent: { findMany: jest.fn(async ({ where }) => parents.filter((p) => orgOf(where).includes(p.organizationId))) },
    channelPost: {
      findMany: jest.fn(async ({ where }) =>
        where.channelId ? [] : [...posts].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      ),
      findFirst: jest.fn(async () => null),
    },
    channelPostRead: { findMany: jest.fn(async ({ where }) => reads.filter((r) => (where.postId.in as string[]).includes(r.postId))) },
    channelReply: {
      findMany: jest.fn(async ({ where }) => replies.filter((r) => (where.postId.in as string[]).includes(r.postId))),
    },
  };
  const queries = () =>
    Object.values(prisma).reduce((n, model) => n + Object.values(model).reduce((m, fn) => m + fn.mock.calls.length, 0), 0);
  return { service: new ChannelsService(prisma as never, noMentions), prisma, queries };
}

describe('ChannelsService.recent for managers (COM-005-S08)', () => {
  const A = channel('A');
  const B = channel('B', { replyVisibility: 'PUBLIC' });

  it('gives the read figures of managed posts, counting only the channel audience @FR-COM-005.18', async () => {
    const { service } = setup({
      posts: [post('P1', A, 1, { requiresConfirmation: true }), post('P2', A, 2)],
      reads: [
        { postId: 'P1', userId: 'u-s1', confirmedAt: hours(1) },
        { postId: 'P1', userId: 'u-p1', confirmedAt: null },
        { postId: 'P1', userId: 'u-other-s', confirmedAt: hours(1) }, // another organization
        { postId: 'P2', userId: 'u-s2', confirmedAt: null },
      ],
    });
    const [p1, p2] = await service.recent(admin, 3);
    expect(p1.stats).toEqual({ audience: 3, read: 2, confirmed: 1 });
    expect(p2.stats).toEqual({ audience: 3, read: 1, confirmed: 0 });
  });

  it("leaves another organization's channels without figures, never counting them @BR-COM-005.8", async () => {
    const foreign = channel('X', { organizationId: 'org-2' });
    const { service } = setup({
      posts: [post('P1', A, 1), post('PX', foreign, 2)],
      reads: [{ postId: 'PX', userId: 'u-other-s', confirmedAt: null }],
      replies: [reply('PX', 'PARENT')],
    });
    const [p1, px] = await service.recent(admin, 3);
    expect(p1.stats).toEqual({ audience: 3, read: 0, confirmed: 0 });
    expect([px.stats, px.toAnswer]).toEqual([null, 0]);
  });

  it('gives members no figures and runs no extra queries @BR-COM-005.8', async () => {
    const { service, prisma } = setup({ posts: [post('P1', A, 1)], replies: [reply('P1', 'PARENT')] });
    const [p1] = await service.recent(parent, 3);
    expect([p1.stats, p1.toAnswer]).toEqual([null, 0]);
    expect(prisma.channelReply.findMany).not.toHaveBeenCalled();
    expect(prisma.channelPostRead.findMany).not.toHaveBeenCalled();
  });

  it('counts PRIVATE conversations whose latest reply is the member\'s, per post @BR-COM-005.8', async () => {
    const { service } = setup({
      posts: [post('P1', A, 1), post('P2', A, 2)],
      replies: [
        reply('P1', 'PARENT', 'u-p1'),
        reply('P1', 'PARENT', 'u-p1'), // same conversation
        { ...reply('P1', 'PARENT', 'u-s1'), authorId: 'u-s1' },
        reply('P1', 'TEACHER', 'u-s1'), // answered
        reply('P2', 'PARENT', 'u-p1'),
        reply('P2', 'TEACHER', 'u-p1'), // answered
      ],
    });
    const [p1, p2] = await service.recent(admin, 3);
    expect([p1.toAnswer, p2.toAnswer]).toEqual([1, 0]);
  });

  it('counts PUBLIC member replies newer than the latest manager reply @BR-COM-005.8', async () => {
    const { service } = setup({
      posts: [post('P1', B, 1), post('P2', B, 2)],
      replies: [
        reply('P1', 'PARENT'),
        reply('P1', 'TEACHER'),
        reply('P1', 'PARENT'),
        reply('P1', 'PARENT'),
        reply('P2', 'PARENT'),
        reply('P2', 'TEACHER'),
      ],
    });
    const [p1, p2] = await service.recent(admin, 3);
    expect([p1.toAnswer, p2.toAnswer]).toEqual([2, 0]);
  });

  it('asks nothing of closed channels to answer', async () => {
    const closed = channel('C', { archivedAt: hours(5) });
    const { service } = setup({ posts: [post('P1', closed, 1)], replies: [reply('P1', 'PARENT', 'u-p1')] });
    expect((await service.recent(admin, 3))[0].toAnswer).toBe(0);
  });

  it('does not depend on the number of posts or channels for its queries', async () => {
    const few = setup({ posts: [post('P1', A, 1)] });
    await few.service.recent(admin, 3);
    const channels = ['A', 'B', 'C'].map((id) => channel(id));
    const many = setup({ posts: channels.flatMap((c, i) => [post(`${c.id}1`, c, i + 1), post(`${c.id}2`, c, i + 5)]) });
    await many.service.recent(admin, 3);
    expect(many.queries()).toBe(few.queries());
  });
});
