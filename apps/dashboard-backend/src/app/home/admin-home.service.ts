import type { AuthUserContext } from '@/auth';
import { EnrollmentStatus, ImportJobStatus, Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { PrismaService } from '../prisma.service';
import { cents, fromCents, outstandingCents } from '../finance/charge-status';
import { AdminAttention, AdminDay, AdminDayBlock, AdminKpis, AdminSetup, SETUP_STEPS } from './entities/admin-home.entity';
import { inboxAttention } from '../communication/inbox-attention';
import { addCount, attendanceRate, AttendanceStatusCounts } from './home-attendance';
import { toThresholds } from './home-grades';
import { PeriodRef, resolvePeriodPair } from './home-period';
import { addDays, CLOCK, Clock, SchoolLocalTime, schoolLocalTime, utcDate } from './home-time';
import { periodClose } from './teacher-home.service';
import { effectiveGradeMetric, PLAN_WITHOUT_METRIC, planMetricSelect } from '../study-plans/plan-settings';

/** `Perm.VIEW_FINANCIALS`, as a string to keep the auth guard stack out of unit tests. */
const VIEW_FINANCIALS = 'VIEW_FINANCIALS';
const ADMIN_ROLES = ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'];
/** FR-HOM-001.24: import jobs looked at. */
export const FAILED_IMPORTS_DAYS = 30;

/** A schedule row as the day track reads it. */
interface DaySlot {
  courseId: string;
  classGroupId: string;
  startTime: string;
  endTime: string;
  recess: boolean;
}

const slotKey = (s: { courseId: string; classGroupId: string }) => `${s.courseId}|${s.classGroupId}`;

/** BR-HOM-001.15: a non-recess slot whose start has passed and that has no session today. */
const isMissedSlot = (s: Omit<DaySlot, 'endTime'>, time: string, taken: Set<string>) =>
  !s.recess && s.startTime <= time && !taken.has(slotKey(s));

const toIsoDate = (date: Date) => date.toISOString().slice(0, 10);

interface AdminContext {
  organizationId: string;
  userId: string;
  school: { id: string; name: string; currentYear: number; timezone: string; currencyCode: string };
  local: SchoolLocalTime;
  finance: boolean;
}

/** Weighted published average per student and course (one grouped query, BR-HOM-001.2). */
interface StudentCourseAverage {
  studentId: string;
  courseId: string;
  average: number;
}

/** School admin home read models (HOM-001). Scope: the caller's organization → one of its schools (BR-HOM-001.10). */
@Injectable()
export class AdminHomeService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** FR-HOM-001.24 attention tiles and FR-HOM-001.5 period-close banner. */
  async attention(user: AuthUserContext | undefined, schoolId: string | undefined): Promise<AdminAttention> {
    const ctx = await this.context(user, schoolId);
    const { organizationId, school, local } = ctx;
    const today = utcDate(local.date);

    const [me, { current }, joinRows, missed, overdueCharges, failedImports, plansWithoutScale, inbox, setup] =
      await Promise.all([
        this.prisma.user.findUnique({ where: { id: ctx.userId }, select: { firstName: true, name: true } }),
        resolvePeriodPair(this.prisma, school, local.date),
        this.prisma.joinRequest.findMany({
          where: { schoolId: school.id, status: 'PENDING', school: { organizationId } },
          select: { requestedRole: true, createdAt: true },
        }),
        this.missedAttendance(ctx),
        ctx.finance ? this.overdueCharges(ctx, today) : Promise.resolve(null),
        this.prisma.importJob.count({
          where: {
            organizationId,
            schoolId: school.id,
            createdAt: { gte: new Date(this.clock.now().getTime() - FAILED_IMPORTS_DAYS * 86_400_000) },
            OR: [{ status: ImportJobStatus.FAILED }, { errorCount: { gt: 0 } }],
          },
        }),
        this.prisma.studyPlan.count({ where: { schoolId: school.id, ...PLAN_WITHOUT_METRIC } }),
        // COM-004 FR .13
        inboxAttention(this.prisma, organizationId, school.id),
        this.setupProgress(ctx),
      ]);

    const close = periodClose(current, local.date);
    const role = (r: string) => joinRows.filter((j) => j.requestedRole.toUpperCase() === r).length;
    const oldest = joinRows.map((j) => j.createdAt).sort((a, b) => a.getTime() - b.getTime())[0];

    return {
      firstName: me?.firstName?.trim() || me?.name?.split(' ')[0] || '',
      school: { id: school.id, name: school.name },
      timezone: local.timezone,
      date: local.date,
      time: local.time,
      period: current ? { id: current.id, name: current.name } : null,
      periodClose: close && current ? { ...close, ...(await this.gradeCompleteness(ctx, current)) } : null,
      nextPeriodClose: current && current.endDate >= today ? { name: current.name, endDate: toIsoDate(current.endDate) } : null,
      setup,
      currencyCode: school.currencyCode,
      tiles: {
        joinRequests: {
          total: joinRows.length,
          teachers: role('TEACHER'),
          parents: role('PARENT'),
          others: joinRows.length - role('TEACHER') - role('PARENT'),
          oldestAt: oldest ? oldest.toISOString() : null,
        },
        missedAttendance: missed.count,
        missedAttendanceSince: missed.since,
        overdueCharges,
        failedImports,
        plansWithoutScale,
        inbox,
      },
    };
  }

  /** FR-HOM-001.25 KPI row. */
  async kpis(user: AuthUserContext | undefined, schoolId: string | undefined): Promise<AdminKpis> {
    const ctx = await this.context(user, schoolId);
    const { organizationId, school, local } = ctx;
    const lastWeekStart = addDays(local.weekStart, -7);

    const [statusRows, todayRows, lastWeekRows, collection, { current }] = await Promise.all([
      this.prisma.student.groupBy({
        by: ['enrollmentStatus'],
        where: { organizationId, schoolId: school.id },
        _count: { _all: true },
      }),
      this.attendanceCounts(ctx, local.date, local.date),
      this.attendanceCounts(ctx, lastWeekStart, addDays(lastWeekStart, 6)),
      ctx.finance ? this.monthCollection(ctx) : Promise.resolve(null),
      resolvePeriodPair(this.prisma, school, local.date),
    ]);
    const count = (s: EnrollmentStatus) => statusRows.find((r) => r.enrollmentStatus === s)?._count._all ?? 0;

    return {
      students: { active: count(EnrollmentStatus.ACTIVE), candidates: count(EnrollmentStatus.CANDIDATE) },
      attendanceToday: {
        rate: attendanceRate(todayRows),
        absent: todayRows.ABSENT ?? 0,
        late: todayRows.LATE ?? 0,
        lastWeekRate: attendanceRate(lastWeekRows),
      },
      collection,
      passing: current ? await this.passing(ctx, current.id) : null,
      currencyCode: school.currencyCode,
    };
  }

  /**
   * BR-HOM-001.15 for the whole school: started, non-recess slots of today without a session, and
   * the earliest start (`HH:mm`, school timezone) among them (BR-HOM-001.19).
   */
  private async missedAttendance(ctx: AdminContext): Promise<{ count: number; since: string | null }> {
    const { organizationId, school, local } = ctx;
    const slots = await this.prisma.classGroupWeeklySchedule.findMany({
      where: {
        weekday: local.weekday,
        recess: false,
        startTime: { lte: local.time },
        classGroup: { organizationId, schoolId: school.id, active: true },
      },
      select: { courseId: true, classGroupId: true, startTime: true, recess: true },
    });
    if (!slots.length) return { count: 0, since: null };
    const taken = await this.takenToday(ctx);
    const missed = slots.filter((s) => isMissedSlot(s, local.time, taken));
    const since = missed.map((s) => s.startTime).sort()[0] ?? null;
    return { count: new Set(missed.map(slotKey)).size, since };
  }

  /** Classes (`courseId|classGroupId`) of the school with an attendance session today. */
  private async takenToday({ organizationId, school, local }: AdminContext): Promise<Set<string>> {
    const sessions = await this.prisma.attendanceSession.findMany({
      where: { organizationId, date: utcDate(local.date), classGroup: { schoolId: school.id } },
      select: { courseId: true, classGroupId: true },
    });
    return new Set(sessions.map(slotKey));
  }

  /** FR-HOM-001.35 / BR-HOM-001.21: today's timetable as blocks, with how attendance is going. */
  async today(user: AuthUserContext | undefined, schoolId: string | undefined): Promise<AdminDay> {
    const ctx = await this.context(user, schoolId);
    const { organizationId, school, local } = ctx;

    const [rows, taken, counts] = await Promise.all([
      this.prisma.classGroupWeeklySchedule.findMany({
        where: { weekday: local.weekday, classGroup: { organizationId, schoolId: school.id, active: true } },
        select: { courseId: true, classGroupId: true, startTime: true, endTime: true, recess: true },
      }),
      this.takenToday(ctx),
      this.attendanceCounts(ctx, local.date, local.date),
    ]);

    // Same start time and same kind form one block; it spans the earliest start to the latest end.
    const groups = new Map<string, DaySlot[]>();
    for (const row of rows) {
      const key = `${row.recess ? 'break' : 'class'}|${row.startTime}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    let number = 0;
    const blocks: AdminDayBlock[] = [...groups.values()]
      .sort((a, b) => a[0].startTime.localeCompare(b[0].startTime) || Number(a[0].recess) - Number(b[0].recess))
      .map((group) => {
        const recess = group[0].recess;
        const start = group[0].startTime;
        const end = group.map((s) => s.endTime).sort()[group.length - 1];
        const classes = recess ? [] : [...new Set(group.map(slotKey))];
        const started = start <= local.time;
        return {
          start,
          end,
          kind: recess ? ('break' as const) : ('class' as const),
          label: recess ? 'Recreo' : `Bloque ${++number}`,
          slots: classes.length,
          started,
          inProgress: started && local.time < end,
          missed: new Set(group.filter((s) => isMissedSlot(s, local.time, taken)).map(slotKey)).size,
        };
      });

    const classKeys = new Set(rows.filter((r) => !r.recess).map(slotKey));
    return {
      date: local.date,
      now: local.time,
      blocks,
      totals: {
        slots: classKeys.size,
        taken: [...classKeys].filter((k) => taken.has(k)).length,
        absent: counts.ABSENT ?? 0,
        late: counts.LATE ?? 0,
      },
    };
  }

  /**
   * BR-HOM-001.22: six setup steps. Existence checks only (`findFirst`), so the cost does not grow
   * with the school. Teachers belong to the organization, not to a school; the admin's own
   * teacher record, if any, does not count.
   */
  private async setupProgress({ organizationId, school, userId }: AdminContext): Promise<AdminSetup> {
    const inSchool = { schoolId: school.id };
    const exists = async (query: Promise<{ id: string } | null>) => (await query) !== null;
    const results = await Promise.all([
      exists(this.prisma.degree.findFirst({ where: inSchool, select: { id: true } })),
      exists(this.prisma.studyPlan.findFirst({ where: inSchool, select: { id: true } })),
      exists(this.prisma.classGroup.findFirst({ where: { organizationId, ...inSchool }, select: { id: true } })),
      exists(this.prisma.course.findFirst({ where: { organizationId, ...inSchool }, select: { id: true } })),
      exists(
        this.prisma.teacher.findFirst({
          where: { organizationId, OR: [{ userId: null }, { userId: { not: userId } }] },
          select: { id: true },
        }),
      ),
      exists(
        this.prisma.student.findFirst({
          where: { organizationId, ...inSchool, enrollmentStatus: EnrollmentStatus.ACTIVE },
          select: { id: true },
        }),
      ),
    ]);
    const missing = SETUP_STEPS.filter((_, i) => !results[i]);
    return { done: SETUP_STEPS.length - missing.length, total: SETUP_STEPS.length, missing };
  }

  /** BR-HOM-001.14: the school's charges past due with an outstanding amount. */
  private async overdueCharges({ school }: AdminContext, today: Date) {
    const charges = await this.prisma.charge.findMany({
      where: { schoolId: school.id, cancelledAt: null, dueDate: { lt: today } },
      select: { accountId: true, netAmount: true, paidAmount: true, dueDate: true, cancelledAt: true },
    });
    const open = charges.map((c) => ({ accountId: c.accountId, outstanding: outstandingCents(c) })).filter((c) => c.outstanding > 0);
    return {
      count: open.length,
      amount: fromCents(open.reduce((sum, c) => sum + c.outstanding, 0)),
      families: new Set(open.map((c) => c.accountId)).size,
    };
  }

  /** Courses of the school with at least one empty score cell in the period (FR-HOM-001.5). */
  private async gradeCompleteness({ organizationId, school }: AdminContext, period: PeriodRef) {
    const courses = await this.prisma.course.findMany({
      where: { organizationId, schoolId: school.id },
      select: {
        id: true,
        _count: { select: { enrollments: { where: { ...ACTIVE_ENROLLMENT, student: { enrollmentStatus: EnrollmentStatus.ACTIVE } } } } },
      },
    });
    const grades = courses.length
      ? await this.prisma.grade.findMany({
          where: { periodId: period.id, courseId: { in: courses.map((c) => c.id) } },
          select: {
            courseId: true,
            _count: {
              select: {
                studentGrades: { where: { score: { not: null }, student: { enrollmentStatus: EnrollmentStatus.ACTIVE } } },
              },
            },
          },
        })
      : [];
    const enrolled = new Map(courses.map((c) => [c.id, c._count.enrollments]));
    const missing = new Set(grades.filter((g) => (enrolled.get(g.courseId) ?? 0) > g._count.studentGrades).map((g) => g.courseId));
    return { coursesWithMissingGrades: missing.size, totalCourses: courses.length };
  }

  /** BR-HOM-001.5 counts of the school's records between two school-local dates. */
  private async attendanceCounts({ organizationId, school }: AdminContext, from: string, to: string) {
    const rows = await this.prisma.attendanceRecord.groupBy({
      by: ['status'],
      where: {
        attendanceSession: {
          organizationId,
          classGroup: { schoolId: school.id },
          date: { gte: utcDate(from), lte: utcDate(to) },
        },
      },
      _count: { _all: true },
    });
    const counts: AttendanceStatusCounts = {};
    for (const row of rows) addCount(counts, row.status, row._count._all);
    return counts;
  }

  /** Charges due in the school-local month and the payments made on them. */
  private async monthCollection({ school, local }: AdminContext) {
    const monthStart = `${local.date.slice(0, 7)}-01`;
    const next = new Date(`${monthStart}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const charges = await this.prisma.charge.findMany({
      where: { schoolId: school.id, cancelledAt: null, dueDate: { gte: utcDate(monthStart), lt: next } },
      select: { netAmount: true, paidAmount: true },
    });
    const billed = charges.reduce((sum, c) => sum + cents(c.netAmount), 0);
    const collected = charges.reduce((sum, c) => sum + Math.min(cents(c.netAmount), cents(c.paidAmount)), 0);
    return { rate: billed > 0 ? collected / billed : null, collected: fromCents(collected), billed: fromCents(billed) };
  }

  /** FR-HOM-001.25 "Aprobando todas las materias" against each course's plan scale (BR-HOM-001.1). */
  private async passing({ organizationId, school }: AdminContext, periodId: string) {
    const [averages, courses] = await Promise.all([
      this.courseAverages(organizationId, school.id, periodId),
      this.prisma.course.findMany({
        where: { organizationId, schoolId: school.id },
        select: {
          id: true,
          studyPlan: { select: planMetricSelect({ maximum: true, minimumApproval: true, minimumExcellence: true }) },
        },
      }),
    ]);
    const scales = new Map(courses.map((c) => [c.id, toThresholds(effectiveGradeMetric(c.studyPlan))]));

    const byStudent = new Map<string, { below: boolean; allExcellent: boolean }>();
    for (const row of averages) {
      const scale = scales.get(row.courseId);
      if (!scale) continue;
      const entry = byStudent.get(row.studentId) ?? { below: false, allExcellent: true };
      if (row.average < scale.minimumApproval) entry.below = true;
      if (row.average < scale.minimumExcellence) entry.allExcellent = false;
      byStudent.set(row.studentId, entry);
    }
    const evaluated = byStudent.size;
    const belowPass = [...byStudent.values()].filter((e) => e.below).length;
    return {
      evaluated,
      rate: evaluated ? (evaluated - belowPass) / evaluated : null,
      belowPass,
      allExcellent: [...byStudent.values()].filter((e) => e.allExcellent).length,
    };
  }

  /**
   * Published average per active student and course (ASM-001 BR .4, the formula of `courseAverage`
   * in libs/shared): each bucket's mean, weighted by bucket weight. One grouped query; NFR: no
   * per-student queries.
   */
  private async courseAverages(organizationId: string, schoolId: string, periodId: string): Promise<StudentCourseAverage[]> {
    const rows = await this.prisma.$queryRaw<{ studentId: string; courseId: string; average: Prisma.Decimal | number | null }[]>(
      Prisma.sql`
        WITH bucket_means AS (
          SELECT sg."studentId", g."courseId", g."bucketId",
                 AVG(sg."score") AS "mean", MAX(b."weight") AS "weight"
          FROM "student_grades" sg
          JOIN "grades" g ON g."id" = sg."gradeId"
          JOIN "grade_buckets" b ON b."id" = g."bucketId"
          JOIN "courses" c ON c."id" = g."courseId"
          JOIN "students" s ON s."id" = sg."studentId"
          WHERE g."published" = true
            AND g."periodId" = ${periodId}
            AND sg."score" IS NOT NULL
            AND c."schoolId" = ${schoolId}
            AND c."organizationId" = ${organizationId}
            AND s."enrollmentStatus" = 'ACTIVE'
          GROUP BY sg."studentId", g."courseId", g."bucketId"
        )
        SELECT "studentId", "courseId",
               SUM("mean" * "weight") / NULLIF(SUM("weight"), 0) AS "average"
        FROM bucket_means
        GROUP BY "studentId", "courseId"`,
    );
    return rows
      .filter((r) => r.average !== null)
      .map((r) => ({ studentId: r.studentId, courseId: r.courseId, average: Number(r.average) }));
  }

  /** BR-HOM-001.10: a school of the caller's organization. */
  private async context(user: AuthUserContext | undefined, schoolId: string | undefined): Promise<AdminContext> {
    if (!user?.userId) throw new ForbiddenException('Not authenticated');
    const organizationId = user.organizationId;
    if (!organizationId) throw new ForbiddenException('Organization context required');
    if (!schoolId) throw new BadRequestException('schoolId is required');

    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organizationId },
      select: { id: true, name: true, currentYear: true, timezone: true, currencyCode: true },
    });
    if (!school) throw new ForbiddenException('School not in your organization');

    const role = (user.role ?? '').toUpperCase();
    return {
      organizationId,
      userId: user.userId,
      school,
      local: schoolLocalTime(this.clock.now(), school.timezone),
      finance: ADMIN_ROLES.includes(role) || !!user.permissions?.includes(VIEW_FINANCIALS),
    };
  }
}

