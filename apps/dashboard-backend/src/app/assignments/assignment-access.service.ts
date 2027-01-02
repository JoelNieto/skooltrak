import { AuthUserContext } from '@/auth';
import { apiError, errorText } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { enrolledCourses, enrolledIn } from '../courses/course-roster';
import { PrismaService } from '../prisma.service';
import { normalizeKey } from './assignment-key';

export const NOT_FOUND = errorText('work.assignmentNotFound');
export const WRITE_DENIED = errorText('work.assignmentWriteDenied');
export const READ_DENIED = errorText('work.assignmentsDenied');
export const MOVE_DENIED = errorText('work.assignmentMoveDenied');
export const GROUP_MISMATCH = errorText('work.assignmentGroupMismatch');
export const TEACHER_MISMATCH = errorText('work.assignmentTeacherMismatch');

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/**
 * Which class groups' assignment dates the caller may see. `null` means every group: staff (admins
 * and teachers) of the organization. Students and parents get their own or their children's groups.
 */
export type GroupScope = string[] | null;

/** A student the reader rule counts: the caller's own record, or one of their children. */
export interface ReadableStudent {
  id: string;
  firstName: string;
  organizationId: string;
  classGroupId: string;
}

export interface ReadableAssignments {
  where: Prisma.AssignmentWhereInput;
  groupIds: string[] | null;
  students: ReadableStudent[];
}

type CourseRef = { id: string; organizationId: string; schoolId: string; teacherId: string | null };

/**
 * Who may read or change assignments:
 * - writes: an admin of the course's organization, or the course's teacher;
 * - reads: admins and teachers of the organization; an enrolled student or a linked parent of one,
 *   limited to their class groups' dates.
 */
