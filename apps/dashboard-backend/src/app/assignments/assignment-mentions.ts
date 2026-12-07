import { AuthUserContext } from '@/auth';
import { extractKeys, MessageMention } from '@/shared';
import { Prisma } from '@generated/prisma';
import { Injectable } from '@nestjs/common';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { PrismaService } from '../prisma.service';
import { AssignmentAccessService } from './assignment-access.service';
import { MentionableAssignment } from './entities/mentionable-assignment.entity';

export { extractKeys };

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/** The permission `GET /assignments/:id` asks for (`Perm.VIEW_ASSIGNMENTS`). */
const VIEW_ASSIGNMENTS = 'VIEW_ASSIGNMENTS';

/**
 * Same rule as `PermissionsGuard`: admins pass any permission check, everyone else needs it in their
 * role. Without it the caller can't open assignments, so they neither mention nor see mentions (Q4).
 */
export function canViewAssignments(user: AuthUserContext | undefined): boolean {
  if (!user?.userId) return false;
  if (ADMIN_ROLES.has(user.role?.toUpperCase() ?? '')) return true;
  return !!user.permissions?.includes(VIEW_ASSIGNMENTS);
}

/** At most this many suggestions (FR .8). */
export const MENTIONABLE_LIMIT = 8;
/** Candidates read per query before the accent-insensitive filter (see `mentionable`). */
const CANDIDATES = 400;
const EXACT_CANDIDATES = 100;

/** Lower case without accents, so "Guía" and "guia" compare equal. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export interface MentionableQuery {
  search?: string;
  courseId?: string;
  studentId?: string;
  schoolId?: string;
}

/** A mention as stored with a message. */
export interface MentionRow {
  key: string;
  assignmentId: string | null;
}

/** What to store for a message: one row per key the author may see. */
export interface ResolvedMention {
  key: string;
  assignmentId: string;
}

/** The Prisma nested-create input for a message's mentions. */
export function mentionsCreate(mentions: ResolvedMention[]) {
  return mentions.length
    ? { mentions: { create: mentions.map((m) => ({ key: m.key, assignmentId: m.assignmentId })) } }
    : {};
}

/** The read side: what to select with every message so `forReader` can run without more queries. */
export const MENTION_SELECT = { select: { key: true, assignmentId: true }, orderBy: { id: 'asc' } } as const;

/**
 * ACA-003 mentions (FR .6, .7). Written once, as the author, when a message is sent (BR .9); drawn per
 * reader when it is read (BR .10), so nobody learns of an assignment they may not see.
 */
