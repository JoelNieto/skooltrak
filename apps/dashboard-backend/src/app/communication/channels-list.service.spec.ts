import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ChannelsService } from './channels.service';

/**
 * COM-005-S04: the channels list. Org-1 has group G1 ("6.° A") with 3 students and 2 parents with an
 * account; course C1 (colour set, icon from its subject). Org-2 has a channel and students of its own.
 */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const parent = user('u-p1', 'PARENT');

const NOW = Date.now();
const day = (n: number) => new Date(NOW - n * 24 * 60 * 60 * 1000);
const author = { id: 'u-admin', name: 'Ana Pérez', firstName: 'Ana', lastName: 'Pérez' };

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

const course = { name: 'Matemáticas 7', color: 'INDIGO', icon: null, subject: { icon: 'sigma' } };
const placement = (organizationId: string, classGroupId = 'G1') => ({
  id: 'x',
  firstName: 'A',
  fatherName: 'B',
  organizationId,
  schoolId: 'S1',
  classGroupId,
  classGroup: { studyPlanId: 'P1' },
  courseEnrollments: [{ courseId: 'C1' }],
});

const students = [
  ...['u-s1', 'u-s2', 'u-s3'].map((userId) => ({ ...placement('org-1'), userId })),
  { ...placement('org-2'), userId: 'u-other-s' },
];
const parents = [
  ...['u-p1', 'u-p2'].map((userId) => ({ userId, organizationId: 'org-1', students: [placement('org-1')] })),
  { userId: 'u-other-p', organizationId: 'org-2', students: [placement('org-2')] },
];

/** `extra` more group channels, to show the query count doesn't depend on the number of channels. */
function setup(extra = 0) {
  const group = channel('CH-group');
  const rows = [
    group,
    channel('CH-course', { scope: 'COURSE', classGroupId: null, courseId: 'C1', course, name: 'Matemáticas 7' }),
    channel('CH-assignment', {
      scope: 'ASSIGNMENT',
      classGroupId: null,
      courseId: 'C1',
      assignmentId: 'A1',
      course,
      assignment: { key: 'MAT7-12', title: 'Guía', dates: [{ classGroupId: 'G1' }] },
      closesAt: new Date(NOW + 5 * 24 * 60 * 60 * 1000),
      audienceParents: false,
    }),
    channel('CH-archived', { archivedAt: day(3) }),
    channel('CH-closed', { scope: 'ASSIGNMENT', courseId: 'C1', course, assignmentId: 'A2', closesAt: day(1), assignment: { key: 'MAT7-9', title: 'Vieja', dates: [{ classGroupId: 'G1' }] } }),
    ...Array.from({ length: extra }, (_, i) => channel(`CH-extra-${i}`)),
    channel('CH-other-org', { organizationId: 'org-2' }),
  ];
  const lastBy: Record<string, unknown> = {
    'CH-group': { id: 'P1', channelId: 'CH-group', body: '**Gira** al [Biomuseo](https://x.org)', createdAt: day(1), requiresConfirmation: true, author },
    'CH-course': { id: 'P2', channelId: 'CH-course', body: 'Repaso', createdAt: day(2), requiresConfirmation: false, author },
  };
  const readRows = [
    { postId: 'P1', userId: 'u-s1', confirmedAt: day(1) },
    { postId: 'P1', userId: 'u-p1', confirmedAt: day(1) },
    { postId: 'P1', userId: 'u-s2', confirmedAt: null },
    { postId: 'P1', userId: 'u-outsider', confirmedAt: day(1) }, // not in the audience: never counted
    { postId: 'P2', userId: 'u-s1', confirmedAt: null },
  ];
  const orgOf = (where: { organizationId?: string | { in: string[] } }) =>
    typeof where.organizationId === 'string' ? [where.organizationId] : (where.organizationId?.in ?? []);

  const prisma = {
    teacher: { findFirst: jest.fn(async () => null) },
    channel: {
      // Admin (managedChannelWhere): the organization's channels. Member (memberChannelWhere): has an OR.
      findMany: jest.fn(async ({ where }) =>
        where.OR ? rows.filter((c) => c.organizationId === 'org-1' && c.audienceParents && c.scope !== 'ASSIGNMENT') : rows.filter((c) => orgOf(where).includes(c.organizationId)),
      ),
    },
    student: {
      findMany: jest.fn(async ({ where }) => {
        if (where.userId === 'u-p1' || where.parents?.some?.userId === 'u-p1') return where.parents ? [{ ...placement('org-1'), id: 'st-1' }] : [];
        if (where.OR) return students.filter((s) => orgOf(where).includes(s.organizationId));
        return [];
      }),
    },
    parent: { findMany: jest.fn(async ({ where }) => parents.filter((p) => orgOf(where).includes(p.organizationId))) },
    channelPost: {
      findMany: jest.fn(async (args) =>
        args.distinct
          ? (args.where.channelId.in as string[]).flatMap((id) => (lastBy[id] ? [lastBy[id]] : []))
          : // posts asking for confirmation in the last 30 days
            (args.where.channelId.in as string[]).includes('CH-group') ? [{ id: 'P1', channelId: 'CH-group' }] : [],
      ),
      groupBy: jest.fn(async () => [{ channelId: 'CH-group', _count: { _all: 2 } }]),
    },
    channelPostRead: {
      findMany: jest.fn(async ({ where }) => readRows.filter((r) => (where.postId.in as string[]).includes(r.postId))),
    },
    channelReply: { findMany: jest.fn(async () => []) },
  };
  const queries = () =>
    Object.values(prisma).reduce((n, model) => n + Object.values(model).reduce((m, fn) => m + fn.mock.calls.length, 0), 0);
  return { service: new ChannelsService(prisma as never, noMentions), prisma, queries };
}