@Injectable()
export class AssignmentAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Throws 403 unless the caller may create, change or delete this course's assignments. */
  async assertCanWrite(user: AuthUserContext | undefined, courseId: string): Promise<CourseRef> {
    const course = await this.course(courseId);
    if (!user?.userId || user.organizationId !== course.organizationId) throw new ForbiddenException(apiError('work.assignmentWriteDenied'));
    if (isAdmin(user)) return course;
    if (user.role?.toUpperCase() === 'TEACHER' && course.teacherId) {
      const teacher = await this.prisma.teacher.findFirst({
        where: { userId: user.userId, organizationId: course.organizationId },
        select: { id: true },
      });
      if (teacher?.id === course.teacherId) return course;
    }
    throw new ForbiddenException(apiError('work.assignmentWriteDenied'));
  }

  /** The class groups whose dates the caller may see in this course (403 when none). */
  async courseScope(user: AuthUserContext | undefined, courseId: string): Promise<GroupScope> {
    const course = await this.course(courseId);
    return this.scope(user, course.organizationId, { organizationId: course.organizationId, ...enrolledIn(course.id) });
  }

  /** The class groups whose dates the caller may see in this school (403 when none). */
  async schoolScope(user: AuthUserContext | undefined, schoolId: string): Promise<GroupScope> {
    const school = await this.prisma.school.findUnique({ where: { id: schoolId }, select: { organizationId: true } });
    if (!school) throw new NotFoundException(apiError('access.schoolNotFound'));
    return this.scope(user, school.organizationId, { organizationId: school.organizationId, schoolId });
  }

  /**
   * The one reader rule for assignments as a Prisma filter (ACA-003 BR .10, FR .8): organization, then
   * the course's scope, then for students and parents a date for one of their groups. It is the same
   * rule as `courseScope` followed by the dates check, but applied in the database, so chips (S02) and
   * `#` suggestions (S03) can't drift apart. `null` means the caller sees no assignment at all;
   * `groupIds` is the groups whose dates they see (`null`: every group, i.e. staff). `students` is
   * the rule's per-student rows (the caller's own record, or their children), empty for staff, so a
   * caller can tell which of them an assignment is visible to without asking again (ACA-003-S04).
   */
  async readableAssignments(user: AuthUserContext | undefined): Promise<ReadableAssignments | null> {
    if (!user?.userId) return null;
    const role = user.role?.toUpperCase();
    if (role === 'TEACHER' || isAdmin(user)) {
      return user.organizationId
        ? { where: { course: { organizationId: user.organizationId } }, groupIds: null, students: [] }
        : null;
    }
    let link: Prisma.StudentWhereInput | null = null;
    if (role === 'STUDENT' && user.organizationId) link = { userId: user.userId, organizationId: user.organizationId };
    // Parents may span organizations (BR-HOM-001.9): each child's enrollment decides.
    if (role === 'PARENT') link = { parents: { some: { userId: user.userId } } };
    if (!link) return null;
    const rows = await this.prisma.student.findMany({
      where: link,
      select: { id: true, firstName: true, organizationId: true, classGroupId: true },
    });
    const own = rows.filter((r): r is typeof r & { classGroupId: string } => !!r.classGroupId);
    if (!own.length) return null;
    return {
      where: {
        OR: own.map((r) => ({
          course: { organizationId: r.organizationId, ...enrolledCourses({ id: r.id }) },
          dates: { some: { classGroupId: r.classGroupId } },
        })),
      },
      groupIds: [...new Set(own.map((r) => r.classGroupId))],
      students: own,
    };
  }

  async assignmentRef(id: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      select: { id: true, courseId: true, schoolId: true },
    });
    if (!assignment) throw new NotFoundException(apiError('work.assignmentNotFound'));
    return assignment;
  }

  /**
   * ACA-003 BR .6, .7: the assignment a key stands for, with the caller's group scope. Only the
   * caller's organizations are searched (a parent's: their children's). A given school wins when it
   * is one of them and has the key; otherwise the caller's only match is used. No match, several,
   * or any refusal of the usual read check is the same 404 as a missing assignment.
   */
  async resolveKey(
    user: AuthUserContext | undefined,
    key: string,
    schoolId?: string,
  ): Promise<{ ref: { id: string; courseId: string; schoolId: string }; scope: GroupScope }> {
    if (!user?.userId) throw new ForbiddenException(apiError('access.notAuthenticated'));
    const organizationIds = await this.callerOrganizations(user);
    if (!organizationIds.length) throw new NotFoundException(apiError('work.assignmentNotFound'));

    const matches = await this.prisma.assignment.findMany({
      where: { key: normalizeKey(key), school: { organizationId: { in: organizationIds } } },
      select: { id: true, courseId: true, schoolId: true },
    });
    let ref = schoolId ? matches.find((m) => m.schoolId === schoolId) : undefined;
    if (!ref && schoolId) {
      // A school of another organization is refused outright, even if the caller's own school has the key.
      const school = await this.prisma.school.findUnique({ where: { id: schoolId }, select: { organizationId: true } });
      if (!school || !organizationIds.includes(school.organizationId))
        throw new NotFoundException(apiError('work.assignmentNotFound'));
    }
    ref ??= matches.length === 1 ? matches[0] : undefined;
    if (!ref) throw new NotFoundException(apiError('work.assignmentNotFound'));

    try {
      return { ref, scope: await this.courseScope(user, ref.courseId) };
    } catch (e) {
      if (e instanceof ForbiddenException || e instanceof NotFoundException)
        throw new NotFoundException(apiError('work.assignmentNotFound'));
      throw e;
    }
  }

  /** The caller's organization, or for a parent the organizations of their children (BR-HOM-001.9). */
  private async callerOrganizations(user: AuthUserContext): Promise<string[]> {
    if (user.role?.toUpperCase() === 'PARENT') {
      const rows = await this.prisma.student.findMany({
        where: { parents: { some: { userId: user.userId } } },
        select: { organizationId: true },
      });
      return [...new Set(rows.map((r) => r.organizationId))];
    }
    return user.organizationId ? [user.organizationId] : [];
  }

  /** The teacher, when given, and every dated group must belong to the course's organization and school (400). */
  async assertInputFits(
    course: CourseRef,
    input: { teacherId?: string | null; groupDates?: { classGroupId: string }[] },
  ): Promise<void> {
    if (input.teacherId) {
      const found = await this.prisma.teacher.count({
        where: { id: input.teacherId, organizationId: course.organizationId },
      });
      if (!found) throw new BadRequestException(apiError('work.assignmentTeacherMismatch'));
    }
    const groupIds = [...new Set((input.groupDates ?? []).map((d) => d.classGroupId))];
    if (groupIds.length) {
      const found = await this.prisma.classGroup.count({
        where: { id: { in: groupIds }, organizationId: course.organizationId, schoolId: course.schoolId },
      });
      if (found !== groupIds.length) throw new BadRequestException(apiError('work.assignmentGroupMismatch'));
    }
  }

  async course(courseId: string): Promise<CourseRef> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, organizationId: true, schoolId: true, teacherId: true },
    });
    if (!course) throw new NotFoundException(apiError('access.courseNotFound'));
    return course;
  }

  private async scope(
    user: AuthUserContext | undefined,
    organizationId: string,
    students: Prisma.StudentWhereInput,
  ): Promise<GroupScope> {
    if (!user?.userId) throw new ForbiddenException(apiError('access.notAuthenticated'));
    const role = user.role?.toUpperCase();
    const sameOrg = user.organizationId === organizationId;
    if (sameOrg && (isAdmin(user) || role === 'TEACHER')) return null;

    // Parents may span organizations (BR-HOM-001.9): the child's enrollment decides.
    let link: Prisma.StudentWhereInput | null = null;
    if (role === 'STUDENT' && sameOrg) link = { userId: user.userId };
    if (role === 'PARENT') link = { parents: { some: { userId: user.userId } } };
    if (!link) throw new ForbiddenException(apiError('work.assignmentsDenied'));

    const rows = await this.prisma.student.findMany({ where: { ...students, ...link }, select: { classGroupId: true } });
    if (!rows.length) throw new ForbiddenException(apiError('work.assignmentsDenied'));
    return [...new Set(rows.map((r) => r.classGroupId).filter((id): id is string => !!id))];
  }
}

function isAdmin(user: AuthUserContext): boolean {
  return ADMIN_ROLES.has(user.role?.toUpperCase() ?? '');
}

/**
 * The groups to filter dates by: the requested one, if the scope allows it (403 otherwise), else
 * the whole scope. `undefined` means no filter.
 */
export function groupFilter(scope: GroupScope, requested?: string): string[] | undefined {
  if (scope === null) return requested ? [requested] : undefined;
  if (requested) {
    if (!scope.includes(requested)) throw new ForbiddenException(apiError('work.assignmentsDenied'));
    return [requested];
  }
  return scope;
}