@Injectable()
export class AssignmentMentionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AssignmentAccessService,
  ) {}

  /**
   * BR .6, .9: the assignments the author may see among the keys in `body`, with S01's resolution
   * (their organizations only; `schoolId` first, else their only match; then the usual read check).
   * Never throws for a key: one that doesn't resolve simply isn't a mention.
   */
  async resolveForAuthor(
    user: AuthUserContext | undefined,
    body: string,
    schoolId?: string | null,
  ): Promise<ResolvedMention[]> {
    if (!canViewAssignments(user)) return [];
    const keys = extractKeys(body);
    if (!keys.length) return [];
    const resolved = await Promise.all(
      keys.map(async (key): Promise<ResolvedMention | null> => {
        try {
          const { ref } = await this.access.resolveKey(user, key, schoolId ?? undefined);
          return { key, assignmentId: ref.id };
        } catch {
          return null;
        }
      }),
    );
    return resolved.filter((m): m is ResolvedMention => !!m);
  }

  /**
   * BR .10: each message's mentions as this reader may see them, for a whole page at once. One query
   * loads every mentioned assignment, and visibility is checked once per distinct course. A mention the
   * reader may not see, or whose assignment is gone, is just `{ key }`.
   *
   * ACA-003-S04: a visible mention also carries its `courseId`; for a parent, also the `studentId` of
   * the child whose assignment page the app opens: the conversation's child (`context.studentId`) if
   * that child sees the assignment, else the first of the parent's children by first name who does.
   * It comes from the same query (the rule's per-student rows plus each assignment's enrolments and
   * group dates), so there is no query per mention.
   */
  async forReader(
    user: AuthUserContext | undefined,
    messages: { id: string; mentions?: MentionRow[] }[],
    context: { studentId?: string | null } = {},
  ): Promise<Map<string, MessageMention[]>> {
    const byMessage = new Map<string, MessageMention[]>();
    const keysOnly = () => {
      for (const m of messages)
        byMessage.set(
          m.id,
          (m.mentions ?? []).map((r) => ({ key: r.key })),
        );
      return byMessage;
    };
    const ids = [
      ...new Set(
        messages.flatMap((m) => (m.mentions ?? []).map((r) => r.assignmentId)).filter((id): id is string => !!id),
      ),
    ];
    if (!ids.length || !canViewAssignments(user)) return keysOnly();

    // One reader rule (`readableAssignments`), applied in the query: what it doesn't return is not visible.
    const readable = await this.access.readableAssignments(user);
    if (!readable) return keysOnly();
    const isParent = user?.role?.toUpperCase() === 'PARENT';
    const children = isParent ? readable.students : [];
    const assignments = await this.prisma.assignment.findMany({
      where: { AND: [{ id: { in: ids } }, readable.where] },
      select: {
        id: true,
        title: true,
        courseId: true,
        course: {
          select: {
            name: true,
            organizationId: true,
            ...(isParent
              ? { enrollments: { where: { ...ACTIVE_ENROLLMENT, studentId: { in: children.map((c) => c.id) } }, select: { studentId: true } } }
              : {}),
          },
        },
        ...(isParent ? { dates: { where: { classGroupId: { in: readable.groupIds ?? [] } }, select: { classGroupId: true } } } : {}),
      },
    });
    // Children in the order the app picks from: by first name, then id.
    const byName = [...children].sort((a, b) => a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id));
    const visible = new Map<string, MessageMention>();
    for (const a of assignments) {
      const mention: MessageMention = {
        key: '',
        assignmentId: a.id,
        title: a.title,
        courseName: a.course.name,
        courseId: a.courseId,
      };
      if (isParent) {
        const enrolled = new Set((a.course.enrollments ?? []).map((e) => e.studentId));
        const groups = new Set((a.dates ?? []).map((d) => d.classGroupId));
        const sees = (c: (typeof children)[number]) =>
          c.organizationId === a.course.organizationId && enrolled.has(c.id) && groups.has(c.classGroupId);
        const preferred = byName.find((c) => c.id === context.studentId);
        const child = preferred && sees(preferred) ? preferred : byName.find(sees);
        if (child) mention.studentId = child.id;
      }
      visible.set(a.id, mention);
    }

    for (const m of messages) {
      byMessage.set(
        m.id,
        (m.mentions ?? []).map((r): MessageMention => {
          const found = r.assignmentId ? visible.get(r.assignmentId) : undefined;
          return found ? { ...found, key: r.key } : { key: r.key };
        }),
      );
    }
    return byMessage;
  }

  /**
   * FR .8: up to 8 assignments for the `#` list. Visibility is exactly the reader rule of the chips
   * (`readableAssignments`, applied in the query). `courseId`, `studentId` and `schoolId` only re-rank:
   * the context course, or the child's courses, first; then the context school; then the rest, each
   * group by latest due date. A `studentId` that isn't the caller's own child (or, for staff, a student
   * of their organization) is ignored.
   *
   * Matching is case- and accent-insensitive: the key starts with the query, or the title contains it.
   * The database has no `unaccent` extension (none in the migrations), so Postgres narrows by key prefix
   * and title substring (case-insensitive, accents as typed) and a bounded set of the newest visible
   * assignments is filtered here with accents folded; the union of both is ranked.
   */
  async mentionable(user: AuthUserContext | undefined, query: MentionableQuery): Promise<MentionableAssignment[]> {
    if (!canViewAssignments(user)) return [];
    const readable = await this.access.readableAssignments(user);
    if (!readable) return [];
    const { where: visible, groupIds } = readable;

    const search = (query.search ?? '').trim().replace(/^#+/, '');
    const needle = fold(search);
    const contextCourses = await this.contextCourses(user!, query);
    if (query.courseId) contextCourses.add(query.courseId);

    const select = {
      id: true,
      key: true,
      title: true,
      date: true,
      schoolId: true,
      courseId: true,
      course: { select: { name: true } },
      dates: { select: { date: true, classGroupId: true } },
    } satisfies Prisma.AssignmentSelect;
    const read = (extra: Prisma.AssignmentWhereInput, take: number) =>
      this.prisma.assignment.findMany({
        where: { AND: [visible, extra] },
        select,
        orderBy: [{ date: 'desc' }, { id: 'asc' }],
        take,
      });
    const scopes: Prisma.AssignmentWhereInput[] = [{}];
    // The context course's own assignments are read separately so a busy school can't push them out.
    if (contextCourses.size) scopes.push({ courseId: { in: [...contextCourses] } });
    const filters: [Prisma.AssignmentWhereInput, number][] = [[{}, CANDIDATES]];
    if (search) {
      filters.push([
        { OR: [{ key: { startsWith: search, mode: 'insensitive' } }, { title: { contains: search, mode: 'insensitive' } }] },
        EXACT_CANDIDATES,
      ]);
    }
    const batches = await Promise.all(
      scopes.flatMap((scope) => filters.map(([filter, take]) => read({ AND: [scope, filter] }, take))),
    );

    const seen = new Map<string, (typeof batches)[number][number]>();
    for (const row of batches.flat()) seen.set(row.id, row);

    const ranked = [...seen.values()]
      .filter((a) => !needle || fold(a.key).startsWith(needle) || fold(a.title).includes(needle))
      .map((a) => {
        const dates = groupIds ? a.dates.filter((d) => groupIds.includes(d.classGroupId)).map((d) => d.date) : [a.date];
        const dueDate = dates.reduce((latest, d) => (d > latest ? d : latest), dates[0] ?? a.date);
        const tier = contextCourses.has(a.courseId) ? 0 : query.schoolId && a.schoolId === query.schoolId ? 1 : 2;
        return { a, dueDate, tier };
      })
      .sort((x, y) => x.tier - y.tier || y.dueDate.getTime() - x.dueDate.getTime() || x.a.key.localeCompare(y.a.key));

    return ranked.slice(0, MENTIONABLE_LIMIT).map(({ a, dueDate }) => ({
      id: a.id,
      key: a.key,
      title: a.title,
      courseId: a.courseId,
      courseName: a.course.name,
      dueDate,
    }));
  }

  /** The courses of the child in `studentId`, if the caller may use that child as context; else none. */
  private async contextCourses(user: AuthUserContext, query: MentionableQuery): Promise<Set<string>> {
    if (!query.studentId) return new Set();
    const role = user.role?.toUpperCase();
    let who: Prisma.StudentWhereInput | null = null;
    if (role === 'PARENT') who = { parents: { some: { userId: user.userId } } };
    else if (role === 'STUDENT') who = { userId: user.userId };
    else if (user.organizationId) who = { organizationId: user.organizationId };
    if (!who) return new Set();
    const student = await this.prisma.student.findFirst({
      where: { AND: [{ id: query.studentId }, who] },
      select: { courseEnrollments: { where: ACTIVE_ENROLLMENT, select: { courseId: true } } },
    });
    return new Set((student?.courseEnrollments ?? []).map((e) => e.courseId));
  }
}
