import type { AuthUserContext } from '@/auth';
import { apiError, errorText } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Scope,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { enrolledIn } from '../courses/course-roster';
import { listOrderBy, ListSorts } from '../list-order';
import { PrismaService } from '../prisma.service';
import { StudentsService } from '../students/students.service';
import { notifyAttendance, notifyInBackground } from '../notifications/parent-notifications';
import { AttendanceFilterInput } from './dto/attendance-filter.input';
import { CreateAttendanceSessionInput } from './dto/create-attendance-session.input';
import { UpdateAttendanceRecordInput } from './dto/update-attendance-record.input';
import { fieldInvalid, requireText } from '@/auth/pick-fields';

export const ATTENDANCE_DENIED = errorText('work.courseAttendanceDenied');
export const STUDENT_ATTENDANCE_DENIED = errorText('work.studentAttendanceDenied');
export const RECORDS_NOT_ENROLLED = errorText('attendance.recordsNotEnrolled');

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/**
 * Who may see or change attendance:
 * - a course's sessions and its attendance form: an admin of the course's organization or the
 *   course's teacher (reads and writes alike: sessions hold every student's record);
 * - one student's records and stats: admins of the student's organization, the student, a linked parent,
 *   or a teacher of the student (a course teacher sees only the sessions of their own courses; PPL-002-S01).
 */
/** The columns the sessions list sorts by (the table's uiSortHeader keys). */
const ATTENDANCE_SORTS = {
  date: (d) => ({ date: d }),
  classGroup: (d) => [{ classGroup: { name: d } }, { date: 'desc' }],
} satisfies ListSorts<Prisma.AttendanceSessionOrderByWithRelationInput>;

/** The course is required; an empty class group means all of them. */
function requireFilterIds({ courseId, classGroupId }: AttendanceFilterInput): void {
  requireText(courseId, 'courseId');
  if (classGroupId) requireText(classGroupId, 'classGroupId');
}

