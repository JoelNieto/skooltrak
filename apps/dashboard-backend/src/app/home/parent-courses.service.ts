import { AuthUserContext, AvatarService } from '@/auth';
import { apiError, errorText } from '@/auth/errors';
import { CourseColorKey, DEFAULT_SUBJECT_ICON, resolveCourseColor } from '@/shared';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { enrolledCourses } from '../courses/course-roster';
import { EffectivePeriod, loadSchoolPeriods } from '../periods/school-periods';
import { PrismaService } from '../prisma.service';
import { effectiveGradeMetric, planMetricSelect } from '../study-plans/plan-settings';
import {
  ParentAssignmentDetail,
  ParentCourseDetail,
  ParentCoursePeriod,
  ParentCourseRow,
  ParentCourses,
  ParentCourseStudent,
  ParentSubmissionFile,
  ParentWeekWork,
  ParentWeekWorkItem,
} from './entities/parent-courses.entity';
import { StudentWorkItem } from './entities/student-home.entity';
import { addCount, attendanceRate, AttendanceStatusCounts } from './home-attendance';
import { averageKey, gradeBand, GradeThresholds, round1, toThresholds, weightedAverages } from './home-grades';
import { pickCurrentPeriod } from './home-period';
import { addDays, CLOCK, Clock, localMidnight, utcDate } from './home-time';
import { linkedChildOrThrow } from './parent-home.service';
import { StudentContext, StudentHomeService, workStatus } from './student-home.service';
import { SubmissionFileStorage } from './submission-file-storage';

export const COURSE_NOT_FOUND = errorText('access.courseNotFound');
export const PERIOD_NOT_FOUND = errorText('family.periodNotFound');
export const ASSIGNMENT_NOT_FOUND = errorText('family.assignmentNotFound');
export const SUBMISSION_NOT_FOUND = errorText('family.submissionNotFound');
export const WEEK_OUT_OF_YEAR = errorText('family.weekOutOfYear');
export const WEEK_INVALID = errorText('family.weekInvalid');

/** Statuses that count as handed in for the course's *entregas* figure (FR-MOB-003.13). */
const HANDED_IN = new Set(['ENTREGADO', 'CALIFICADA', 'EXENTA']);

const COURSE_SELECT = {
  id: true,
  name: true,
  shortName: true,
  color: true,
  icon: true,
  subject: { select: { code: true, name: true, icon: true } },
  teacher: {
    select: { firstName: true, fatherName: true, userId: true, acceptsParentMessages: true, user: { select: { image: true } } },
  },
} as const;

type CourseRow = {
  id: string;
  name: string;
  shortName: string;
  color: string | null;
  icon: string | null;
  subject: { code: string; name: string; icon: string | null };
  teacher: {
    firstName: string;
    fatherName: string;
    userId: string | null;
    acceptsParentMessages: boolean;
    user?: { image: string | null } | null;
  } | null;
};

/** Where one request reads from: the linked child, their school year and the selected period. */
interface Scope {
  ctx: StudentContext;
  student: ParentCourseStudent;
  periods: EffectivePeriod[];
  period: EffectivePeriod | null;
  scale: GradeThresholds | null;
}

/**
 * A guardian's Cursos (MOB-003-S04): one linked child's courses for a period (FR-MOB-003.9) and one
 * course's detail (FR-MOB-003.13). Scope: the caller's linked children (BR-HOM-001.9), their active
 * enrollments and published grades only (BR-MOB-003.7), within the child's organization.
 */
