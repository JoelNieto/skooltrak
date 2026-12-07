import { AssignmentType, AttendanceStatus, WeekDay } from '@generated/prisma';
import { GradeBandValue, StudentWorkItem, StudentWorkStatus } from './student-home.entity';
import { HomeRef } from './teacher-home.entity';

/** Responses of `GET /v1/home/parent/child/:studentId/courses[/:courseId]` (MOB-003 FR .9, .13). */

export class ParentCoursePeriod {
  id: string;
  name: string;
  /** `YYYY-MM-DD` */
  startDate: string;
  /** `YYYY-MM-DD` */
  endDate: string;
}

export class ParentCourseScale {
  maximum: number;
  minimumApproval: number;
  minimumExcellence: number;
}

export class ParentCourseStudent {
  id: string;
  name: string;
  classGroup: HomeRef | null;
  school: HomeRef;
}

export class ParentCourseRow {
  id: string;
  name: string;
  /** The course's subject name ("Matemáticas"): the family app's course title. */
  subjectName: string;
  /** The course's short name, else its subject's code. */
  code: string;
  /** The course's color tag, resolved (ACA-001 BR .11). */
  color: string;
  /** The course's icon, else its subject's, else "book-open" (FR-ACA-001.3). */
  icon: string;
  teacherName: string | null;
  /** Weighted average of the period's published scores, one decimal; null without scored grades. */
  average: number | null;
  band: GradeBandValue | null;
  /** Assignments due in the period that are VENCIDA / PENDIENTE (BR-HOM-001.12). */
  overdue: number;
  pending: number;
}

/** FR-MOB-003.9 */
export class ParentCourses {
  student: ParentCourseStudent;
  periods: ParentCoursePeriod[];
  /** Null when the school has no periods (BR-MOB-003.8). */
  period: ParentCoursePeriod | null;
  scale: ParentCourseScale | null;
  /** Mean of the course averages, one decimal. */
  average: number | null;
  courses: ParentCourseRow[];
}

export class ParentCourseSlot {
  weekday: WeekDay;
  startTime: string;
  endTime: string;
  location: string;
}

export class ParentCourseGrade {
  id: string;
  title: string;
  /** ISO instant. */
  date: string;
  bucket: string | null;
  /** Null when not scored. */
  score: number | null;
  excused: boolean;
  band: GradeBandValue | null;
}

export class ParentCourseHeader {
  id: string;
  name: string;
  /** The course's subject name ("Matemáticas"). */
  subjectName: string;
  code: string;
  color: string;
  icon: string;
  teacherName: string | null;
}

/** FR-MOB-003.13 */
export class ParentCourseDetail {
  student: ParentCourseStudent;
  course: ParentCourseHeader;
  /** The course teacher's account; null without a teacher or account (FR-MOB-003.18). */
  teacherUserId: string | null;
  /** The teacher's profile photo, ready to show (signed link or external URL); null without one. */
  teacherImageUrl: string | null;
  /** The guardian may write to the teacher: they accept guardians' messages, or a conversation about this child already has messages. */
  canWrite: boolean;
  schedule: ParentCourseSlot[];
  periods: ParentCoursePeriod[];
  period: ParentCoursePeriod | null;
  scale: ParentCourseScale | null;
  average: number | null;
  band: GradeBandValue | null;
  /** BR-HOM-001.5 in this course over the period up to today. */
  attendance: { rate: number | null; counts: Partial<Record<AttendanceStatus, number>> };
  /** Of the assignments that require a submission: handed in (or graded / excused), and all of them. */
  submissions: { handedIn: number; total: number };
  work: StudentWorkItem[];
  grades: ParentCourseGrade[];
}

/** The child's submission of an assignment (FR-MOB-003.15). */
export class ParentAssignmentSubmission {
  fileName: string;
  /** ISO instant. */
  submittedAt: string;
  /** ISO instant the teacher marked it reviewed; null = por revisar. */
  reviewedAt: string | null;
}

/** `GET /v1/home/parent/child/:studentId/assignments/:assignmentId` (FR-MOB-003.15). */
export class ParentAssignmentDetail {
  student: ParentCourseStudent;
  course: ParentCourseHeader;
  /** The course teacher's account, for *Escribir* (FR-MOB-003.14); null without a teacher or account. */
  teacherUserId: string | null;
  id: string;
  /** ACA-003: the assignment's key, e.g. `MAT7-12`. */
  key: string;
  title: string;
  type: AssignmentType;
  /** The teacher's instructions, as the web's editor saved them (HTML). */
  details: string;
  requireSubmission: boolean;
  /** ISO instant the assignment is due for the child's group. */
  dueAt: string;
  status: StudentWorkStatus;
  /** The published score when CALIFICADA; null otherwise. */
  score: number | null;
  submission: ParentAssignmentSubmission | null;
}

/** A short-lived link to the child's submitted file (BR-MOB-003.11). */
export class ParentSubmissionFile {
  fileName: string;
  downloadUrl: string;
}

/** An assignment in the week view: the work item with its course's avatar and teacher (FR-MOB-003.16). */
export class ParentWeekWorkItem extends StudentWorkItem {
  declare course: ParentCourseHeader;
}

/** `GET /v1/home/parent/child/:studentId/work?week=` (FR-MOB-003.16, BR-MOB-003.12). */
export class ParentWeekWork {
  student: ParentCourseStudent;
  /** The school's day, `YYYY-MM-DD`. */
  today: string;
  /** The week shown: its Monday, `YYYY-MM-DD`. */
  week: string;
  /** The Monday of the school year's first and last weeks; null when the school has no periods. */
  firstWeek: string | null;
  lastWeek: string | null;
  /** Assignments due in the week (Monday to Sunday, the school's clock), by due date. */
  items: ParentWeekWorkItem[];
  /** On the current week only: VENCIDA assignments of the last 7 days due before it, oldest first. */
  overdue: ParentWeekWorkItem[];
}
