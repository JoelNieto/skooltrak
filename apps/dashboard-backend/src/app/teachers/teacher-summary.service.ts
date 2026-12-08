import { EnrollmentStatus, Prisma } from '@generated/prisma';
import { Injectable } from '@nestjs/common';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { toMinutes } from '../groups-schedules/schedule-conflicts';
import { PrismaService } from '../prisma.service';
import { TeacherSummary } from './entities/teacher-summary.entity';

/** Class hours of timetable blocks given as `(start, end, count)` rows, one decimal; null without blocks. */
export function weeklyHours(rows: { startTime: string; endTime: string; count: number }[]): number | null {
  const blocks = rows.reduce((n, r) => n + r.count, 0);
  if (!blocks) return null;
  const minutes = rows.reduce((sum, r) => sum + (toMinutes(r.endTime) - toMinutes(r.startTime)) * r.count, 0);
  return Math.round((minutes / 60) * 10) / 10;
}

/**
 * The four stats of the teacher profile (PPL-003 FR .3), by count and aggregate queries. The caller has
 * already passed `TeachersService.summaryTarget`.
 *
 * Schedules are not per period (`ClassGroupWeeklySchedule` has no period), so the hours come from the
 * active schedule: the blocks of the teacher's courses in active class groups.
 */
@Injectable()
export class TeacherSummaryService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(teacherId: string, organizationId: string): Promise<TeacherSummary> {
    // Courses have no active flag: a course is active while a class group of its study plan is.
    const active: Prisma.CourseWhereInput = { organizationId, teacherId, studyPlan: { classGroups: { some: { active: true } } } };
    const [blocks, courses, homeroom, students, assignments, toGrade] = await Promise.all([
      this.prisma.classGroupWeeklySchedule.groupBy({
        by: ['startTime', 'endTime'],
        where: { recess: false, course: { organizationId, teacherId }, classGroup: { organizationId, active: true } },
        _count: { _all: true },
      }),
      this.prisma.course.count({ where: active }),
      this.prisma.classGroup.count({ where: { organizationId, teacherId, active: true } }),
      this.prisma.student.count({
        where: {
          organizationId,
          enrollmentStatus: EnrollmentStatus.ACTIVE,
          courseEnrollments: { some: { ...ACTIVE_ENROLLMENT, course: active } },
        },
      }),
      this.prisma.assignment.count({ where: { course: { organizationId, teacherId } } }),
      this.prisma.assignmentSubmission.count({
        where: { reviewedAt: null, assignment: { course: { organizationId, teacherId } } },
      }),
    ]);
    return {
      weeklyHours: weeklyHours(blocks.map((b) => ({ startTime: b.startTime, endTime: b.endTime, count: b._count._all }))),
      courses,
      homeroom: homeroom > 0,
      students: courses ? students : null,
      toGrade: assignments ? toGrade : null,
    };
  }
}