describe('ChannelsService.list (COM-005-S04)', () => {
  it("gives a manager reach, the last post's figures, falta confirmar and the course tile @FR-COM-005.12 @BR-COM-005.4 @BR-COM-005.7", async () => {
    const list = await setup().service.list(admin);
    const byId = Object.fromEntries(list.map((c) => [c.id, c]));

    expect(byId['CH-group']).toEqual(
      expect.objectContaining({
        role: 'MANAGER',
        // the channel's own settings stay booleans
        audienceStudents: true,
        audienceParents: true,
        reach: { students: 3, parents: 2 },
        lastPostPreview: 'Gira al Biomuseo',
        lastPostAuthor: { id: 'u-admin', name: 'Ana Pérez' },
        // 3 students + 2 parents; the outsider's read and confirmation don't count
        lastPost: { author: { id: 'u-admin', name: 'Ana Pérez' }, requiresConfirmation: true, stats: { audience: 5, read: 3, confirmed: 2 } },
        unconfirmedPosts: 1,
        courseColor: null,
        courseIcon: null,
      }),
    );
    // a side the channel doesn't address is null (BR .4)
    expect(byId['CH-assignment'].reach).toEqual({ students: 3, parents: null });
    expect(byId['CH-assignment']).toEqual(expect.objectContaining({ courseColor: 'INDIGO', courseIcon: 'sigma', assignmentKey: 'MAT7-12', lastPost: null }));
    expect(byId['CH-course']).toEqual(
      expect.objectContaining({ courseColor: 'INDIGO', courseIcon: 'sigma', lastPost: expect.objectContaining({ requiresConfirmation: false }), unconfirmedPosts: 0 }),
    );
  });

  it('gives a member their unread count and none of the manager figures @FR-COM-005.11 @BR-COM-005.4', async () => {
    const list = await setup().service.list(parent);
    const group = list.find((c) => c.id === 'CH-group');
    expect(group).toEqual(
      expect.objectContaining({ role: 'MEMBER', unread: 2, toAnswer: 0, reach: null, lastPost: null, unconfirmedPosts: 0, lastPostPreview: 'Gira al Biomuseo' }),
    );
    // the preview stays for members; no manager figures anywhere
    for (const c of list) expect([c.reach, c.lastPost, c.unconfirmedPosts]).toEqual([null, null, 0]);
    expect(list.find((c) => c.id === 'CH-course')?.courseIcon).toBe('sigma');
    // FR .12: members see who wrote the latest post, though not its figures
    expect(group?.lastPostAuthor).toEqual({ id: 'u-admin', name: 'Ana Pérez' });
  });

  it('marks archived and closed channels and leaves them out of falta confirmar @BR-COM-005.6', async () => {
    const { service, prisma } = setup();
    const list = await service.list(admin);
    expect(list.filter((c) => c.archived).map((c) => c.id).sort()).toEqual(['CH-archived', 'CH-closed']);
    expect(list.filter((c) => c.archived).every((c) => c.unconfirmedPosts === 0)).toBe(true);
    // only open channels are asked for posts that want a confirmation
    const asking = prisma.channelPost.findMany.mock.calls.map(([a]) => a).find((a) => a.where.requiresConfirmation);
    expect(asking.where.channelId.in).not.toContain('CH-archived');
    expect(asking.where.channelId.in).not.toContain('CH-closed');
    // sorted: open channels first
    expect(list.slice(-2).every((c) => c.archived)).toBe(true);
  });

  it("never shows another organization's channels or counts its people @BR-COM-003.3", async () => {
    const { service, prisma } = setup();
    const list = await service.list(admin);
    expect(list.map((c) => c.id)).not.toContain('CH-other-org');
    // every figure query is bound to the caller's organization
    for (const [{ where }] of [...prisma.student.findMany.mock.calls, ...prisma.parent.findMany.mock.calls].filter(([a]) => a.where.OR || a.where.students?.some?.OR)) {
      expect(where.organizationId).toEqual({ in: ['org-1'] });
    }
    expect(list.find((c) => c.id === 'CH-group')?.reach).toEqual({ students: 3, parents: 2 });
  });

  it('runs the same queries for 5 channels and for 35 @COM-003 §8', async () => {
    const small = setup();
    const few = await small.service.list(admin);
    const big = setup(30);
    const many = await big.service.list(admin);
    expect(many.length).toBe(few.length + 30);
    // 2 for the caller's context (student.findMany ×2) + 1 managed channels + 1 latest posts + 1 replies to
    // answer + 4 figures (students, parents, asking posts, reads) = 9, however many channels. Nothing runs per channel.
    expect(small.queries()).toBe(big.queries());
    expect(big.queries()).toBe(9);
  });
});