@Injectable()
export class ParentCoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly studentHome: StudentHomeService,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly files: SubmissionFileStorage,
    private readonly avatars: AvatarService,
  ) {}

  /** FR-MOB-003.9 */
  async courses(user: AuthUserContext | undefined, studentId: string, periodId?: string): Promise<ParentCourses> {
    const scope = await this.scope(user, studentId, periodId);
    const { ctx, period, scale } = scope;
    const courses: CourseRow[] = await this.prisma.course.findMany({
      where: { organizationId: ctx.organizationId, ...enrolledCourses({ id: ctx.student.id }) },
      select: COURSE_SELECT,
      orderBy: { name: 'asc' },
    });
    const courseIds = courses.map((c) => c.id);

    const [averages, work] = await Promise.all([
      this.averages(ctx, period, courseIds),
      this.work(ctx, period, courseIds),
    ]);

    const rows: ParentCourseRow[] = courses.map((course) => {
      const average = averages.get(course.id);
      const items = work.filter((w) => w.course.id === course.id);
      return {
        ...courseHeader(course),
        average: average === undefined ? null : round1(average),
        band: gradeBand(average, scale),
        overdue: items.filter((w) => w.status === 'VENCIDA').length,
        pending: items.filter((w) => w.status === 'PENDIENTE').length,
      };
    });
    const values = [...averages.values()];

    return {
      student: scope.student,
      periods: scope.periods.map(toPeriod),
      period: period ? toPeriod(period) : null,
      scale,
      average: values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null,
      courses: rows,
    };
  }

  /** FR-MOB-003.16, BR-MOB-003.12: one week (Monday to Sunday) of the child's assignments across their courses. */
  async week(user: AuthUserContext | undefined, studentId: string, week?: string): Promise<ParentWeekWork> {
    const scope = await this.scope(user, studentId);
    const { ctx } = scope;
    const today = ctx.local.date;
    const current = mondayOf(today);
    let monday = current;
    if (week) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || Number.isNaN(utcDate(week).getTime()) || isoDay(utcDate(week)) !== week) {
        throw new BadRequestException(apiError('family.weekInvalid'));
      }
      monday = mondayOf(week);
    }
    const bounds = yearWeeks(scope.periods);
    // The current week always answers (a school between years still shows it); any other must be in the year.
    if (monday !== current && bounds && (monday < bounds.first || monday > bounds.last)) {
      throw new NotFoundException(apiError('family.weekOutOfYear'));
    }

    const courses: CourseRow[] = await this.prisma.course.findMany({
      where: { organizationId: ctx.organizationId, ...enrolledCourses({ id: ctx.student.id }) },
      select: COURSE_SELECT,
    });
    const headers = new Map(courses.map((c) => [c.id, courseHeader(c)]));
    const isCurrent = monday === current;
    // On the current week, the last 7 days' overdue work before it comes first (FR-MOB-003.16).
    const from = isCurrent ? minDay(addDays(today, -7), monday) : monday;
    const all = await this.workBetween(ctx, from, addDays(monday, 7), [...headers.keys()]);
    // Every item belongs to one of `headers` (the query is limited to them).
    const withCourse = (w: StudentWorkItem): ParentWeekWorkItem => ({ ...w, course: headers.get(w.course.id) ?? courseHeaderOf(w.course) });
    const inWeek = (w: StudentWorkItem) => w.dueAt >= localMidnight(monday, ctx.local.timezone).toISOString();

    return {
      student: scope.student,
      today,
      week: monday,
      firstWeek: bounds?.first ?? null,
      lastWeek: bounds?.last ?? null,
      items: all.filter(inWeek).map(withCourse),
      overdue: isCurrent ? all.filter((w) => !inWeek(w) && w.status === 'VENCIDA').map(withCourse) : [],
    };
  }

  /** The teacher's photo as the other profile photos resolve: a stored key is signed, an external URL passes through. */
  private async teacherImage(image: string | null | undefined): Promise<string | null> {
    if (!image) return null;
    if (image.startsWith('http')) return image;
    return this.avatars.getAvatarUrl(image);
  }

  /** FR-MOB-003.13 */
  async course(
    user: AuthUserContext | undefined,
    studentId: string,
    courseId: string,
    periodId?: string,
  ): Promise<ParentCourseDetail> {
    const scope = await this.scope(user, studentId, periodId);
    const { ctx, period, scale } = scope;
    // BR-MOB-003.7: only a course the child is actively enrolled in, in the child's organization.
    const course: CourseRow | null = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId: ctx.organizationId, ...enrolledCourses({ id: ctx.student.id }) },
      select: COURSE_SELECT,
    });
    if (!course) throw new NotFoundException(apiError('access.courseNotFound'));

    const group = ctx.student.classGroup;
    const teacherUserId = course.teacher?.userId ?? null;
    const [averages, work, schedule, grades, attendanceRows, canWrite, teacherImageUrl] = await Promise.all([
      this.averages(ctx, period, [course.id]),
      this.work(ctx, period, [course.id]),
      group
        ? this.prisma.classGroupWeeklySchedule.findMany({
            where: { classGroupId: group.id, courseId: course.id, recess: false },
            select: { weekday: true, startTime: true, endTime: true, location: true },
          })
        : Promise.resolve([]),
      period
        ? this.prisma.grade.findMany({
            where: { courseId: course.id, periodId: period.id, published: true },
            select: {
              id: true,
              title: true,
              date: true,
              bucket: { select: { name: true } },
              studentGrades: { where: { studentId: ctx.student.id }, select: { score: true, excused: true } },
            },
            orderBy: [{ date: 'desc' }, { id: 'asc' }],
          })
        : Promise.resolve([]),
      period
        ? this.prisma.attendanceRecord.groupBy({
            by: ['status'],
            where: {
              studentId: ctx.student.id,
              attendanceSession: {
                organizationId: ctx.organizationId,
                courseId: course.id,
                date: { gte: utcDate(isoDay(period.startDate)), lte: utcDate(minDay(isoDay(period.endDate), ctx.local.date)) },
              },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      this.canWriteTeacher(user?.userId, ctx.student.id, ctx.organizationId, course.teacher),
      this.teacherImage(course.teacher?.user?.image),
    ]);

    const counts: AttendanceStatusCounts = {};
    for (const row of attendanceRows) addCount(counts, row.status, row._count._all);
    const required = work.filter((w) => w.requireSubmission);
    const average = averages.get(course.id);

    return {
      student: scope.student,
      course: courseHeader(course),
      teacherUserId,
      teacherImageUrl,
      canWrite,
      schedule: schedule.sort((a, b) => WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday) || a.startTime.localeCompare(b.startTime)),
      periods: scope.periods.map(toPeriod),
      period: period ? toPeriod(period) : null,
      scale,
      average: average === undefined ? null : round1(average),
      band: gradeBand(average, scale),
      attendance: { rate: attendanceRate(counts), counts },
      submissions: { handedIn: required.filter((w) => HANDED_IN.has(w.status)).length, total: required.length },
      work,
      grades: grades.map((g) => {
        const cell = g.studentGrades[0];
        const score = cell?.score == null ? null : cell.score.toNumber();
        return {
          id: g.id,
          title: g.title,
          date: g.date.toISOString(),
          bucket: g.bucket?.name ?? null,
          score: cell?.excused ? null : score,
          excused: !!cell?.excused,
          band: cell?.excused ? null : gradeBand(score, scale),
        };
      }),
    };
  }

  /**
   * FR-MOB-003.15: one assignment for a linked child (403 otherwise). BR-MOB-003.11: only one of a
   * course the child is actively enrolled in, due for the child's group, in the child's organization;
   * anything else is 404 "Tarea no encontrada", so its existence isn't revealed.
   */
  async assignment(user: AuthUserContext | undefined, studentId: string, assignmentId: string): Promise<ParentAssignmentDetail> {
    const { ctx, student } = await this.child(user, studentId);
    const due = await this.childAssignment(ctx, assignmentId);
    const { assignment } = due;
    const submission = assignment.submissions[0];
    const cell = assignment.grade?.published ? assignment.grade.studentGrades[0] : undefined;
    const graded = cell ? { score: cell.score === null ? null : cell.score.toNumber(), excused: cell.excused } : null;
    const status = workStatus(
      { dueAt: due.date, requireSubmission: assignment.requireSubmission, submitted: !!submission, graded },
      this.clock.now(),
    );
    return {
      student,
      course: courseHeader(assignment.course),
      teacherUserId: assignment.course.teacher?.userId ?? null,
      id: assignment.id,
      key: assignment.key,
      title: assignment.title,
      type: assignment.type,
      details: assignment.details,
      requireSubmission: assignment.requireSubmission,
      dueAt: due.date.toISOString(),
      status,
      score: status === 'CALIFICADA' ? (graded?.score ?? null) : null,
      submission: submission
        ? {
            fileName: submission.file.name,
            submittedAt: submission.submittedAt.toISOString(),
            reviewedAt: submission.reviewedAt ? submission.reviewedAt.toISOString() : null,
          }
        : null,
    };
  }

  /** BR-MOB-003.11: a short-lived link to the child's own submitted file, through the same checks. */
  async submissionFile(user: AuthUserContext | undefined, studentId: string, assignmentId: string): Promise<ParentSubmissionFile> {
    const { ctx } = await this.child(user, studentId);
    const { assignment } = await this.childAssignment(ctx, assignmentId);
    const file = assignment.submissions[0]?.file;
    if (!file) throw new NotFoundException(apiError('family.submissionNotFound'));
    return { fileName: file.name, downloadUrl: await this.files.downloadUrl(file.storageKey, file.name) };
  }

  /** The linked child (403 otherwise) and how the page names them. */
  private async child(user: AuthUserContext | undefined, studentId: string): Promise<{ ctx: StudentContext; student: ParentCourseStudent }> {
    if (!user?.userId) throw new ForbiddenException(apiError('access.notAuthenticated'));
    const linked = await linkedChildOrThrow(this.prisma, user.userId, studentId);
    const ctx = await this.studentHome.contextForStudent(linked.id);
    return {
      ctx,
      student: { id: linked.id, name: `${linked.firstName} ${linked.fatherName}`.trim(), classGroup: linked.classGroup, school: linked.school },
    };
  }

  /** BR-MOB-003.11: the assignment's date for the child's group, with only the child's own submission. */
  private async childAssignment(ctx: StudentContext, assignmentId: string) {
    const group = ctx.student.classGroup;
    if (!group) throw new NotFoundException(apiError('family.assignmentNotFound'));
    const due = await this.prisma.assignmentDate.findFirst({
      where: {
        assignmentId,
        classGroupId: group.id,
        assignment: { course: { organizationId: ctx.organizationId, ...enrolledCourses({ id: ctx.student.id }) } },
      },
      select: {
        date: true,
        assignment: {
          select: {
            id: true,
            key: true,
            title: true,
            type: true,
            details: true,
            requireSubmission: true,
            course: { select: COURSE_SELECT },
            submissions: {
              where: { studentId: ctx.student.id },
              select: {
                submittedAt: true,
                reviewedAt: true,
                file: { select: { name: true, storageKey: true } },
              },
            },
            grade: {
              select: {
                published: true,
                studentGrades: { where: { studentId: ctx.student.id }, select: { score: true, excused: true } },
              },
            },
          },
        },
      },
    });
    if (!due) throw new NotFoundException(apiError('family.assignmentNotFound'));
    return due;
  }

  /** The linked child (403 otherwise), their school year's periods, the selected one (BR-MOB-003.8) and the scale. */
  /**
   * FR-MOB-003.18: whether the course card offers *Escribir*. The teacher must have an account and
   * accept guardians' messages (COM-004 BR .12); a conversation that already has messages about this
   * child can always go on, as `DirectService.start` allows.
   */
  private async canWriteTeacher(
    parentUserId: string | undefined,
    studentId: string,
    organizationId: string,
    teacher: CourseRow['teacher'],
  ): Promise<boolean> {
    if (!parentUserId || !teacher?.userId) return false;
    if (teacher.acceptsParentMessages) return true;
    const existing = await this.prisma.directConversation.count({
      where: { organizationId, staffUserId: teacher.userId, parentUserId, studentId, messages: { some: {} } },
    });
    return existing > 0;
  }

  private async scope(user: AuthUserContext | undefined, studentId: string, periodId?: string): Promise<Scope> {
    if (!user?.userId) throw new ForbiddenException(apiError('access.notAuthenticated'));
    const linked = await linkedChildOrThrow(this.prisma, user.userId, studentId);
    const ctx = await this.studentHome.contextForStudent(linked.id);
    const group = ctx.student.classGroup;

    const [periods, planRow] = await Promise.all([
      loadSchoolPeriods(this.prisma, ctx.student.school.id, ctx.student.school.currentYear),
      group
        ? this.prisma.classGroup.findUnique({
            where: { id: group.id },
            select: { studyPlan: { select: planMetricSelect({ maximum: true, minimumApproval: true, minimumExcellence: true }) } },
          })
        : Promise.resolve(null),
    ]);

    let period: EffectivePeriod | null;
    if (periodId) {
      period = periods.find((p) => p.id === periodId) ?? null;
      if (!period) throw new NotFoundException(apiError('family.periodNotFound'));
    } else {
      // BR-HOM-001.3: the period containing today, else the most recently ended one.
      const current = pickCurrentPeriod(periods, ctx.local.date);
      period = current ? (periods.find((p) => p.id === current.id) ?? null) : null;
    }

    return {
      ctx,
      student: {
        id: linked.id,
        name: `${linked.firstName} ${linked.fatherName}`.trim(),
        classGroup: linked.classGroup,
        school: linked.school,
      },
      periods,
      period,
      scale: toThresholds(effectiveGradeMetric(planRow?.studyPlan)),
    };
  }

  /** Average of the period's published scores per course (ASM-001 BR .4), keyed by course id. */
  private async averages(ctx: StudentContext, period: EffectivePeriod | null, courseIds: string[]) {
    const byCourse = new Map<string, number>();
    if (!period || !courseIds.length) return byCourse;
    const scores = await this.prisma.studentGrade.findMany({
      where: {
        studentId: ctx.student.id,
        score: { not: null },
        grade: { published: true, periodId: period.id, courseId: { in: courseIds }, course: { organizationId: ctx.organizationId } },
      },
      select: {
        studentId: true,
        score: true,
        grade: { select: { courseId: true, periodId: true, bucketId: true, bucket: { select: { weight: true } } } },
      },
    });
    const averages = weightedAverages(scores);
    for (const courseId of courseIds) {
      const average = averages.get(averageKey(ctx.student.id, courseId, period.id));
      if (average !== undefined) byCourse.set(courseId, average);
    }
    return byCourse;
  }

  /** The courses' assignments due for the child's group in the period, with their status (BR-HOM-001.12). */
  private async work(ctx: StudentContext, period: EffectivePeriod | null, courseIds: string[]): Promise<StudentWorkItem[]> {
    if (!period) return [];
    return this.workBetween(ctx, isoDay(period.startDate), addDays(isoDay(period.endDate), 1), courseIds);
  }

  /** The courses' assignments due for the child's group from `from` (inclusive) to `to` (exclusive), school days. */
  private async workBetween(ctx: StudentContext, from: string, to: string, courseIds: string[]): Promise<StudentWorkItem[]> {
    const group = ctx.student.classGroup;
    if (!group || !courseIds.length) return [];
    const tz = ctx.local.timezone;
    const now = this.clock.now();
    const dates = await this.prisma.assignmentDate.findMany({
      where: {
        classGroupId: group.id,
        date: { gte: localMidnight(from, tz), lt: localMidnight(to, tz) },
        assignment: { courseId: { in: courseIds }, course: { organizationId: ctx.organizationId } },
      },
      select: {
        date: true,
        assignment: {
          select: {
            id: true,
            title: true,
            type: true,
            requireSubmission: true,
            course: { select: { id: true, name: true, subject: { select: { name: true } } } },
            submissions: { where: { studentId: ctx.student.id }, select: { submittedAt: true } },
            grade: {
              select: {
                published: true,
                studentGrades: { where: { studentId: ctx.student.id }, select: { score: true, excused: true } },
              },
            },
          },
        },
      },
      orderBy: [{ date: 'asc' }, { assignmentId: 'asc' }],
    });

    return dates.map(({ date, assignment }) => {
      const submission = assignment.submissions[0];
      const cell = assignment.grade?.published ? assignment.grade.studentGrades[0] : undefined;
      const graded = cell ? { score: cell.score === null ? null : cell.score.toNumber(), excused: cell.excused } : null;
      const status = workStatus(
        { dueAt: date, requireSubmission: assignment.requireSubmission, submitted: !!submission, graded },
        now,
      );
      return {
        assignmentId: assignment.id,
        title: assignment.title,
        type: assignment.type,
        requireSubmission: assignment.requireSubmission,
        course: { id: assignment.course.id, name: assignment.course.name, subjectName: assignment.course.subject.name },
        dueAt: date.toISOString(),
        status,
        score: status === 'CALIFICADA' ? (graded?.score ?? null) : null,
        submittedAt: submission ? submission.submittedAt.toISOString() : null,
      };
    });
  }
}

