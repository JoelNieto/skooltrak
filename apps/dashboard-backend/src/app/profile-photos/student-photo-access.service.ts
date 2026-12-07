import type { AuthUserContext, StudentPhotoAccess } from '@/auth';
import { Injectable } from '@nestjs/common';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { PrismaService } from '../prisma.service';
import { matchRow } from '../students/student-profile';

/**
 * Which students' official photos a caller may see: the ones the caller holds a student-profile row
 * for (PPL-001 BR .7), decided for many students with two queries so lists never check per row.
 * Same rules as `StudentsService.resolveAccess`: admin, linked guardian, the student, staff with
 * `MANAGE_STUDENTS`, and a teacher of the student (homeroom or an active course). Not request-scoped,
 * so the avatar service can use it.
 */
@Injectable()
export class StudentPhotoAccessService implements StudentPhotoAccess {
  constructor(private readonly prisma: PrismaService) {}

  async visibleStudentIds(caller: AuthUserContext, studentIds: string[]): Promise<Set<string>> {
    const ids = [...new Set(studentIds.filter(Boolean))];
    if (!caller?.userId || !ids.length) return new Set();
    const students = await this.prisma.student.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        organizationId: true,
        userId: true,
        parents: { where: { userId: caller.userId }, select: { id: true } },
        classGroup: { select: { teacher: { select: { userId: true } } } },
      },
    });
    const visible = new Set<string>();
    const candidates: { id: string; organizationId: string }[] = [];
    for (const student of students) {
      const row = matchRow(caller, student);
      if (!row) continue;
      if (row !== 'teacher') visible.add(student.id);
      else if (student.classGroup?.teacher?.userId === caller.userId) visible.add(student.id);
      else candidates.push(student);
    }
    if (candidates.length) {
      const enrollments = await this.prisma.courseEnrollment.findMany({
        where: {
          studentId: { in: candidates.map((c) => c.id) },
          ...ACTIVE_ENROLLMENT,
          course: { teacher: { userId: caller.userId } },
        },
        select: { studentId: true, course: { select: { organizationId: true } } },
      });
      const orgOf = new Map(candidates.map((c) => [c.id, c.organizationId]));
      for (const e of enrollments) {
        if (e.course.organizationId === orgOf.get(e.studentId)) visible.add(e.studentId);
      }
    }
    return visible;
  }
}