@Injectable({ scope: Scope.REQUEST })
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
    private readonly students: StudentsService,
  ) {}

  private caller(): AuthUserContext {
    const user = (this.request as { user?: AuthUserContext }).user;
    if (!user?.userId) throw new ForbiddenException(apiError('work.courseAttendanceDenied'));
    return user;
  }

  /** Throws 403 unless the caller is an admin of the course's organization or its teacher. */
  private async assertCourseStaff(courseId: string | undefined): Promise<{ organizationId: string }> {
    const user = this.caller();
    if (!courseId) throw new BadRequestException(apiError('attendance.courseRequired'));
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { organizationId: true, teacher: { select: { userId: true } } },
    });
    if (!course || course.organizationId !== user.organizationId)
      throw new ForbiddenException(apiError('work.courseAttendanceDenied'));
    if (ADMIN_ROLES.has(user.role?.toUpperCase() ?? '')) return course;
    if (course.teacher?.userId === user.userId) return course;
    throw new ForbiddenException(apiError('work.courseAttendanceDenied'));
  }

  /**
   * Throws 403 unless the caller is admin staff of the student's organization, the student, a linked parent
   * or a teacher of the student (PPL-001). Returns the courses a course teacher may see (PPL-002-S01), or
   * `undefined` when every course is visible (admin, homeroom teacher, student, parent).
   */
  private async assertCanReadStudent(studentId: string): Promise<{ courseIds: string[] } | undefined> {
    const user = this.caller();
    const role = user.role?.toUpperCase() ?? '';
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { organizationId: true, userId: true, parents: { where: { userId: user.userId }, select: { id: true } } },
    });
    if (!student) throw new ForbiddenException(apiError('work.studentAttendanceDenied'));
    if (student.userId === user.userId || student.parents.length) return undefined;
    if (ADMIN_ROLES.has(role) && student.organizationId === user.organizationId) return undefined;
    if (role === 'TEACHER' && student.organizationId === user.organizationId) {
      let access;
      try {
        access = await this.students.resolveAccess(studentId);
      } catch {
        throw new ForbiddenException(apiError('work.studentAttendanceDenied'));
      }
      return access.homeroom ? undefined : { courseIds: access.courseIds };
    }
    throw new ForbiddenException(apiError('work.studentAttendanceDenied'));
  }

  async create(input: CreateAttendanceSessionInput) {
    const req = this.request;
    const { userId } = req.user as { userId: string };

    requireText(input.courseId, 'courseId');
    requireText(input.classGroupId, 'classGroupId');
    if (!Array.isArray(input.records)) throw new BadRequestException(fieldInvalid('records'));
    input.records.forEach((r) => requireText(r?.studentId, 'studentId'));
    const { organizationId } = await this.assertCourseStaff(input.courseId);
    const group = await this.prisma.classGroup.findFirst({
      where: { id: input.classGroupId, organizationId },
      select: { id: true },
    });
    if (!group) throw new ForbiddenException(apiError('work.courseAttendanceDenied'));
    const studentIds = [...new Set(input.records.map((r) => r.studentId))];
    const enrolled = await this.prisma.student.count({
      where: { id: { in: studentIds }, classGroupId: input.classGroupId, ...enrolledIn(input.courseId) },
    });
    if (enrolled !== studentIds.length) throw new BadRequestException(apiError('attendance.recordsNotEnrolled'));

    // Get teacher ID from user
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId },
    });

    if (!teacher) {
      throw new BadRequestException(apiError('attendance.noTeacherProfile'));
    }

    // Check if session already exists for this course, group, and date
    const existingSession = await this.prisma.attendanceSession.findUnique({
      where: {
        courseId_classGroupId_date: {
          courseId: input.courseId,
          classGroupId: input.classGroupId,
          date: input.date,
        },
      },
    });

    if (existingSession) {
      throw new BadRequestException(apiError('attendance.sessionExists'));
    }

    const session = await this.prisma.attendanceSession.create({
      data: {
        date: input.date,
        courseId: input.courseId,
        classGroupId: input.classGroupId,
        teacherId: teacher.id,
        organizationId,
        records: {
          create: input.records.map((record) => ({
            studentId: record.studentId,
            status: record.status,
            comment: record.comment,
          })),
        },
      },
      include: {
        course: true,
        classGroup: true,
        teacher: true,
        records: {
          include: { student: { include: { classGroup: true } } },
          orderBy: { student: { firstName: 'asc' } },
        },
      },
    });
    this.notifyGuardians(session.records.map((r) => r.id), userId);
    return session;
  }

  /** MOB-003-S05: guardians learn of an absence or a late arrival (fire and forget). */
  private notifyGuardians(recordIds: string[], actorUserId: string | undefined): void {
    notifyInBackground(`attendance ${recordIds.length} records`, () =>
      notifyAttendance(this.prisma, recordIds, actorUserId),
    );
  }

  private actorUserId(): string | undefined {
    return (this.request as { user?: AuthUserContext }).user?.userId;
  }

  async findAll(filter: AttendanceFilterInput) {
    requireFilterIds(filter);
    const { courseId, classGroupId, startDate, endDate, skip, take } = filter;
    await this.assertCourseStaff(courseId);

    const where: Prisma.AttendanceSessionWhereInput = {
      courseId,
      ...(classGroupId && { classGroupId }),
      ...(startDate &&
        endDate && {
          date: {
            gte: startDate,
            lte: endDate,
          },
        }),
    };

    return this.prisma.attendanceSession.findMany({
      where,
      skip,
      take,
      orderBy: listOrderBy<Prisma.AttendanceSessionOrderByWithRelationInput>(filter, ATTENDANCE_SORTS, {
        orderBy: 'date',
        orderDirection: 'desc',
      }),
      include: {
        course: true,
        classGroup: true,
        teacher: true,
        records: {
          include: { student: { include: { classGroup: true } } },
          orderBy: { student: { firstName: 'asc' } },
        },
      },
    });
  }

  async count(filter: AttendanceFilterInput) {
    requireFilterIds(filter);
    const { courseId, classGroupId, startDate, endDate } = filter;
    await this.assertCourseStaff(courseId);

    const where: Prisma.AttendanceSessionWhereInput = {
      courseId,
      ...(classGroupId && { classGroupId }),
      ...(startDate &&
        endDate && {
          date: {
            gte: startDate,
            lte: endDate,
          },
        }),
    };

    return this.prisma.attendanceSession.count({ where });
  }

  async findOne(id: string) {
    const session = await this.prisma.attendanceSession.findUnique({ where: { id }, select: { courseId: true } });
    if (!session) throw new NotFoundException(apiError('attendance.sessionNotFound'));
    await this.assertCourseStaff(session.courseId);
    return this.prisma.attendanceSession.findUnique({
      where: { id },
      include: {
        course: true,
        classGroup: true,
        teacher: true,
        records: {
          include: { student: { include: { classGroup: true } } },
          orderBy: { student: { firstName: 'asc' } },
        },
      },
    });
  }

  async updateRecord(input: UpdateAttendanceRecordInput) {
    // Get the session to validate teacher access
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: requireText(input.id, 'id') },
      include: { attendanceSession: true },
    });

    if (!record) {
      throw new NotFoundException(apiError('attendance.recordNotFound'));
    }

    await this.assertCourseStaff(record.attendanceSession.courseId);

    const updated = await this.prisma.attendanceRecord.update({
      where: { id: input.id },
      data: {
        status: input.status,
        comment: input.comment,
      },
      include: { student: { include: { classGroup: true } } },
    });
    this.notifyGuardians([updated.id], this.actorUserId());
    return updated;
  }

  async updateManyRecords(records: UpdateAttendanceRecordInput[]) {
    if (!Array.isArray(records)) throw new BadRequestException(fieldInvalid('inputs'));
    if (records.length === 0) return [];

    // Every record must exist, and the caller must manage the course of each record's session.
    const ids = [...new Set(records.map((r) => requireText(r?.id, 'id')))];
    const found = await this.prisma.attendanceRecord.findMany({
      where: { id: { in: ids } },
      select: { attendanceSession: { select: { courseId: true } } },
    });
    if (found.length !== ids.length) {
      throw new NotFoundException(apiError('attendance.recordNotFound'));
    }
    for (const courseId of new Set(found.map((r) => r.attendanceSession.courseId))) {
      await this.assertCourseStaff(courseId);
    }

    // Update all records in a transaction
    const updated = await this.prisma.$transaction(
      records.map((record) =>
        this.prisma.attendanceRecord.update({
          where: { id: record.id },
          data: {
            status: record.status,
            comment: record.comment,
          },
          include: { student: { include: { classGroup: true } } },
        }),
      ),
    );
    this.notifyGuardians(updated.map((r) => r.id), this.actorUserId());
    return updated;
  }

  async remove(id: string) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id },
    });

    if (!session) {
      throw new NotFoundException(apiError('attendance.sessionNotFound'));
    }

    await this.assertCourseStaff(session.courseId);

    return this.prisma.attendanceSession.delete({
      where: { id },
      include: {
        course: true,
        classGroup: true,
        teacher: true,
        records: { include: { student: { include: { classGroup: true } } } },
      },
    });
  }

  // Get attendance statistics for a course
  async getStatsByCourse(courseId: string, classGroupId?: string) {
    const where: Prisma.AttendanceRecordWhereInput = {
      attendanceSession: {
        courseId,
        ...(classGroupId && { classGroupId }),
      },
    };

    const [total, present, absent, late, sickLeave, excused] = await Promise.all([
      this.prisma.attendanceRecord.count({ where }),
      this.prisma.attendanceRecord.count({
        where: { ...where, status: 'PRESENT' },
      }),
      this.prisma.attendanceRecord.count({
        where: { ...where, status: 'ABSENT' },
      }),
      this.prisma.attendanceRecord.count({
        where: { ...where, status: 'LATE' },
      }),
      this.prisma.attendanceRecord.count({
        where: { ...where, status: 'SICK_LEAVE' },
      }),
      this.prisma.attendanceRecord.count({
        where: { ...where, status: 'EXCUSED' },
      }),
    ]);

    return {
      total,
      present,
      absent,
      late,
      sickLeave,
      excused,
      presentPercentage: total > 0 ? (present / total) * 100 : 0,
      absentPercentage: total > 0 ? (absent / total) * 100 : 0,
    };
  }

  // Get students for attendance form (by course and group)
  async getStudentsForAttendance(courseId: string, classGroupId: string) {
    requireText(courseId, 'courseId');
    requireText(classGroupId, 'classGroupId');
    await this.assertCourseStaff(courseId);
    return this.prisma.student.findMany({
      where: {
        ...enrolledIn(courseId),
        classGroupId,
      },
      orderBy: { firstName: 'asc' },
      include: { classGroup: true },
    });
  }

  // Get attendance records for a specific student
  async getAttendanceByStudentId(studentId: string, take?: number) {
    const scope = await this.assertCanReadStudent(studentId);
    return this.prisma.attendanceRecord.findMany({
      where: { studentId, ...(scope && { attendanceSession: { courseId: { in: scope.courseIds } } }) },
      take: take || 50,
      orderBy: { attendanceSession: { date: 'desc' } },
      include: {
        student: { include: { classGroup: true } },
        attendanceSession: {
          include: {
            course: { include: { subject: true } },
            classGroup: true,
          },
        },
      },
    });
  }

  // Get attendance statistics for a student
  async getStudentAttendanceStats(studentId: string) {
    const scope = await this.assertCanReadStudent(studentId);
    const base = { studentId, ...(scope && { attendanceSession: { courseId: { in: scope.courseIds } } }) };
    const [total, present, absent, late, sickLeave, excused] = await Promise.all([
      this.prisma.attendanceRecord.count({ where: base }),
      this.prisma.attendanceRecord.count({ where: { ...base, status: 'PRESENT' } }),
      this.prisma.attendanceRecord.count({ where: { ...base, status: 'ABSENT' } }),
      this.prisma.attendanceRecord.count({ where: { ...base, status: 'LATE' } }),
      this.prisma.attendanceRecord.count({ where: { ...base, status: 'SICK_LEAVE' } }),
      this.prisma.attendanceRecord.count({ where: { ...base, status: 'EXCUSED' } }),
    ]);

    return {
      total,
      present,
      absent,
      late,
      sickLeave,
      excused,
      presentPercentage: total > 0 ? Math.round((present / total) * 100) : 0,
      absentPercentage: total > 0 ? Math.round((absent / total) * 100) : 0,
    };
  }
}