const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

function courseHeader(course: CourseRow) {
  const color: CourseColorKey = resolveCourseColor(course.id, course.color);
  return {
    id: course.id,
    name: course.name,
    subjectName: course.subject.name,
    code: course.shortName || course.subject.code,
    color,
    // FR-ACA-001.3: the teacher's icon for the course, else the subject's.
    icon: course.icon ?? course.subject.icon ?? DEFAULT_SUBJECT_ICON,
    teacherName: course.teacher ? `${course.teacher.firstName} ${course.teacher.fatherName}`.trim() : null,
  };
}

function courseHeaderOf(course: { id: string; name: string; subjectName: string }) {
  return { ...course, code: '', color: resolveCourseColor(course.id, null), icon: DEFAULT_SUBJECT_ICON, teacherName: null };
}

function toPeriod(p: EffectivePeriod): ParentCoursePeriod {
  return { id: p.id, name: p.name, startDate: isoDay(p.startDate), endDate: isoDay(p.endDate) };
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const minDay = (a: string, b: string) => (a < b ? a : b);

/** The Monday of a `YYYY-MM-DD` day's week. */
export function mondayOf(day: string): string {
  const weekday = utcDate(day).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** The Mondays of the school year's first and last weeks (BR-MOB-003.12); null without periods. */
function yearWeeks(periods: EffectivePeriod[]): { first: string; last: string } | null {
  if (!periods.length) return null;
  const starts = periods.map((p) => isoDay(p.startDate)).sort();
  const ends = periods.map((p) => isoDay(p.endDate)).sort();
  const [start, end] = [starts[0], ends[ends.length - 1]];
  return { first: mondayOf(start), last: mondayOf(end) };
}
