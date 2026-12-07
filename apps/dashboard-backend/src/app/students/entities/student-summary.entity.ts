import { GradeBandValue } from '../../home/entities/student-home.entity';

/** A course of the summary with its average of the current period. */
export class SummaryCourse {
  id: string;
  name: string;
  subjectName: string;
  /** Weighted average of published scores, one decimal; null without scored grades (ASM-001 BR .4). */
  average: number | null;
  band: GradeBandValue | null;
}

export class SummaryAverage {
  /** Mean of the course averages of the current period, one decimal; null without scores. */
  value: number | null;
  /** The scale's maximum, when the study plan has one. */
  max: number | null;
}

export class SummaryAttendance {
  /** BR-HOM-001.5, as a fraction 0–1; null when no record counts. */
  rate: number | null;
  /** Unjustified absences. */
  absences: number;
  late: number;
}

export class SummaryPending {
  total: number;
  overdue: number;
  /** ISO instant the next (not yet overdue) work is due; null when none. */
  nextDueAt: string | null;
}

export type SummaryHabitLevel = 'SATISFACTORY' | 'REGULAR' | 'ATTENTION';

export class SummaryHabits {
  /** The worst mark of the evaluation: any X is ATTENTION, else any R is REGULAR; null without marks. */
  level: SummaryHabitLevel | null;
  total: number;
  satisfactory: number;
  /** True when this is the caller's own evaluation (a teacher), not the published one of all teachers. */
  own: boolean;
}

/**
 * `GET /v1/students/:id/summary` (PPL-002 FR .3). A stat the caller's row can't read is null; one with
 * no data yet has null values. For a teacher everything covers their own courses only (`scope` = own).
 */
export class StudentSummary {
  /** `own`: the caller's courses only; `all`: every course; `none`: the row reads no figures. */
  scope: 'all' | 'own' | 'none';
  period: { id: string; name: string } | null;
  /** The courses the figures cover. */
  courses: SummaryCourse[];
  average: SummaryAverage | null;
  attendance: SummaryAttendance | null;
  pending: SummaryPending | null;
  habits: SummaryHabits | null;
}
