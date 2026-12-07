import { AuthUserContext } from '@/auth';
import { extractKeys, MessageMention } from '@/shared';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { AssignmentAccessService, GroupScope } from './assignment-access.service';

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
   */
  async forReader(
    user: AuthUserContext | undefined,
    messages: { id: string; mentions?: MentionRow[] }[],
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

    const assignments = await this.prisma.assignment.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        title: true,
        courseId: true,
        course: { select: { name: true } },
        dates: { select: { classGroupId: true } },
      },
    });
    const scopes = new Map<string, GroupScope | 'DENIED'>();
    for (const courseId of new Set(assignments.map((a) => a.courseId))) {
      try {
        scopes.set(courseId, await this.access.courseScope(user, courseId));
      } catch {
        scopes.set(courseId, 'DENIED');
      }
    }
    const visible = new Map<string, MessageMention>();
    for (const a of assignments) {
      const scope = scopes.get(a.courseId);
      if (scope === undefined || scope === 'DENIED') continue;
      // Students and parents see an assignment through the dates of their groups.
      if (scope !== null && !a.dates.some((d) => scope.includes(d.classGroupId))) continue;
      visible.set(a.id, { key: '', assignmentId: a.id, title: a.title, courseName: a.course.name });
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
}
