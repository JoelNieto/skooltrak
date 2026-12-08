import { AuthUserContext } from '@/auth';
import {
  ChannelAttention,
  ChannelDetail,
  ChannelMember,
  ChannelMembers,
  ChannelReach,
  ChannelPost,
  ChannelReceipt,
  ChannelReplyThread,
  ChannelSummary,
  ChannelTarget,
  MessageMention,
  CourseColorKey,
  ChannelPostStats,
  CreatableChannelScopeKey,
  DEFAULT_SUBJECT_ICON,
  personName,
  preview,
  RecentChannelPost,
  resolveCourseColor,
} from '@/shared';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentMentionsService, MENTION_SELECT, mentionsCreate } from '../assignments/assignment-mentions';
import { linkedChildOrThrow } from '../home/parent-home.service';
import { PrismaService } from '../prisma.service';
import { notifyConfirmationPost, notifyInBackground } from '../notifications/parent-notifications';
import { teacherClassGroupWhere } from '../teachers/teacher-scope';
import {
  audienceMembers,
  channelStudentWhere,
  isClosed,
  MemberContext,
  memberCanReply,
  memberChannelWhere,
  channelChildren,
  memberContext,
  MemberKind,
  memberKinds,
  unreadChannelPostCount,
} from './channel-audience';
import { CONFIRMATION_WINDOW_DAYS, ChannelFigures, LastPostRow, managerFigures } from './channel-figures';
import { managedChannelWhere, requireStaff, requireUser, StaffCaller, staffCaller } from './communication-access';
import { CreateChannelInput, CreateChannelPostInput, CreateChannelReplyInput, UpdateChannelInput } from './dto/communication.input';
import { countToAnswer, replyAuthor, waitingReplies } from './to-answer';

export const CHANNEL_NOT_FOUND = 'Canal no encontrado';
export const POST_NOT_FOUND = 'Publicación no encontrada';
export const ADMIN_LEVEL_ONLY = 'Solo los administradores pueden crear canales de organización, escuela o plan de estudio';
export const TARGET_DENIED = 'Solo puedes crear canales para tus cursos o grupos';
export const TARGET_REQUIRED = 'Selecciona a quién va dirigido el canal';
export const AUDIENCE_REQUIRED = 'El canal debe dirigirse a estudiantes, acudientes o ambos';
export const ARCHIVED = 'El canal está archivado';
export const REPLIES_DISABLED = 'No puedes responder en este canal';
export const NO_CONFIRMATION = 'Esta publicación no requiere confirmación de lectura';
export const MEMBERS_DENIED = 'No puedes ver los miembros de este canal';
export const THREAD_REQUIRED = 'Indica a qué miembro respondes';

const PERSON = { select: { id: true, name: true, firstName: true, lastName: true } } as const;

const CHANNEL_INCLUDE = {
  organization: { select: { name: true } },
  school: { select: { name: true } },
  studyPlan: { select: { name: true } },
  classGroup: { select: { name: true } },
  // BR-COM-005.7: COURSE and ASSIGNMENT tiles use the course's colour and icon.
  course: { select: { name: true, color: true, icon: true, subject: { select: { icon: true } } } },
  // ASSIGNMENT channels (BR-COM-003.10): the groups that put students in the audience.
  assignment: { select: { key: true, title: true, dates: { select: { classGroupId: true } } } },
} satisfies Prisma.ChannelInclude;

type ChannelRow = Prisma.ChannelGetPayload<{ include: typeof CHANNEL_INCLUDE }>;

/** The caller's relation to one channel. */
type Access =
  | { role: 'MANAGER'; channel: ChannelRow; staff: StaffCaller }
  | { role: 'MEMBER'; channel: ChannelRow; kinds: Set<MemberKind>; ctx: MemberContext };

const PERSON_SELECT = { select: { name: true, firstName: true, lastName: true } } as const;

const MAX_POSTS = 50;
const MAX_RECENT = 20;
const MAX_UNCONFIRMED = 5;

function targetName(c: ChannelRow): string {
  switch (c.scope) {
    case 'ORGANIZATION':
      return c.organization.name;
    case 'SCHOOL':
      return c.school?.name ?? '—';
    case 'STUDY_PLAN':
      return c.studyPlan?.name ?? '—';
    case 'CLASS_GROUP':
      return c.classGroup?.name ?? '—';
    case 'COURSE':
    case 'ASSIGNMENT':
      return c.course?.name ?? '—';
  }
}

/** BR-COM-005.7: COURSE and ASSIGNMENT tiles use the course's colour and icon. */
function courseTile(c: ChannelRow): { color: CourseColorKey; icon: string } | null {
  if ((c.scope !== 'COURSE' && c.scope !== 'ASSIGNMENT') || !c.course || !c.courseId) return null;
  return { color: resolveCourseColor(c.courseId, c.course.color), icon: c.course.icon ?? c.course.subject.icon ?? DEFAULT_SUBJECT_ICON };
}

const person = (u: { id: string; name: string | null; firstName: string; lastName: string } | null) =>
  u ? { id: u.id, name: personName(u) } : null;

