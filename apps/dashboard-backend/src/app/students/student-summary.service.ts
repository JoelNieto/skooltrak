import { Injectable } from '@nestjs/common';
import { StudentHabits, StudentProgress, StudentWork } from '../home/entities/student-home.entity';
import { habitsSummary, StudentHomeService } from '../home/student-home.service';
import { PrismaService } from '../prisma.service';
import {
  StudentSummary,
  SummaryHabitLevel,
  SummaryHabits,
  SummaryPending,
} from './entities/student-summary.entity';
import type { StudentSections } from './student-profile';

/** What `StudentsService.resolveAccess` decided about the caller. */
export interface SummaryAccess {
  sections: Pick<StudentSections, 'grades'>;
  /** For a teacher: the student's active courses they teach. */
  courseIds: string[];
}

/** The worst mark of the evaluation decides the level. */
export function habitLevel(habits: StudentHabits): SummaryHabitLevel | null {
  if (!habits.total) return null;
  if (habits.flagged.some((f) => f.value === 'X')) return 'ATTENTION';
  return habits.flagged.length ? 'REGULAR' : 'SATISFACTORY';
}

/** Work still owed (BR-HOM-001.12), optionally limited to some courses. */
export function pendingSummary(work: StudentWork, courseIds?: string[]): SummaryPending {
  const owed = work.items.filter(
    (i) => (i.status === 'PENDIENTE' || i.status === 'VENCIDA') && (!courseIds || courseIds.includes(i.course.id)),
  );
  // Items come overdue first, then by due date: the first PENDIENTE is the next one to fall due.
  const next = owed.find((i) => i.status === 'PENDIENTE');
  return {
    total: owed.length,
    overdue: owed.filter((i) => i.status === 'VENCIDA').length,
    nextDueAt: next?.dueAt ?? null,
  };
}

const EMPTY: StudentSummary = { scope: 'none', period: null, courses: [], average: null, attendance: null, pending: null, habits: null };

/**
 * The four stats of the student profile (PPL-002 FR .3). It reuses the home dashboards' computations
 * (HOM-001): the ASM-001 average formula, the attendance rate, the pending work and the habit marks;
 * a teacher's figures are limited to the courses they teach the student. The caller has already passed
 * `StudentsService.resolveAccess`.
 */
@Injectable()
export class StudentSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly studentHome: StudentHomeService,
  ) {}

  async summary(studentId: string, access: SummaryAccess, callerUserId: string): Promise<StudentSummary> {
    // Rows without grades (office staff) read no figures either (PPL-001 §2).
    if (access.sections.grades === 'none') return { ...EMPTY };
    const own = access.sections.grades === 'own';
    const courseIds = own ? access.courseIds : undefined;

    // The student's own user would only feed unread-post counts, which the summary doesn't show.
    const ctx = { ...(await this.studentHome.contextForStudent(studentId)), userId: null };
    const [progress, work] = await Promise.all([
      this.studentHome.progressFor(ctx, { recentGrades: 0, courseIds }),
      this.studentHome.workFor(ctx),
    ]);
    const habits = own ? await this.ownHabits(ctx.student, progress, callerUserId) : this.publishedHabits(progress);

    return {
      scope: own ? 'own' : 'all',
      period: progress.period,
      courses: progress.courses,
      average: { value: progress.average.value, max: progress.scale?.maximum ?? null },
      attendance: progress.attendance,
      pending: pendingSummary(work, courseIds),
      habits,
    };
  }

  /** The published habit marks of the current period (all teachers). */
  private publishedHabits(progress: StudentProgress): SummaryHabits | null {
    if (!progress.habits) return null;
    return { level: habitLevel(progress.habits), total: progress.habits.total, satisfactory: progress.habits.satisfactory, own: false };
  }

  /** A teacher sees the marks they gave this period, published or not. */
  private async ownHabits(
    student: { id: string; classGroup: { id: string } | null },
    progress: StudentProgress,
    teacherUserId: string,
  ): Promise<SummaryHabits | null> {
    if (!progress.period || !student.classGroup) return null;
    const marks = await this.prisma.studentHabitEvaluation.findMany({
      where: {
        studentId: student.id,
        habitEvaluation: { classGroupId: student.classGroup.id, periodId: progress.period.id, teacher: { userId: teacherUserId } },
      },
      select: { value: true, habitEvaluation: { select: { habitMetric: { select: { name: true, order: true } } } } },
    });
    const summary = habitsSummary(marks);
    return { level: habitLevel(summary), total: summary.total, satisfactory: summary.satisfactory, own: true };
  }
}
