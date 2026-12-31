import { errorText } from '@/auth/errors';
import { noMentions } from './test-mentions';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { channelChildren, channelStudentWhere, isClosed, memberCanReply, memberChannelWhere, MemberContext, memberKinds } from './channel-audience';
import { ChannelsService } from './channels.service';
import { managedChannelWhere } from './communication-access';
import { CreateChannelInput } from './dto/communication.input';

/**
 * COM-003 channels. Org org-1 has school S1, plan P1, group G1 (plan P1) and course C1 (plan P1),
 * taught by teacher T1 (user u-teacher). Student st-1 (user u-student) is in G1 and on C1's roster;
 * u-parent is their parent.
 */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const teacher = user('u-teacher', 'TEACHER');
const parent = user('u-parent', 'PARENT');
const student = user('u-student', 'STUDENT');

const placement = { organizationId: 'org-1', schoolId: 'S1', classGroup: { studyPlanId: 'P1' }, classGroupId: 'G1', courseEnrollments: [{ courseId: 'C1' }] };

const channel = (over: Record<string, unknown> = {}) => ({
  id: 'CH1',
  organizationId: 'org-1',
  scope: 'CLASS_GROUP',
  schoolId: 'S1',
  studyPlanId: null,
  classGroupId: 'G1',
  courseId: null,
  name: '6.° A',
  description: '',
  audienceStudents: true,
  audienceParents: true,
  studentsCanReply: false,
  parentsCanReply: true,
  replyVisibility: 'PRIVATE',
  archivedAt: null,
  createdById: 'u-teacher',
  organization: { name: 'Org' },
  school: { name: 'Escuela' },
  studyPlan: null,
  classGroup: { name: '6.° A' },
  course: null,
  ...over,
});

function setup(opts: { channel?: ReturnType<typeof channel> | null; manages?: boolean; post?: Record<string, unknown> | null } = {}) {
  const ch = opts.channel === undefined ? channel() : opts.channel;
  const created: unknown[] = [];
  const replies: unknown[] = [];
  const reads: unknown[] = [];
  const prisma = {
    teacher: { findFirst: jest.fn(async ({ where }) => (where.userId === 'u-teacher' ? { id: 'T1' } : null)) },
    student: {
      count: jest.fn(async () => 31),
      findMany: jest.fn(async ({ where }) => {
        if (where.userId === 'u-student') return [placement];
        if (where.parents?.some?.userId === 'u-parent') return [placement];
        return [];
      }),
    },
    parent: { findMany: jest.fn(async () => []), count: jest.fn(async () => 54) },
    school: { findFirst: jest.fn(async ({ where }) => (where.id === 'S1' ? { id: 'S1' } : null)) },
    studyPlan: { findFirst: jest.fn(async () => ({ id: 'P1', schoolId: 'S1' })) },
    classGroup: {
      findFirst: jest.fn(async ({ where }) =>
        where.id === 'G1' && (!where.studyPlan || where.studyPlan.courses.some.teacherId === 'T1') ? { id: 'G1', schoolId: 'S1' } : null,
      ),
    },
    course: {
      findFirst: jest.fn(async ({ where }) =>
        where.id === 'C1' ? { id: 'C1', schoolId: 'S1', teacherId: 'T1' } : where.id === 'C2' ? { id: 'C2', schoolId: 'S1', teacherId: 'T9' } : null,
      ),
    },
    channel: {
      findUnique: jest.fn(async () => ch),
      count: jest.fn(async () => (opts.manages ? 1 : 0)),
      create: jest.fn(async ({ data }) => {
        created.push(data);
        return { ...channel(), ...data, id: 'NEW' };
      }),
    },
    channelPost: {
      findMany: jest.fn(async () => []),
      groupBy: jest.fn(async () => []),
      findFirst: jest.fn(async () => (opts.post === undefined ? { id: 'POST1', requiresConfirmation: true } : opts.post)),
    },
    channelPostRead: {
      findUnique: jest.fn(async () => null),
      upsert: jest.fn(async (args) => reads.push(args)),
    },
    channelReply: {
      create: jest.fn(async ({ data }) => replies.push(data)),
      findMany: jest.fn(async () => []),
      groupBy: jest.fn(async () => []),
    },
    user: { findMany: jest.fn(async () => []) },
  };
  return { service: new ChannelsService(prisma as never, noMentions), prisma, created, replies, reads };
}

