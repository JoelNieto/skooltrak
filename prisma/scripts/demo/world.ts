/**
 * The simulated year is built in memory first, as plain rows per table, then written in one pass
 * (`write.ts`). Ids are generated here so rows can point at each other before anything exists.
 */
import { randomUUID } from 'crypto';
import type { Day } from './calendar';
import type { PayerProfile, StudentProfile, SubjectKey } from './fixtures';
import { Rng } from './rng';

/** Prisma model delegate names, in the order rows must be inserted (parents before children). */
export const TABLES = [
  'organization',
  'school',
  'user',
  'account',
  'member',
  'period',
  'gradeMetric',
  'degree',
  'studyPlan',
  'subject',
  'teacher',
  'teacherPrivate',
  'course',
  'gradeBucket',
  'classGroup',
  'classGroupWeeklySchedule',
  'household',
  'student',
  'parent',
  'emergencyContact',
  'studentHealth',
  'studentHealthItem',
  'courseEnrollment',
  'studentClassGroupHistory',
  'habitMetric',
  'habitEvaluation',
  'studentHabitEvaluation',
  'attendanceSession',
  'attendanceRecord',
  'file',
  'assignment',
  'assignmentKeySequence',
  'assignmentDate',
  'assignmentSubmission',
  'grade',
  'studentGrade',
  'quiz',
  'quizQuestion',
  'quizQuestionOption',
  'quizSchedule',
  'quizSubmission',
  'quizSubmissionQuestion',
  'channel',
  'channelPost',
  'channelReply',
  'channelPostRead',
  'schoolInboxCategory',
  'schoolInboxHandler',
  'directConversation',
  'directMessage',
  'directInboxEvent',
  'directInboxRead',
  'familyAccount',
  'familyAccountStudent',
  'feeItem',
  'feeAssignment',
  'charge',
  'payment',
  'paymentAllocation',
  'creditEntry',
  'financeSettings',
  'financeAuditLog',
  'storeCategory',
  'storeProduct',
  'storeProductVariant',
  'storeOrder',
  'storeOrderItem',
  'notification',
] as const;

export type Table = (typeof TABLES)[number];
export type Row = Record<string, unknown>;

/** Implicit many-to-many join tables, written with raw SQL: [A id, B id]. */
export const JOIN_TABLES = ['_ParentToStudent', '_SubjectToTeacher', '_QuizQuestionOptionToQuizSubmissionQuestion'] as const;
export type JoinTable = (typeof JOIN_TABLES)[number];

export interface DemoUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

export interface DemoTeacher {
  id: string;
  key: string;
  user: DemoUser;
  name: string;
  homeroom?: number;
}

export interface DemoGroup {
  id: string;
  level: number;
  name: string;
  degree: 'PRI' | 'PRE';
  studyPlanId: string;
  homeroom: DemoTeacher;
  logins: boolean;
}

export interface DemoCourse {
  id: string;
  subject: SubjectKey;
  name: string;
  /** The course's code (its assignment keys start with it, ACA-003). */
  code: string;
  level: number;
  group: DemoGroup;
  teacher: DemoTeacher;
  buckets: Record<'DIARIO' | 'APRECIACION' | 'EXAMEN', string>;
  /** Weekly meetings: weekday → first slot start time of the day. */
  meetings: Map<string, string>;
}

export interface DemoStudent {
  id: string;
  firstName: string;
  fatherName: string;
  name: string;
  level: number;
  group: DemoGroup;
  user?: DemoUser;
  family: DemoFamily;
  profile: StudentProfile;
  /** First school day (transfers join mid-year). */
  joins: Day;
  createdAt: Date;
  /** Mean score on the 1–5 scale and per-subject offsets. */
  ability: number;
  affinity: Partial<Record<SubjectKey, number>>;
  /** Share of school days missed. */
  absenceRate: number;
  /** Chance of handing in on time. */
  diligence: number;
}

export interface DemoGuardian {
  id: string;
  name: string;
  firstName: string;
  user?: DemoUser;
}

export interface DemoFamily {
  key: string;
  surname: string;
  payer: PayerProfile;
  siblingDiscount: boolean;
  guardians: DemoGuardian[];
  children: DemoStudent[];
  story?: string;
  /** The family's household (PPL-002 BR .4): its children share its address. */
  householdId: string;
}

export class World {
  readonly rows = new Map<Table, Row[]>(TABLES.map((t) => [t, []]));
  readonly joins = new Map<JoinTable, Array<[string, string]>>(JOIN_TABLES.map((t) => [t, []]));

  constructor(readonly rng: Rng) {}

  id(): string {
    return randomUUID();
  }

  add<T extends Row>(table: Table, row: T): T & { id: string } {
    const withId = ('id' in row && row.id ? row : { id: this.id(), ...row }) as T & { id: string };
    this.rows.get(table)!.push(withId);
    return withId;
  }

  /** For tables without an `id` column (composite keys). */
  addRaw(table: Table, row: Row): void {
    this.rows.get(table)!.push(row);
  }

  join(table: JoinTable, a: string, b: string): void {
    this.joins.get(table)!.push([a, b]);
  }

  count(table: Table): number {
    return this.rows.get(table)!.length;
  }
}