/** COM-003 channels: one-to-many communication with live membership, read counts and confirmations. */
@Injectable()
export class ChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mentions: AssignmentMentionsService,
  ) {}

  // ── Listing ─────────────────────────────────────────────────────────────

  /**
   * FR .11, COM-005 FR .10–.12: the channels the caller manages, then the ones they belong to, newest
   * activity first. Query count (after the caller's own context): 1 for managed channels, 1 for member
   * channels, 1 latest posts, 1 unread (members), 1 replies to answer (managers) and, for managers,
   * `managerFigures`' 2–4 (see there). It does not grow with the number of channels.
   */
  async list(user: AuthUserContext | undefined): Promise<ChannelSummary[]> {
    const me = requireUser(user);
    const [staff, ctx] = await Promise.all([staffCaller(this.prisma, me), memberContext(this.prisma, me.userId)]);

    const managed = staff
      ? await this.prisma.channel.findMany({ where: managedChannelWhere(staff), include: CHANNEL_INCLUDE })
      : [];
    const managedIds = new Set(managed.map((c) => c.id));
    const memberWhere = memberChannelWhere(ctx);
    const member = memberWhere
      ? (await this.prisma.channel.findMany({ where: memberWhere, include: CHANNEL_INCLUDE })).filter(
          (c) => !managedIds.has(c.id),
        )
      : [];

    const all = [...managed, ...member];
    if (!all.length) return [];
    const ids = all.map((c) => c.id);
    const memberIds = member.map((c) => c.id);
    const [lastPosts, unread, toAnswer] = await Promise.all([
      this.prisma.channelPost.findMany({
        where: { channelId: { in: ids }, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        distinct: ['channelId'],
        select: { id: true, channelId: true, body: true, createdAt: true, requiresConfirmation: true, author: PERSON },
      }),
      memberIds.length ? this.unreadByChannel(me.userId, memberIds) : Promise.resolve(new Map<string, number>()),
      this.toAnswerByChannel(managed),
    ]);
    const last = new Map(lastPosts.map((p) => [p.channelId, p]));
    // COM-005 FR .12: managers' reach, read figures and falta confirmar, batched for the whole page.
    const figures = await managerFigures(
      this.prisma,
      managed,
      new Map(
        managed.flatMap((c): [string, LastPostRow][] => {
          const p = last.get(c.id);
          return p ? [[c.id, { id: p.id, requiresConfirmation: p.requiresConfirmation, author: person(p.author) }]] : [];
        }),
      ),
    );

    return all
      .map((c) =>
        this.summary(
          c,
          managedIds.has(c.id) ? 'MANAGER' : 'MEMBER',
          unread.get(c.id) ?? 0,
          last.get(c.id),
          toAnswer.get(c.id),
          managedIds.has(c.id) ? [] : channelChildren(c, ctx),
          figures.get(c.id),
        ),
      )
      .sort((a, b) => Number(a.archived) - Number(b.archived) || (b.lastPostAt ?? '').localeCompare(a.lastPostAt ?? ''));
  }

  /**
   * COM-005 FR .13: *Esperan tu respuesta* and *Falta confirmar* across the open channels the caller
   * manages. Members, and staff who manage nothing, get empty lists. Query count (after the caller's
   * own context): 1 managed channels, 1 replies (light columns, every channel at once), 1 bodies and
   * authors of the `take` oldest waiting replies, and `managerFigures`' 2–4; none per channel.
   */
  async attention(user: AuthUserContext | undefined, take = 3): Promise<ChannelAttention> {
    const me = requireUser(user);
    const empty: ChannelAttention = { toAnswer: { total: 0, items: [] }, unconfirmed: [] };
    const staff = await staffCaller(this.prisma, me);
    if (!staff) return empty;
    const now = new Date();
    const open = (await this.prisma.channel.findMany({ where: managedChannelWhere(staff), include: CHANNEL_INCLUDE })).filter(
      (c) => !isClosed(c, now),
    );
    if (!open.length) return empty;
    const names = new Map(open.map((c) => [c.id, c.name]));

    const [rows, figures] = await Promise.all([
      this.prisma.channelReply.findMany({
        where: { deletedAt: null, post: { deletedAt: null, channelId: { in: open.map((c) => c.id) } } },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          postId: true,
          authorId: true,
          threadUserId: true,
          createdAt: true,
          post: { select: { channelId: true } },
          author: { select: { role: { select: { name: true } } } },
        },
      }),
      managerFigures(this.prisma, open, new Map(), now),
    ]);

    const waiting = waitingReplies(
      open,
      rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        channelId: r.post.channelId,
        postId: r.postId,
        threadUserId: r.threadUserId,
        authorId: r.authorId,
        author: replyAuthor(r.author?.role?.name, !!r.author),
      })),
    );
    const oldest = waiting.slice(0, Math.max(1, take));
    const details = oldest.length
      ? await this.prisma.channelReply.findMany({
          where: { id: { in: oldest.map((r) => r.id) } },
          select: { id: true, body: true, author: PERSON },
        })
      : [];
    const detail = new Map(details.map((d) => [d.id, d]));

    const unconfirmed = open
      .flatMap((c) => (figures.get(c.id)?.unconfirmed ?? []).map((p) => ({ c, p })))
      .sort((a, b) => b.p.createdAt.getTime() - a.p.createdAt.getTime())
      .slice(0, MAX_UNCONFIRMED);

    return {
      toAnswer: {
        total: waiting.length,
        items: oldest.map((r) => ({
          channelId: r.channelId,
          channelName: names.get(r.channelId) ?? '',
          postId: r.postId,
          threadUserId: r.threadUserId,
          author: person(detail.get(r.id)?.author ?? null),
          preview: preview(detail.get(r.id)?.body ?? '', 160),
          createdAt: r.createdAt.toISOString(),
        })),
      },
      unconfirmed: unconfirmed.map(({ c, p }) => ({
        channelId: c.id,
        channelName: c.name,
        postId: p.postId,
        preview: preview(p.body, 160),
        confirmed: p.stats.confirmed,
        audience: p.stats.audience,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  /**
   * FR-COM-003.16, COM-005 FR .19: the latest posts across the caller's channels, for home pages.
   * With `studentId` (BR-COM-005.9) the caller must be that child's guardian and only the channels
   * reaching the child as seen by a parent count. For members, the newest post asking for a
   * confirmation the caller hasn't given (last 30 days) is always included, even if older than the
   * latest `take`. Queries after the caller's context: 2, however many channels there are.
   */
  async recent(user: AuthUserContext | undefined, take = 5, studentId?: string): Promise<RecentChannelPost[]> {
    const me = requireUser(user);
    const limit = Math.min(Math.max(1, take || 5), MAX_RECENT);
    if (studentId) await linkedChildOrThrow(this.prisma, me.userId, studentId);
    const [staff, ctx] = await Promise.all([
      studentId ? Promise.resolve(null) : staffCaller(this.prisma, me),
      memberContext(this.prisma, me.userId),
    ]);
    const or: Prisma.ChannelWhereInput[] = [];
    if (staff) or.push(managedChannelWhere(staff));
    const memberWhere = memberChannelWhere(
      studentId ? { ...ctx, asStudent: [], asParent: ctx.asParent.filter((p) => p.studentId === studentId) } : ctx,
    );
    if (memberWhere) or.push(memberWhere);
    if (!or.length) return [];

    const select = {
      id: true,
      body: true,
      createdAt: true,
      requiresConfirmation: true,
      channelId: true,
      authorId: true,
      channel: { include: CHANNEL_INCLUDE },
      author: PERSON,
      reads: { where: { userId: me.userId }, select: { confirmedAt: true } },
    } satisfies Prisma.ChannelPostSelect;
    const since = new Date(Date.now() - CONFIRMATION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const [latest, pending] = await Promise.all([
      this.prisma.channelPost.findMany({
        where: { deletedAt: null, channel: { OR: or } },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select,
      }),
      // Managers can't confirm (BR .6), so only members get the waiting post.
      staff
        ? Promise.resolve(null)
        : this.prisma.channelPost.findFirst({
            where: {
              deletedAt: null,
              channel: { OR: or },
              requiresConfirmation: true,
              createdAt: { gte: since },
              authorId: { not: me.userId },
              reads: { none: { userId: me.userId, confirmedAt: { not: null } } },
            },
            orderBy: { createdAt: 'desc' },
            select,
          }),
    ]);
    const posts = pending && !latest.some((p) => p.id === pending.id) ? [...latest, pending] : latest;
    const { stats, toAnswer } = staff ? await this.managerRecentFigures(staff, posts) : { stats: new Map(), toAnswer: new Map() };
    return posts.map((p) => {
      const tile = courseTile(p.channel);
      return {
        id: p.id,
        channelId: p.channelId,
        channelName: p.channel.name,
        body: preview(p.body, 240),
        author: person(p.author),
        createdAt: p.createdAt.toISOString(),
        unread: p.authorId !== me.userId && p.reads.length === 0,
        requiresConfirmation: p.requiresConfirmation,
        confirmed: !!p.reads[0]?.confirmedAt,
        confirmedAt: p.reads[0]?.confirmedAt?.toISOString() ?? null,
        channelScope: p.channel.scope,
        courseColor: tile?.color ?? null,
        courseIcon: tile?.icon ?? null,
        targetName: targetName(p.channel),
        stats: stats.get(p.id) ?? null,
        toAnswer: toAnswer.get(p.id) ?? 0,
      };
    });
  }

  /**
   * COM-005 FR .18, BR .8: read figures and *por responder* for the recent posts that sit in channels
   * the caller manages. Fixed queries: 1 which of the channels are managed, `managerFigures`' 2–4,
   * 1 replies of those posts; none when no post is managed.
   */
  private async managerRecentFigures(
    staff: StaffCaller,
    posts: { id: string; channelId: string; channel: ChannelRow }[],
  ): Promise<{ stats: Map<string, ChannelPostStats>; toAnswer: Map<string, number> }> {
    const stats = new Map<string, ChannelPostStats>();
    const toAnswer = new Map<string, number>();
    if (!posts.length) return { stats, toAnswer };
    const ids = [...new Set(posts.map((p) => p.channelId))];
    const managedIds = new Set(
      (
        await this.prisma.channel.findMany({
          where: { AND: [managedChannelWhere(staff), { id: { in: ids } }] },
          select: { id: true },
        })
      ).map((c) => c.id),
    );
    const managedPosts = posts.filter((p) => managedIds.has(p.channelId));
    if (!managedPosts.length) return { stats, toAnswer };
    const channels = [...new Map(managedPosts.map((p) => [p.channelId, p.channel])).values()];
    const byChannel = new Map<string, string[]>();
    for (const p of managedPosts) byChannel.set(p.channelId, [...(byChannel.get(p.channelId) ?? []), p.id]);

    const [figures, rows] = await Promise.all([
      managerFigures(this.prisma, channels, new Map(), new Date(), byChannel),
      this.prisma.channelReply.findMany({
        where: { deletedAt: null, postId: { in: managedPosts.map((p) => p.id) } },
        orderBy: { createdAt: 'asc' },
        select: {
          postId: true,
          authorId: true,
          threadUserId: true,
          author: { select: { role: { select: { name: true } } } },
        },
      }),
    ]);
    for (const f of figures.values()) for (const [id, s] of f.postStats) stats.set(id, s);

    const channelOf = new Map(managedPosts.map((p) => [p.id, p.channelId]));
    const open = channels.filter((c) => !isClosed(c));
    for (const r of waitingReplies(
      open,
      rows.map((r) => ({
        channelId: channelOf.get(r.postId) as string,
        postId: r.postId,
        threadUserId: r.threadUserId,
        authorId: r.authorId,
        author: replyAuthor(r.author?.role?.name, !!r.author),
      })),
    )) {
      toAnswer.set(r.postId, (toAnswer.get(r.postId) ?? 0) + 1);
    }
    return { stats, toAnswer };
  }

  /** FR .15: unread posts across the channels the caller belongs to. */
  async unreadCount(user: AuthUserContext | undefined): Promise<number> {
    return unreadChannelPostCount(this.prisma, requireUser(user).userId);
  }

  /** BR .2: what the caller may target at a level, for the create form. */
  async targets(user: AuthUserContext | undefined, scope: CreatableChannelScopeKey, schoolId?: string): Promise<ChannelTarget[]> {
    const staff = await requireStaff(this.prisma, user);
    const org = staff.organizationId;
    const school = schoolId ? { schoolId } : {};
    if (scope === 'ORGANIZATION') return [];
    if (!staff.admin && (scope === 'SCHOOL' || scope === 'STUDY_PLAN')) return [];
    switch (scope) {
      case 'SCHOOL':
        return (
          await this.prisma.school.findMany({ where: { organizationId: org }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
        ).map((s) => ({ id: s.id, name: s.name, context: null }));
      case 'STUDY_PLAN':
        return (
          await this.prisma.studyPlan.findMany({
            where: { school: { organizationId: org }, ...school },
            select: { id: true, name: true, school: { select: { name: true } } },
            orderBy: [{ level: 'asc' }, { name: 'asc' }],
          })
        ).map((p) => ({ id: p.id, name: p.name, context: p.school.name }));
      case 'CLASS_GROUP': {
        const where: Prisma.ClassGroupWhereInput = {
          organizationId: org,
          active: true,
          ...school,
          ...(staff.admin ? {} : staff.teacherId ? teacherClassGroupWhere(staff.teacherId) : { id: { in: [] } }),
        };
        return (
          await this.prisma.classGroup.findMany({
            where,
            select: { id: true, name: true, school: { select: { name: true } } },
            orderBy: { name: 'asc' },
          })
        ).map((g) => ({ id: g.id, name: g.name, context: g.school.name }));
      }
      case 'COURSE': {
        const where: Prisma.CourseWhereInput = {
          organizationId: org,
          ...school,
          ...(staff.admin ? {} : { teacherId: staff.teacherId ?? '' }),
        };
        return (
          await this.prisma.course.findMany({
            where,
            select: { id: true, name: true, studyPlan: { select: { name: true } } },
            orderBy: { name: 'asc' },
          })
        ).map((c) => ({ id: c.id, name: c.name, context: c.studyPlan.name }));
      }
    }
  }

  // ── Managing ────────────────────────────────────────────────────────────

  /** FR .1–.4, BR .1 / .2. */
  async create(user: AuthUserContext | undefined, input: CreateChannelInput): Promise<ChannelSummary> {
    const staff = await requireStaff(this.prisma, user);
    if (!input.audienceStudents && !input.audienceParents) throw new BadRequestException(AUDIENCE_REQUIRED);
    const target = await this.resolveTarget(staff, input.scope, input.targetId);

    const channel = await this.prisma.channel.create({
      data: {
        organizationId: staff.organizationId,
        scope: input.scope,
        ...target,
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        audienceStudents: input.audienceStudents,
        audienceParents: input.audienceParents,
        studentsCanReply: input.audienceStudents && !!input.studentsCanReply,
        parentsCanReply: input.audienceParents && !!input.parentsCanReply,
        replyVisibility: input.replyVisibility ?? 'PRIVATE',
        createdById: staff.userId,
      },
      include: CHANNEL_INCLUDE,
    });
    console.log(`[Channels] channel ${channel.id} (${channel.scope}) created by user ${staff.userId}`);
    return this.summary(channel, 'MANAGER', 0, undefined, 0, [], { reach: await this.reach(channel) });
  }

  /** FR .5. Level and target never change. */
  async update(user: AuthUserContext | undefined, channelId: string, input: UpdateChannelInput): Promise<ChannelSummary> {
    const { channel } = await this.manage(user, channelId);
    const audienceStudents = input.audienceStudents ?? channel.audienceStudents;
    const audienceParents = input.audienceParents ?? channel.audienceParents;
    if (!audienceStudents && !audienceParents) throw new BadRequestException(AUDIENCE_REQUIRED);
    const updated = await this.prisma.channel.update({
      where: { id: channelId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        audienceStudents,
        audienceParents,
        studentsCanReply: audienceStudents && (input.studentsCanReply ?? channel.studentsCanReply),
        parentsCanReply: audienceParents && (input.parentsCanReply ?? channel.parentsCanReply),
        ...(input.replyVisibility ? { replyVisibility: input.replyVisibility } : {}),
        ...(input.archived !== undefined ? { archivedAt: input.archived ? (channel.archivedAt ?? new Date()) : null } : {}),
      },
      include: CHANNEL_INCLUDE,
    });
    return this.summary(updated, 'MANAGER', 0, undefined, 0, [], { reach: await this.reach(updated) });
  }

  /** FR .6. */
  async createPost(user: AuthUserContext | undefined, channelId: string, input: CreateChannelPostInput): Promise<ChannelPost> {
    const { channel, staff } = await this.manage(user, channelId);
    if (isClosed(channel)) throw new ForbiddenException(ARCHIVED);
    const body = input.body.trim();
    // ACA-003 BR .9: the author's mentions, stored in the same write as the post.
    const mentioned = await this.mentions.resolveForAuthor(user, body, channel.schoolId);
    const post = await this.prisma.channelPost.create({
      data: {
        channelId,
        authorId: staff.userId,
        body,
        requiresConfirmation: !!input.requiresConfirmation,
        ...mentionsCreate(mentioned),
      },
      include: { author: PERSON, mentions: MENTION_SELECT },
    });
    const audience = await audienceMembers(this.prisma, channel);
    // MOB-003-S05: guardians in the audience get an in-app notification of a post to confirm.
    if (post.requiresConfirmation) {
      notifyInBackground(`post ${post.id}`, () => notifyConfirmationPost(this.prisma, post.id));
    }
    const forReader = await this.mentions.forReader(user, [post]);
    return this.toPost(post, null, 0, { audience: audience.size, read: 0, confirmed: 0 }, forReader.get(post.id));
  }

  async deletePost(user: AuthUserContext | undefined, channelId: string, postId: string): Promise<{ id: string }> {
    await this.manage(user, channelId);
    await this.findPost(channelId, postId);
    await this.prisma.channelPost.update({ where: { id: postId }, data: { deletedAt: new Date() } });
    return { id: postId };
  }

  /** FR .9: every audience member with when they read and confirmed. */
  async receipts(user: AuthUserContext | undefined, channelId: string, postId: string): Promise<ChannelReceipt[]> {
    const { channel } = await this.manage(user, channelId);
    await this.findPost(channelId, postId);
    const audience = await audienceMembers(this.prisma, channel);
    const reads = await this.prisma.channelPostRead.findMany({
      where: { postId, userId: { in: [...audience.keys()] } },
      select: { userId: true, readAt: true, confirmedAt: true },
    });
    const byUser = new Map(reads.map((r) => [r.userId, r]));
    return [...audience.values()]
      .map((m) => {
        const r = byUser.get(m.userId);
        return {
          user: { id: m.userId, name: m.name },
          kind: m.kind,
          students: m.students,
          readAt: r?.readAt.toISOString() ?? null,
          confirmedAt: r?.confirmedAt?.toISOString() ?? null,
        };
      })
      .sort((a, b) => a.user.name.localeCompare(b.user.name, 'es'));
  }

  // ── Reading ─────────────────────────────────────────────────────────────

  /** FR .7 / .9: the channel with its latest posts; stats for managers, own receipts for members. */
  async get(user: AuthUserContext | undefined, channelId: string): Promise<ChannelDetail> {
    const me = requireUser(user);
    const access = await this.access(me, channelId);
    const { channel } = access;
    const manager = access.role === 'MANAGER';

    const posts = await this.prisma.channelPost.findMany({
      where: { channelId, deletedAt: null },
      // FR-COM-003.17: an assignment channel's opening post comes first.
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      take: MAX_POSTS,
      include: {
        author: PERSON,
        reads: { where: { userId: me.userId }, select: { readAt: true, confirmedAt: true } },
        mentions: MENTION_SELECT,
      },
    });
    const mentioned = await this.mentions.forReader(me, posts);
    const postIds = posts.map((p) => p.id);

    const replyWhere: Prisma.ChannelReplyWhereInput = {
      postId: { in: postIds },
      deletedAt: null,
      ...(!manager && channel.replyVisibility === 'PRIVATE' ? { threadUserId: me.userId } : {}),
    };
    const replyCounts = postIds.length
      ? await this.prisma.channelReply.groupBy({ by: ['postId'], where: replyWhere, _count: { _all: true } })
      : [];
    const repliesBy = new Map(replyCounts.map((r) => [r.postId, r._count._all]));

    let stats: Map<string, { audience: number; read: number; confirmed: number }> | null = null;
    if (manager && postIds.length) {
      const audience = await audienceMembers(this.prisma, channel);
      const userIds = [...audience.keys()];
      const [read, confirmed] = await Promise.all([
        this.prisma.channelPostRead.groupBy({
          by: ['postId'],
          where: { postId: { in: postIds }, userId: { in: userIds } },
          _count: { _all: true },
        }),
        this.prisma.channelPostRead.groupBy({
          by: ['postId'],
          where: { postId: { in: postIds }, userId: { in: userIds }, confirmedAt: { not: null } },
          _count: { _all: true },
        }),
      ]);
      const readBy = new Map(read.map((r) => [r.postId, r._count._all]));
      const confBy = new Map(confirmed.map((r) => [r.postId, r._count._all]));
      stats = new Map(
        postIds.map((id) => [id, { audience: audience.size, read: readBy.get(id) ?? 0, confirmed: confBy.get(id) ?? 0 }]),
      );
    }

    // The latest post by date: `posts` lists an assignment channel's pinned post first.
    const latest = posts.reduce<(typeof posts)[number] | undefined>((a, p) => (!a || p.createdAt > a.createdAt ? p : a), undefined);
    const since = Date.now() - CONFIRMATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const latestStats = latest ? stats?.get(latest.id) : undefined;
    const figures: Partial<ChannelFigures> | undefined = manager
      ? {
          reach: await this.reach(channel),
          lastPost:
            latest && latestStats
              ? { author: person(latest.author), requiresConfirmation: latest.requiresConfirmation, stats: latestStats }
              : null,
          // The posts loaded here (the newest 50) stand in for the 30-day query of the list.
          unconfirmedPosts: isClosed(channel)
            ? 0
            : posts.filter((p) => {
                const s = stats?.get(p.id);
                return p.requiresConfirmation && p.createdAt.getTime() >= since && !!s && s.confirmed < s.audience;
              }).length,
        }
      : undefined;
    const unread = manager ? 0 : posts.filter((p) => p.reads.length === 0 && p.authorId !== me.userId).length;
    // BR-COM-005.8: the channel's `toAnswer` is the sum of its posts', from the same single query.
    const { waiting, conversations } = manager
      ? await this.replyFiguresByPost(channel)
      : { waiting: new Map<string, number>(), conversations: new Map<string, number>() };
    const canReply = manager ? !isClosed(channel) : memberCanReply(channel, access.kinds);
    return {
      ...this.summary(
        channel,
        access.role,
        unread,
        latest,
        [...waiting.values()].reduce((sum, n) => sum + n, 0),
        access.role === 'MEMBER' ? channelChildren(channel, access.ctx) : [],
        figures,
      ),
      canReply,
      posts: posts.map((p) =>
        this.toPost(p, p.reads[0] ?? null, repliesBy.get(p.id) ?? 0, stats?.get(p.id) ?? null, mentioned.get(p.id), waiting.get(p.id) ?? 0, conversations.get(p.id) ?? 0),
      ),
    };
  }

  /**
   * COM-005 FR .22: who the channel reaches now, for its managers, by the same rule as `reach` so the lists and the counts agree.
   * Two queries; names and groups only (COM-003 §8).
   */
  async members(user: AuthUserContext | undefined, channelId: string): Promise<ChannelMembers> {
    const me = requireUser(user);
    const { role, channel } = await this.access(me, channelId);
    if (role !== 'MANAGER') throw new ForbiddenException(MEMBERS_DENIED);
    const studentWhere = channelStudentWhere(channel);
    const byName = (a: ChannelMember, b: ChannelMember) => a.name.localeCompare(b.name, 'es');
    const [students, parents] = await Promise.all([
      channel.audienceStudents
        ? this.prisma.student.findMany({
            where: { ...studentWhere, userId: { not: null } },
            select: { userId: true, user: PERSON_SELECT, classGroup: { select: { name: true } } },
          })
        : null,
      channel.audienceParents
        ? this.prisma.parent.findMany({
            where: { organizationId: channel.organizationId, userId: { not: null }, students: { some: studentWhere } },
            select: {
              userId: true,
              user: PERSON_SELECT,
              students: { where: studentWhere, select: { id: true, firstName: true, fatherName: true } },
            },
          })
        : null,
    ]);
    return {
      channelId: channel.id,
      channelName: channel.name,
      students: students
        ? students
            .map((s): ChannelMember => ({ userId: s.userId ?? '', kind: 'STUDENT', name: personName(s.user), group: s.classGroup?.name ?? null, children: [] }))
            .sort(byName)
        : null,
      parents: parents
        ? parents
            .map(
              (p): ChannelMember => ({
                userId: p.userId ?? '',
                kind: 'PARENT',
                name: personName(p.user),
                group: null,
                children: p.students
                  .map((c) => ({ id: c.id, name: `${c.firstName} ${c.fatherName}`.trim() }))
                  .sort((a, b) => a.name.localeCompare(b.name, 'es')),
              }),
            )
            .sort(byName)
        : null,
    };
  }

  /**
   * COM-005 BR .4: accounts a post reaches, per side. For one channel; the list uses `managerFigures`. Students with an account at the channel's level;
   * parents with an account (one per parent row) of such students. A side the channel doesn't address is null.
   */
  private async reach(channel: ChannelRow): Promise<ChannelReach> {
    const studentWhere = channelStudentWhere(channel);
    const [students, parents] = await Promise.all([
      channel.audienceStudents ? this.prisma.student.count({ where: { ...studentWhere, userId: { not: null } } }) : null,
      channel.audienceParents
        ? this.prisma.parent.count({
            where: { organizationId: channel.organizationId, userId: { not: null }, students: { some: studentWhere } },
          })
        : null,
    ]);
    return { students, parents };
  }

  /** FR .8: opening a channel marks its posts read (members only). */
  async markRead(user: AuthUserContext | undefined, channelId: string): Promise<{ marked: number }> {
    const me = requireUser(user);
    const access = await this.access(me, channelId);
    if (access.role === 'MANAGER') return { marked: 0 };
    const unread = await this.prisma.channelPost.findMany({
      where: { channelId, deletedAt: null, reads: { none: { userId: me.userId } } },
      select: { id: true },
    });
    if (!unread.length) return { marked: 0 };
    const result = await this.prisma.channelPostRead.createMany({
      data: unread.map((p) => ({ postId: p.id, userId: me.userId })),
      skipDuplicates: true,
    });
    return { marked: result.count };
  }

  /** FR .8 / BR .6: confirm reading a post that asks for it. Can't be undone. */
  async confirm(user: AuthUserContext | undefined, channelId: string, postId: string): Promise<{ confirmedAt: string }> {
    const me = requireUser(user);
    const access = await this.access(me, channelId);
    if (access.role === 'MANAGER') throw new ForbiddenException('Solo los miembros del canal confirman la lectura');
    const post = await this.findPost(channelId, postId);
    if (!post.requiresConfirmation) throw new BadRequestException(NO_CONFIRMATION);
    const existing = await this.prisma.channelPostRead.findUnique({
      where: { postId_userId: { postId, userId: me.userId } },
      select: { confirmedAt: true },
    });
    if (existing?.confirmedAt) return { confirmedAt: existing.confirmedAt.toISOString() };
    const now = new Date();
    await this.prisma.channelPostRead.upsert({
      where: { postId_userId: { postId, userId: me.userId } },
      create: { postId, userId: me.userId, readAt: now, confirmedAt: now },
      update: { confirmedAt: now },
    });
    return { confirmedAt: now.toISOString() };
  }

  /** FR .10 / BR .5: the replies the caller may see, grouped by member in PRIVATE channels. */
  async replies(
    user: AuthUserContext | undefined,
    channelId: string,
    postId: string,
    memberUserId?: string,
  ): Promise<ChannelReplyThread[]> {
    const me = requireUser(user);
    const access = await this.access(me, channelId);
    await this.findPost(channelId, postId);
    const { channel } = access;
    const manager = access.role === 'MANAGER';
    const isPrivate = channel.replyVisibility === 'PRIVATE';

    const where: Prisma.ChannelReplyWhereInput = { postId, deletedAt: null };
    if (isPrivate) {
      if (!manager) where.threadUserId = me.userId;
      else if (memberUserId) where.threadUserId = memberUserId;
    }
    const rows = await this.prisma.channelReply.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      include: { author: PERSON, threadUser: PERSON, mentions: MENTION_SELECT },
    });
    const mentioned = await this.mentions.forReader(me, rows);
    const managerIds = await this.managerIdsAmong(channel, [...new Set(rows.map((r) => r.authorId).filter(Boolean) as string[])]);
    const toReply = (r: (typeof rows)[number]) => ({
      id: r.id,
      body: r.body,
      author: person(r.author),
      fromManager: !!r.authorId && managerIds.has(r.authorId),
      createdAt: r.createdAt.toISOString(),
      mentions: mentioned.get(r.id) ?? [],
    });

    if (!isPrivate) return [{ member: null, replies: rows.map(toReply) }];
    const threads = new Map<string, ChannelReplyThread>();
    for (const r of rows) {
      // Replies written before the channel turned PRIVATE have no thread: they belong to their author.
      const key = r.threadUserId ?? r.authorId ?? 'unknown';
      const owner = r.threadUser ?? r.author;
      const thread = threads.get(key) ?? { member: person(owner), replies: [] };
      thread.replies.push(toReply(r));
      threads.set(key, thread);
    }
    return [...threads.values()].sort(
      (a, b) => (b.replies[b.replies.length - 1]?.createdAt ?? '').localeCompare(a.replies[a.replies.length - 1]?.createdAt ?? ''),
    );
  }

  /** FR .10 / BR .5. */
  async reply(
    user: AuthUserContext | undefined,
    channelId: string,
    postId: string,
    input: CreateChannelReplyInput,
  ): Promise<ChannelReplyThread> {
    const me = requireUser(user);
    const access = await this.access(me, channelId);
    await this.findPost(channelId, postId);
    const { channel } = access;
    if (isClosed(channel)) throw new ForbiddenException(ARCHIVED);
    const isPrivate = channel.replyVisibility === 'PRIVATE';

    let threadUserId: string | null = null;
    if (access.role === 'MANAGER') {
      if (isPrivate) {
        if (!input.threadUserId) throw new BadRequestException(THREAD_REQUIRED);
        const audience = await audienceMembers(this.prisma, channel);
        if (!audience.has(input.threadUserId)) throw new BadRequestException(THREAD_REQUIRED);
        threadUserId = input.threadUserId;
      }
    } else {
      if (!memberCanReply(channel, access.kinds)) throw new ForbiddenException(REPLIES_DISABLED);
      threadUserId = isPrivate ? me.userId : null;
    }

    const body = input.body.trim();
    const mentioned = await this.mentions.resolveForAuthor(me, body, channel.schoolId);
    await this.prisma.channelReply.create({
      data: { postId, authorId: me.userId, threadUserId, body, ...mentionsCreate(mentioned) },
    });
    const threads = await this.replies(me, channelId, postId, threadUserId ?? undefined);
    return isPrivate
      ? (threads.find((t) => t.member?.id === threadUserId) ?? { member: null, replies: [] })
      : threads[0];
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private summary(
    c: ChannelRow,
    role: 'MANAGER' | 'MEMBER',
    unread: number,
    last: { body: string; createdAt: Date; author?: { id: string; name: string | null; firstName: string; lastName: string } | null } | undefined,
    toAnswer = 0,
    children: { id: string; name: string }[] = [],
    figures: Partial<ChannelFigures> = {},
  ): ChannelSummary {
    const manager = role === 'MANAGER';
    const tile = courseTile(c);
    return {
      id: c.id,
      scope: c.scope,
      organizationId: c.organizationId,
      targetName: targetName(c),
      schoolId: c.schoolId,
      schoolName: c.school?.name ?? null,
      studyPlanId: c.studyPlanId,
      classGroupId: c.classGroupId,
      courseId: c.courseId,
      assignmentId: c.assignmentId,
      assignmentKey: c.assignment?.key ?? null,
      closesAt: c.closesAt?.toISOString() ?? null,
      name: c.name,
      description: c.description,
      audienceStudents: c.audienceStudents,
      audienceParents: c.audienceParents,
      studentsCanReply: c.studentsCanReply,
      parentsCanReply: c.parentsCanReply,
      replyVisibility: c.replyVisibility,
      archived: isClosed(c),
      role,
      unread,
      toAnswer: role === 'MANAGER' ? toAnswer : 0,
      lastPostAt: last?.createdAt.toISOString() ?? null,
      lastPostPreview: last ? preview(last.body) : null,
      lastPostAuthor: person(last?.author ?? null),
      lastPost: manager ? (figures.lastPost ?? null) : null,
      unconfirmedPosts: manager ? (figures.unconfirmedPosts ?? 0) : 0,
      reach: manager ? (figures.reach ?? null) : null,
      courseColor: tile?.color ?? null,
      courseIcon: tile?.icon ?? null,
      children,
    };
  }

  private toPost(
    p: {
      id: string;
      body: string;
      createdAt: Date;
      requiresConfirmation: boolean;
      pinned: boolean;
      author: { id: string; name: string | null; firstName: string; lastName: string } | null;
    },
    read: { readAt: Date; confirmedAt: Date | null } | null,
    replyCount: number,
    stats: { audience: number; read: number; confirmed: number } | null,
    mentions: MessageMention[] = [],
    toAnswer = 0,
    conversations = 0,
  ): ChannelPost {
    return {
      id: p.id,
      body: p.body,
      author: person(p.author),
      createdAt: p.createdAt.toISOString(),
      requiresConfirmation: p.requiresConfirmation,
      pinned: p.pinned,
      readAt: read?.readAt.toISOString() ?? null,
      confirmedAt: read?.confirmedAt?.toISOString() ?? null,
      replyCount,
      stats,
      toAnswer,
      conversations,
      mentions,
    };
  }

  /**
   * For managers, per post of one channel: BR-COM-005.8's replies waiting for an answer (BR-COM-003.12
   * applied to each post; none once the channel is closed) and, in a PRIVATE channel, the member
   * conversations (FR-COM-005.16). One query for the channel's replies.
   */
  private async replyFiguresByPost(channel: ChannelRow): Promise<{ waiting: Map<string, number>; conversations: Map<string, number> }> {
    const rows = await this.prisma.channelReply.findMany({
      where: { deletedAt: null, post: { deletedAt: null, channelId: channel.id } },
      orderBy: { createdAt: 'asc' },
      select: {
        postId: true,
        authorId: true,
        threadUserId: true,
        author: { select: { role: { select: { name: true } } } },
      },
    });
    const replies = rows.map((r) => ({
      channelId: channel.id,
      postId: r.postId,
      threadUserId: r.threadUserId,
      authorId: r.authorId,
      author: replyAuthor(r.author?.role?.name, !!r.author),
    }));
    const waiting = new Map<string, number>();
    if (!isClosed(channel)) {
      for (const r of waitingReplies([channel], replies)) waiting.set(r.postId, (waiting.get(r.postId) ?? 0) + 1);
    }
    const members = new Map<string, Set<string>>();
    if (channel.replyVisibility === 'PRIVATE') {
      for (const r of replies) {
        const member = r.threadUserId ?? (r.author === 'MEMBER' ? r.authorId : null);
        if (member) members.set(r.postId, (members.get(r.postId) ?? new Set<string>()).add(member));
      }
    }
    return { waiting, conversations: new Map([...members].map(([postId, set]) => [postId, set.size])) };
  }

  /**
   * FR-COM-003.19, BR .12: replies waiting for a manager, per open channel the caller manages. One
   * query for every channel's replies, counted in memory (`countToAnswer`).
   */
  private async toAnswerByChannel(channels: ChannelRow[]): Promise<Map<string, number>> {
    const open = channels.filter((c) => !isClosed(c));
    if (!open.length) return new Map();
    const rows = await this.prisma.channelReply.findMany({
      where: { deletedAt: null, post: { deletedAt: null, channelId: { in: open.map((c) => c.id) } } },
      orderBy: { createdAt: 'asc' },
      select: {
        postId: true,
        authorId: true,
        threadUserId: true,
        post: { select: { channelId: true } },
        author: { select: { role: { select: { name: true } } } },
      },
    });
    return countToAnswer(
      open,
      rows.map((r) => ({
        channelId: r.post.channelId,
        postId: r.postId,
        threadUserId: r.threadUserId,
        authorId: r.authorId,
        author: replyAuthor(r.author?.role?.name, !!r.author),
      })),
    );
  }

  private async unreadByChannel(userId: string, channelIds: string[]): Promise<Map<string, number>> {
    const rows = await this.prisma.channelPost.groupBy({
      by: ['channelId'],
      where: {
        channelId: { in: channelIds },
        deletedAt: null,
        authorId: { not: userId },
        reads: { none: { userId } },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.channelId, r._count._all]));
  }

  /** BR .3 / .4: manager if the caller could create it, member if in its audience; 404 otherwise. */
  private async access(me: AuthUserContext, channelId: string): Promise<Access> {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId }, include: CHANNEL_INCLUDE });
    if (!channel) throw new NotFoundException(CHANNEL_NOT_FOUND);
    const staff = await staffCaller(this.prisma, me);
    if (staff && (await this.manages(staff, channelId))) return { role: 'MANAGER', channel, staff };
    const ctx: MemberContext = await memberContext(this.prisma, me.userId);
    const kinds = memberKinds(channel, ctx);
    if (!kinds.size) throw new NotFoundException(CHANNEL_NOT_FOUND);
    return { role: 'MEMBER', channel, kinds, ctx };
  }

  private async manage(user: AuthUserContext | undefined, channelId: string) {
    const staff = await requireStaff(this.prisma, user);
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId }, include: CHANNEL_INCLUDE });
    if (!channel || channel.organizationId !== staff.organizationId) throw new NotFoundException(CHANNEL_NOT_FOUND);
    if (!(await this.manages(staff, channelId))) throw new ForbiddenException(TARGET_DENIED);
    return { channel, staff };
  }

  private async manages(staff: StaffCaller, channelId: string): Promise<boolean> {
    return (await this.prisma.channel.count({ where: { AND: [{ id: channelId }, managedChannelWhere(staff)] } })) > 0;
  }

  /** Which of these users manage the channel: its organization's admins, or teachers per BR .2. */
  private async managerIdsAmong(channel: ChannelRow, userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, organizationId: true, role: { select: { name: true } }, teacher: { select: { id: true } } },
    });
    const result = new Set<string>();
    for (const u of users) {
      const role = u.role?.name?.toUpperCase() ?? '';
      if (!role || role === 'PARENT' || role === 'STUDENT' || u.organizationId !== channel.organizationId) continue;
      if (role !== 'TEACHER') {
        result.add(u.id);
        continue;
      }
      const staff: StaffCaller = { userId: u.id, organizationId: channel.organizationId, admin: false, teacherId: u.teacher?.id ?? null };
      if (await this.manages(staff, channel.id)) result.add(u.id);
    }
    return result;
  }

  private async findPost(channelId: string, postId: string) {
    const post = await this.prisma.channelPost.findFirst({
      where: { id: postId, channelId, deletedAt: null },
      select: { id: true, requiresConfirmation: true },
    });
    if (!post) throw new NotFoundException(POST_NOT_FOUND);
    return post;
  }

  /** BR .2: the target exists in the caller's organization and the caller may address it. */
  private async resolveTarget(
    staff: StaffCaller,
    scope: CreatableChannelScopeKey,
    targetId: string | undefined,
  ): Promise<Pick<Prisma.ChannelUncheckedCreateInput, 'schoolId' | 'studyPlanId' | 'classGroupId' | 'courseId'>> {
    const org = staff.organizationId;
    if (scope === 'ORGANIZATION') {
      if (!staff.admin) throw new ForbiddenException(ADMIN_LEVEL_ONLY);
      return {};
    }
    if (!targetId) throw new BadRequestException(TARGET_REQUIRED);
    if (!staff.admin && (scope === 'SCHOOL' || scope === 'STUDY_PLAN')) throw new ForbiddenException(ADMIN_LEVEL_ONLY);

    switch (scope) {
      case 'SCHOOL': {
        const school = await this.prisma.school.findFirst({ where: { id: targetId, organizationId: org }, select: { id: true } });
        if (!school) throw new NotFoundException(TARGET_REQUIRED);
        return { schoolId: school.id };
      }
      case 'STUDY_PLAN': {
        const plan = await this.prisma.studyPlan.findFirst({
          where: { id: targetId, school: { organizationId: org } },
          select: { id: true, schoolId: true },
        });
        if (!plan) throw new NotFoundException(TARGET_REQUIRED);
        return { schoolId: plan.schoolId, studyPlanId: plan.id };
      }
      case 'CLASS_GROUP': {
        const group = await this.prisma.classGroup.findFirst({
          where: {
            id: targetId,
            organizationId: org,
            ...(staff.admin ? {} : teacherClassGroupWhere(staff.teacherId ?? '')),
          },
          select: { id: true, schoolId: true },
        });
        if (!group) {
          if (staff.admin) throw new NotFoundException(TARGET_REQUIRED);
          throw new ForbiddenException(TARGET_DENIED);
        }
        return { schoolId: group.schoolId, classGroupId: group.id };
      }
      case 'COURSE': {
        const course = await this.prisma.course.findFirst({
          where: { id: targetId, organizationId: org },
          select: { id: true, schoolId: true, teacherId: true },
        });
        if (!course) throw new NotFoundException(TARGET_REQUIRED);
        if (!staff.admin && (!staff.teacherId || course.teacherId !== staff.teacherId))
          throw new ForbiddenException(TARGET_DENIED);
        return { schoolId: course.schoolId, courseId: course.id };
      }
    }
  }
}
