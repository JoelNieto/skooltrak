import { HomeRef } from './teacher-home.entity';

/** Responses of `GET /v1/home/admin/*` (HOM-001). Dates are school-local `YYYY-MM-DD`. */

export class AdminPeriodClose {
  name: string;
  endDate: string;
  daysLeft: number;
  /** Courses of the school with at least one empty score cell this period. */
  coursesWithMissingGrades: number;
  totalCourses: number;
}

/** BR-HOM-001.22 setup steps, in the order the admin should do them. */
export const SETUP_STEPS = ['degree', 'studyPlan', 'classGroup', 'course', 'teacher', 'student'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** FR-HOM-001.33 / BR-HOM-001.22. */
export class AdminSetup {
  done: number;
  total: 6;
  /** Steps still to do, from `SETUP_STEPS`. */
  missing: SetupStep[];
}

/** FR-HOM-001.32: what comes next when nothing needs the admin. */
export class AdminNextPeriodClose {
  name: string;
  endDate: string;
}

/** FR-HOM-001.24. Counts are 0 when there is nothing to do; the UI hides those tiles. */
export class AdminAttentionTiles {
  joinRequests: { total: number; teachers: number; parents: number; others: number; oldestAt: string | null };
  /** Today's classes already started without attendance (BR-HOM-001.15). */
  missedAttendance: number;
  /** Earliest start (`HH:mm`, school timezone) among those classes; null when none (BR-HOM-001.19). */
  missedAttendanceSince: string | null;
  /** Null without VIEW_FINANCIALS (BR-HOM-001.16). */
  overdueCharges: { count: number; amount: number; families: number } | null;
  /** FAILED or with errors, last 30 days. */
  failedImports: number;
  plansWithoutScale: number;
  /** COM-004 FR .13: the school inbox's open conversations nobody has taken, and those awaiting an answer. */
  inbox: { total: number; unassigned: number; awaitingAnswer: number };
}

export class AdminAttention {
  firstName: string;
  school: HomeRef;
  timezone: string;
  date: string;
  time: string;
  period: HomeRef | null;
  periodClose: AdminPeriodClose | null;
  /** The running period's close, however far; null when none is running. */
  nextPeriodClose: AdminNextPeriodClose | null;
  setup: AdminSetup;
  currencyCode: string;
  tiles: AdminAttentionTiles;
}

/** FR-HOM-001.25 */
export class AdminKpis {
  students: { active: number; candidates: number };
  /** BR-HOM-001.5 rates (0–1); null without records. */
  attendanceToday: { rate: number | null; absent: number; late: number; lastWeekRate: number | null };
  /** Payments on charges due this month ÷ their amount; null without VIEW_FINANCIALS. */
  collection: { rate: number | null; collected: number; billed: number } | null;
  /** Null without a period. */
  passing: {
    /** Students with at least one average in a course that has a scale. */
    evaluated: number;
    /** Share of those with no average below the pass mark (0–1); null when none evaluated. */
    rate: number | null;
    belowPass: number;
    allExcellent: number;
  } | null;
  currencyCode: string;
}

/** FR-HOM-001.35 / BR-HOM-001.21: one block of today's timetable. Times are `HH:mm` in the school timezone. */
export class AdminDayBlock {
  start: string;
  end: string;
  kind: 'class' | 'break';
  /** "Bloque N" for classes (numbered in time order), "Recreo" for breaks. */
  label: string;
  /** Distinct classes (course and group) in the block; 0 for breaks. */
  slots: number;
  /** The block's start time has passed. */
  started: boolean;
  /** Started and not yet ended. */
  inProgress: boolean;
  /** Classes of the block that started without attendance (BR-HOM-001.15). */
  missed: number;
}

/** FR-HOM-001.35: "La jornada de hoy". */
export class AdminDay {
  date: string;
  /** `HH:mm`, school timezone. */
  now: string;
  blocks: AdminDayBlock[];
  /** `slots`: today's classes; `taken`: those with an attendance session; `absent`/`late`: today's records. */
  totals: { slots: number; taken: number; absent: number; late: number };
}