const input = (over: Record<string, unknown> = {}) =>
  ({ scope: 'CLASS_GROUP', targetId: 'G1', name: 'Avisos', audienceStudents: true, audienceParents: true, ...over }) as never;

describe('ChannelsService (COM-003)', () => {
  describe('creating', () => {
    it('refuses parents and students @BR-COM-003.1', async () => {
      const { service } = setup();
      await expect(service.create(parent, input())).rejects.toMatchObject({ status: 403, message: errorText('communication.staffOnly') });
      await expect(service.create(student, input())).rejects.toMatchObject({ status: 403, message: errorText('communication.staffOnly') });
    });

    it('keeps organization, school and plan channels for admins @BR-COM-003.2', async () => {
      const { service } = setup();
      for (const scope of ['ORGANIZATION', 'SCHOOL', 'STUDY_PLAN']) {
        await expect(service.create(teacher, input({ scope, targetId: 'S1' }))).rejects.toMatchObject({ status: 403, message: errorText('communication.adminLevelOnly') });
      }
      await expect(service.create(admin, input({ scope: 'ORGANIZATION', targetId: undefined }))).resolves.toEqual(
        expect.objectContaining({ role: 'MANAGER' }),
      );
    });

    it("lets a teacher target their own course and related group, never someone else's @BR-COM-003.2", async () => {
      const { service, created } = setup();
      await service.create(teacher, input({ scope: 'COURSE', targetId: 'C1' }));
      await service.create(teacher, input({ scope: 'CLASS_GROUP', targetId: 'G1' }));
      expect(created).toEqual([
        expect.objectContaining({ scope: 'COURSE', courseId: 'C1', schoolId: 'S1', organizationId: 'org-1', createdById: 'u-teacher' }),
        expect.objectContaining({ scope: 'CLASS_GROUP', classGroupId: 'G1', schoolId: 'S1' }),
      ]);
      await expect(service.create(teacher, input({ scope: 'COURSE', targetId: 'C2' }))).rejects.toMatchObject({ status: 403, message: errorText('communication.targetDenied') });
    });

    it('needs an audience, and only lets an included audience reply @FR-COM-003.2 @FR-COM-003.3', async () => {
      const { service, created } = setup();
      await expect(
        service.create(admin, input({ audienceStudents: false, audienceParents: false })),
      ).rejects.toMatchObject({ status: 400, message: errorText('communication.audienceRequired') });
      await service.create(
        admin,
        input({ audienceStudents: false, studentsCanReply: true, parentsCanReply: true, replyVisibility: 'PUBLIC' }),
      );
      expect(created[0]).toEqual(
        expect.objectContaining({ studentsCanReply: false, parentsCanReply: true, replyVisibility: 'PUBLIC' }),
      );
    });
  });

  describe('membership', () => {
    const ctx: MemberContext = {
      userId: 'u-parent',
      asStudent: [],
      asParent: [
        { studentId: 'ana', studentName: 'Ana Pérez', organizationId: 'org-1', schoolId: 'S1', studyPlanId: 'P1', classGroupId: 'G1', courseIds: ['C1'] },
        { studentId: 'beto', studentName: 'Beto Pérez', organizationId: 'org-1', schoolId: 'S1', studyPlanId: 'P1', classGroupId: 'G2', courseIds: ['C2'] },
      ],
    };

    it('reaches members through every level of their placement @FR-COM-003.7 @BR-COM-003.4', () => {
      const at = (over: Record<string, unknown>) => memberKinds(channel(over) as never, ctx);
      expect(at({ scope: 'ORGANIZATION' })).toEqual(new Set(['PARENT']));
      expect(at({ scope: 'SCHOOL', schoolId: 'S1' })).toEqual(new Set(['PARENT']));
      expect(at({ scope: 'STUDY_PLAN', studyPlanId: 'P1' })).toEqual(new Set(['PARENT']));
      expect(at({ scope: 'COURSE', courseId: 'C1' })).toEqual(new Set(['PARENT']));
      expect(at({ scope: 'COURSE', courseId: 'C3' })).toEqual(new Set());
      expect(at({ scope: 'CLASS_GROUP', classGroupId: 'G9' })).toEqual(new Set());
      expect(at({ audienceParents: false })).toEqual(new Set());
      expect(at({ organizationId: 'org-2', scope: 'ORGANIZATION' })).toEqual(new Set());
      expect(memberChannelWhere({ userId: 'x', asStudent: [], asParent: [] })).toBeNull();
    });

    it('names the children that put a guardian in the channel @BR-MOB-003.6', () => {
      const kids = (over: Record<string, unknown>) => channelChildren(channel(over) as never, ctx);
      expect(kids({ scope: 'COURSE', courseId: 'C1' })).toEqual([{ id: 'ana', name: 'Ana Pérez' }]);
      expect(kids({ scope: 'SCHOOL', schoolId: 'S1' })).toEqual([
        { id: 'ana', name: 'Ana Pérez' },
        { id: 'beto', name: 'Beto Pérez' },
      ]);
      expect(kids({ scope: 'COURSE', courseId: 'C1', audienceParents: false })).toEqual([]);
    });

    it('lets a member reply only when their audience may and the channel is open @BR-COM-003.5', () => {
      const kinds = new Set(['PARENT'] as const);
      expect(memberCanReply(channel() as never, kinds)).toBe(true);
      expect(memberCanReply(channel({ parentsCanReply: false }) as never, kinds)).toBe(false);
      expect(memberCanReply(channel({ archivedAt: new Date() }) as never, kinds)).toBe(false);
      expect(memberCanReply(channel() as never, new Set(['STUDENT'] as const))).toBe(false);
    });

    it('hides a channel from people outside its audience @BR-COM-003.4', async () => {
      const { service } = setup({ channel: channel({ classGroupId: 'G9' }) });
      await expect(service.get(parent, 'CH1')).rejects.toMatchObject({ status: 404, message: errorText('communication.channelNotFound') });
    });
  });

  describe('replies and confirmations', () => {
    it('files a private reply under the member, a public one under nobody @FR-COM-003.4 @BR-COM-003.5', async () => {
      const priv = setup();
      await priv.service.reply(parent, 'CH1', 'POST1', { body: ' Gracias ' });
      expect(priv.replies).toEqual([{ postId: 'POST1', authorId: 'u-parent', threadUserId: 'u-parent', body: 'Gracias' }]);

      const pub = setup({ channel: channel({ replyVisibility: 'PUBLIC' }) });
      await pub.service.reply(parent, 'CH1', 'POST1', { body: 'Gracias' });
      expect(pub.replies).toEqual([expect.objectContaining({ threadUserId: null })]);
    });

    it('refuses replies when the audience may not reply or the channel is archived @BR-COM-003.5', async () => {
      await expect(setup().service.reply(student, 'CH1', 'POST1', { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.repliesDisabled') });
      await expect(
        setup({ channel: channel({ archivedAt: new Date() }) }).service.reply(parent, 'CH1', 'POST1', { body: 'Hola' }),
      ).rejects.toMatchObject({ status: 403, message: errorText('communication.archived') });
    });

    it('records a confirmation once, and only on posts that ask for it @FR-COM-003.8 @BR-COM-003.6', async () => {
      const { service, reads } = setup();
      await service.confirm(parent, 'CH1', 'POST1');
      expect(reads).toEqual([
        expect.objectContaining({
          where: { postId_userId: { postId: 'POST1', userId: 'u-parent' } },
          create: expect.objectContaining({ confirmedAt: expect.any(Date) }),
        }),
      ]);
      const plain = setup({ post: { id: 'POST1', requiresConfirmation: false } });
      await expect(plain.service.confirm(parent, 'CH1', 'POST1')).rejects.toMatchObject({ status: 400, message: errorText('communication.noConfirmation') });
    });
  });

  describe('managing', () => {
    it("refuses a teacher who doesn't manage the channel @BR-COM-003.3", async () => {
      const { service } = setup({ manages: false });
      await expect(service.createPost(teacher, 'CH1', { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.targetDenied') });
      await expect(service.receipts(teacher, 'CH1', 'POST1')).rejects.toMatchObject({ status: 403, message: errorText('communication.targetDenied') });
    });

    it("hides another organization's channel from its admins @BR-COM-003.3", async () => {
      const { service } = setup({ manages: true });
      await expect(service.createPost(user('u-admin2', 'ORG_ADMIN', 'org-2'), 'CH1', { body: 'Hola' })).rejects.toMatchObject({ status: 404, message: errorText('communication.channelNotFound') });
    });

    it('does not post to an archived channel @FR-COM-003.5', async () => {
      const { service } = setup({ manages: true, channel: channel({ archivedAt: new Date() }) });
      await expect(service.createPost(admin, 'CH1', { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.archived') });
    });
  });

  describe('reach (COM-005-S02)', () => {
    it('gives a manager the accounts a post reaches, per side @FR-COM-005.6 @BR-COM-005.4', async () => {
      const { service, prisma } = setup({ manages: true });
      const detail = await service.get(teacher, 'CH1');
      expect(detail.reach).toEqual({ students: 31, parents: 54 });
      expect(prisma.student.count).toHaveBeenCalledWith({
        where: expect.objectContaining({ ...channelStudentWhere(channel() as never), userId: { not: null } }),
      });
      expect(prisma.parent.count).toHaveBeenCalledWith({
        where: expect.objectContaining({ organizationId: 'org-1', userId: { not: null } }),
      });
    });

    it('leaves out a side the channel does not address @BR-COM-005.4', async () => {
      const { service, prisma } = setup({ manages: true, channel: channel({ audienceParents: false }) });
      expect((await service.get(teacher, 'CH1')).reach).toEqual({ students: 31, parents: null });
      expect(prisma.parent.count).not.toHaveBeenCalled();
      const both = setup({ manages: true, channel: channel({ audienceStudents: false }) });
      expect((await both.service.get(teacher, 'CH1')).reach).toEqual({ students: null, parents: 54 });
    });

    it('is null for members @BR-COM-005.4', async () => {
      const { service, prisma } = setup({ manages: false });
      expect((await service.get(parent, 'CH1')).reach).toBeNull();
      expect(prisma.student.count).not.toHaveBeenCalled();
    });

    it("refuses a manager of another organization @BR-COM-003.3", async () => {
      const { service } = setup({ manages: false });
      await expect(service.get(user('u-admin2', 'ORG_ADMIN', 'org-2'), 'CH1')).rejects.toMatchObject({ status: 404, message: errorText('communication.channelNotFound') });
    });
  });

  describe('per-post por responder (COM-005-S06)', () => {
    const post = (id: string) => ({
      id,
      body: id,
      createdAt: new Date(),
      requiresConfirmation: false,
      pinned: false,
      channelId: 'CH1',
      authorId: 'u-teacher',
      author: null,
      reads: [],
      mentions: [],
    });
    const reply = (postId: string, from: 'PARENT' | 'TEACHER', threadUserId: string | null, authorId = from === 'PARENT' ? 'u-parent' : 'u-teacher') => ({
      postId,
      authorId,
      threadUserId,
      author: { role: { name: from } },
    });

    function withReplies(opts: Parameters<typeof setup>[0], replies: ReturnType<typeof reply>[]) {
      const ctx = setup(opts);
      const p = ctx.prisma as unknown as {
        channelPost: { findMany: jest.Mock };
        channelPostRead: { groupBy: jest.Mock };
        channelReply: { findMany: jest.Mock; groupBy: jest.Mock };
      };
      p.channelPost.findMany = jest.fn(async () => [post('P1'), post('P2')]);
      p.channelPostRead.groupBy = jest.fn(async () => []);
      p.channelReply.findMany = jest.fn(async () => replies);
      return { ...ctx, replyQuery: p.channelReply.findMany };
    }

    it('PRIVATE: counts the post conversations whose latest reply is the member\'s @BR-COM-005.8', async () => {
      const { service } = withReplies({ manages: true }, [
        reply('P1', 'PARENT', 'u-parent'),
        reply('P1', 'PARENT', 'u-other'),
        reply('P1', 'TEACHER', 'u-other'),
        reply('P2', 'PARENT', 'u-parent'),
        reply('P2', 'PARENT', 'u-parent'),
      ]);
      const detail = await service.get(teacher, 'CH1');
      expect(Object.fromEntries(detail.posts.map((p) => [p.id, p.toAnswer]))).toEqual({ P1: 1, P2: 1 });
      // FR-COM-005.16: P1 has two member conversations, P2 one.
      expect(Object.fromEntries(detail.posts.map((p) => [p.id, p.conversations]))).toEqual({ P1: 2, P2: 1 });
    });

    it('PUBLIC: counts member replies newer than the latest manager reply @BR-COM-005.8', async () => {
      const { service } = withReplies({ manages: true, channel: channel({ replyVisibility: 'PUBLIC' }) }, [
        reply('P1', 'PARENT', null),
        reply('P1', 'TEACHER', null),
        reply('P1', 'PARENT', null),
        reply('P1', 'PARENT', null, 'u-parent2'),
        reply('P2', 'PARENT', null),
      ]);
      const detail = await service.get(teacher, 'CH1');
      expect(Object.fromEntries(detail.posts.map((p) => [p.id, p.toAnswer]))).toEqual({ P1: 2, P2: 1 });
    });

    it("sums to the channel's toAnswer, with one reply query for every post @BR-COM-005.8", async () => {
      const { service, replyQuery } = withReplies({ manages: true }, [
        reply('P1', 'PARENT', 'u-parent'),
        reply('P2', 'PARENT', 'u-other'),
      ]);
      const detail = await service.get(teacher, 'CH1');
      expect(detail.toAnswer).toBe(2);
      expect(detail.posts.reduce((n, p) => n + p.toAnswer, 0)).toBe(detail.toAnswer);
      expect(detail.posts.map((p) => p.conversations)).toEqual([1, 1]);
      expect(replyQuery).toHaveBeenCalledTimes(1);
    });

    it('is 0 for members @BR-COM-005.8', async () => {
      const { service } = withReplies({ manages: false }, [reply('P1', 'PARENT', 'u-parent')]);
      const detail = await service.get(parent, 'CH1');
      expect(detail.toAnswer).toBe(0);
      expect(detail.posts.map((p) => p.toAnswer)).toEqual([0, 0]);
      expect(detail.posts.map((p) => p.conversations)).toEqual([0, 0]);
    });

    it("refuses a manager of another organization @BR-COM-003.3", async () => {
      const { service } = withReplies({ manages: false }, [reply('P1', 'PARENT', 'u-parent')]);
      await expect(service.get(user('u-admin2', 'ORG_ADMIN', 'org-2'), 'CH1')).rejects.toMatchObject({ status: 404, message: errorText('communication.channelNotFound') });
    });
  });

  describe('plain previews (COM-005-S01)', () => {
    it('shows recent posts without formatting markers @FR-COM-005.2 @BR-COM-005.2', async () => {
      const { service, prisma } = setup({ manages: true });
      const posts = prisma as unknown as { channelPost: { findMany: jest.Mock }; channel: { findMany: jest.Mock } };
      posts.channel.findMany = jest.fn(async () => []); // which of the posts' channels the caller manages (S08)
      posts.channelPost.findMany = jest.fn(async () => [
        {
          id: 'P1',
          body: '**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00 ([info](https://biomuseo.org))',
          createdAt: new Date(),
          requiresConfirmation: false,
          channelId: 'CH1',
          authorId: 'u-teacher',
          channel: { name: '6.° A' },
          author: null,
          reads: [],
        },
      ]);
      const [post] = await service.recent(teacher, 5);
      expect(post.body).toBe('Gira al Biomuseo, viernes 12. Traer: Permiso firmado B/. 8.00 (info)');
    });
  });

  describe('mentions (ACA-003-S02)', () => {
    const mentioned = [{ key: 'MAT7-12', assignmentId: 'A1' }];
    const stub = () => ({
      resolveForAuthor: jest.fn(async () => mentioned),
      forReader: jest.fn(async (_user: unknown, messages: { id: string }[]) =>
        new Map(messages.map((m) => [m.id, [{ key: 'MAT7-12', assignmentId: 'A1', title: 'Guía 4', courseName: 'Matemáticas' }]])),
      ),
    });
    const withMentions = (mentions: ReturnType<typeof stub>, opts: Parameters<typeof setup>[0] = {}) => {
      const base = setup(opts);
      return { ...base, service: new ChannelsService(base.prisma as never, mentions as never), mentions };
    };

    it("resolves a post's keys as its author in the channel's school, stored in the post's own write @FR-ACA-003.6", async () => {
      const { service, prisma, mentions } = withMentions(stub(), { manages: true });
      const posts = prisma as unknown as { channelPost: { create: jest.Mock } };
      posts.channelPost.create = jest.fn(async ({ data }) => ({
        id: 'P9',
        body: data.body,
        createdAt: new Date(),
        requiresConfirmation: false,
        pinned: false,
        author: null,
        mentions: [{ key: 'MAT7-12', assignmentId: 'A1' }],
      }));
      const post = await service.createPost(teacher, 'CH1', { body: ' Se extiende #mat7-12 ' });
      expect(mentions.resolveForAuthor).toHaveBeenCalledWith(teacher, 'Se extiende #mat7-12', 'S1');
      // One create call: Prisma writes the nested mentions in the same transaction as the post.
      expect(posts.channelPost.create).toHaveBeenCalledTimes(1);
      expect(posts.channelPost.create.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
          body: 'Se extiende #mat7-12',
          mentions: { create: [{ key: 'MAT7-12', assignmentId: 'A1' }] },
        }),
      );
      expect(post.mentions).toEqual([expect.objectContaining({ key: 'MAT7-12', title: 'Guía 4' })]);
    });

    it('stores no mention rows when nothing resolves, and leaves the body as written @FR-ACA-003.6', async () => {
      const none = { ...stub(), resolveForAuthor: jest.fn(async () => []) };
      const { service, replies } = withMentions(none as never);
      await service.reply(parent, 'CH1', 'POST1', { body: ' ¿Alguien hizo MAT7-12? ' });
      expect(none.resolveForAuthor).toHaveBeenCalledWith(parent, '¿Alguien hizo MAT7-12?', 'S1');
      expect(replies).toEqual([{ postId: 'POST1', authorId: 'u-parent', threadUserId: 'u-parent', body: '¿Alguien hizo MAT7-12?' }]);
    });

    it('stores a reply with its mentions in one write, in the same school context @FR-ACA-003.6', async () => {
      const { service, replies } = withMentions(stub());
      await service.reply(parent, 'CH1', 'POST1', { body: 'Duda sobre MAT7-12' });
      expect(replies).toEqual([expect.objectContaining({ body: 'Duda sobre MAT7-12', mentions: { create: mentioned } })]);
    });

    it('gives an ORGANIZATION channel no school context @BR-ACA-003.6', async () => {
      const { service, mentions } = withMentions(stub(), { channel: channel({ scope: 'ORGANIZATION', schoolId: null }) });
      await service.reply(parent, 'CH1', 'POST1', { body: 'MAT7-12' });
      expect(mentions.resolveForAuthor).toHaveBeenCalledWith(parent, 'MAT7-12', null);
    });

    it("draws the replies' mentions for the reader @FR-ACA-003.7", async () => {
      const { service, prisma, mentions } = withMentions(stub());
      prisma.channelReply.findMany.mockResolvedValueOnce([
        { id: 'R1', body: 'MAT7-12', authorId: 'u-parent', threadUserId: 'u-parent', createdAt: new Date(), author: null, threadUser: null, mentions: mentioned },
      ] as never);
      const threads = await service.replies(parent, 'CH1', 'POST1');
      expect(mentions.forReader).toHaveBeenCalledTimes(1);
      expect(threads[0].replies[0].mentions).toEqual([expect.objectContaining({ key: 'MAT7-12', title: 'Guía 4' })]);
    });
  });

  describe('assignment Q&A channels (COM-003-S02)', () => {
    const qa = (over: Record<string, unknown> = {}) =>
      channel({
        scope: 'ASSIGNMENT',
        classGroupId: null,
        courseId: 'C1',
        assignmentId: 'A1',
        audienceParents: false,
        studentsCanReply: true,
        parentsCanReply: false,
        replyVisibility: 'PUBLIC',
        closesAt: new Date(Date.now() + 86_400_000),
        assignment: { title: 'Fracciones', dates: [{ classGroupId: 'G1' }] },
        course: { name: 'Matemáticas 7' },
        ...over,
      });
    const asStudent: MemberContext = {
      userId: 'u-student',
      asStudent: [
        { studentId: 'st', studentName: 'Sara Ruiz', organizationId: 'org-1', schoolId: 'S1', studyPlanId: 'P1', classGroupId: 'G1', courseIds: ['C1'] },
      ],
      asParent: [],
    };

    it("reaches students of the course in the assignment's groups only @BR-COM-003.10", () => {
      expect(memberKinds(qa() as never, asStudent)).toEqual(new Set(['STUDENT']));
      expect(
        memberKinds(qa({ assignment: { title: 'x', dates: [{ classGroupId: 'G9' }] } }) as never, asStudent),
      ).toEqual(new Set());
      expect(memberKinds(qa({ courseId: 'C2' }) as never, asStudent)).toEqual(new Set());
      // Students only: parents are never in an assignment channel's audience.
      expect(memberKinds(qa() as never, { userId: 'u-parent', asStudent: [], asParent: asStudent.asStudent })).toEqual(
        new Set(),
      );

      expect(channelStudentWhere(qa() as never)).toMatchObject({
        classGroup: { assignmentDates: { some: { assignmentId: 'A1' } } },
        courseEnrollments: { some: expect.objectContaining({ courseId: 'C1' }) },
      });
      expect(JSON.stringify(memberChannelWhere(asStudent))).toContain('"scope":"ASSIGNMENT"');
    });

    it('is managed like its course: by the course teacher and the admins @BR-COM-003.10', () => {
      const where = managedChannelWhere({
        userId: 'u-teacher',
        organizationId: 'org-1',
        admin: false,
        teacherId: 'T1',
      });
      expect(where.OR).toContainEqual({ scope: 'ASSIGNMENT', course: { teacherId: 'T1' } });
    });

    it('is closed once its close time passes, like an archived channel @FR-COM-003.18 @BR-COM-003.11', async () => {
      expect(isClosed({ archivedAt: null, closesAt: new Date(Date.now() + 60_000) })).toBe(false);
      expect(isClosed({ archivedAt: null, closesAt: new Date(Date.now() - 60_000) })).toBe(true);
      expect(isClosed({ archivedAt: null, closesAt: null })).toBe(false);
      expect(
        memberCanReply(qa({ closesAt: new Date(Date.now() - 60_000) }) as never, new Set(['STUDENT'] as const)),
      ).toBe(false);

      const closed = qa({ closesAt: new Date(Date.now() - 60_000) });
      await expect(setup({ channel: closed }).service.reply(student, 'CH1', 'POST1', { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.archived') });
      await expect(
        setup({ manages: true, channel: closed }).service.createPost(admin, 'CH1', { body: 'Hola' }),
      ).rejects.toMatchObject({ status: 403, message: errorText('communication.archived') });
    });

    it('lets students reply in public under the opening post while open @FR-COM-003.17', async () => {
      const { service, replies } = setup({ channel: qa() });
      await service.reply(student, 'CH1', 'POST1', { body: '¿Se simplifica?' });
      expect(replies).toEqual([
        { postId: 'POST1', authorId: 'u-student', threadUserId: null, body: '¿Se simplifica?' },
      ]);
    });

    it('is never created directly: POST /channels refuses the ASSIGNMENT level with 400 @BR-COM-003.10', async () => {
      const dto = plainToInstance(CreateChannelInput, {
        scope: 'ASSIGNMENT',
        targetId: 'A1',
        name: 'x',
        audienceStudents: true,
        audienceParents: false,
      });
      const errors = await validate(dto);
      expect(errors.map((e) => e.property)).toContain('scope');
    });
  });
});
