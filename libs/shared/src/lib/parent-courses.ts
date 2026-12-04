/**
 * A guardian's Cursos (MOB-003 FR .9, .13): response shapes of
 * `GET /api/v1/home/parent/child/:studentId/courses[/:courseId]` and the Spanish labels the clients show.
 */
import type { CourseColorKey } from './course-appearance';
import type { HomeAssignmentType, HomeGradeBand, HomeRef, HomeWorkItem, HomeWorkStatus } from './parent-home';

/** A period of the child's school year (`YYYY-MM-DD` bounds). */
export interface ParentCoursePeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}

/** The study plan's grade metric; null when the plan has none (BR-HOM-001.1). */
export interface ParentCourseScale {
  maximum: number;
  minimumApproval: number;
  minimumExcellence: number;
}

export interface ParentCourseRow {
  id: string;
  name: string;
  /** The course's short name, else its subject's code. */
  code: string;
  /** The course's color tag, resolved (ACA-001 BR .11): the avatar's background. */
  color: CourseColorKey;
  /** The course's icon, else its subject's, else "book-open" (FR-ACA-001.3): the avatar's icon. */
  icon: string;
  /** "Carlos Méndez", or null when the course has no teacher. */
  teacherName: string | null;
  /** Weighted average of the period's published scores, one decimal; null without scored grades. */
  average: number | null;
  band: HomeGradeBand | null;
  /** Assignments due in the period: VENCIDA and PENDIENTE (BR-HOM-001.12). */
  overdue: number;
  pending: number;
}

/** `GET /api/v1/home/parent/child/:studentId/courses` (FR-MOB-003.9). */
export interface ParentCoursesResponse {
  student: { id: string; name: string; classGroup: HomeRef | null; school: HomeRef };
  /** The school year's periods, in order. */
  periods: ParentCoursePeriod[];
  /** The selected period; null when the school has no periods (BR-MOB-003.8). */
  period: ParentCoursePeriod | null;
  scale: ParentCourseScale | null;
  /** Mean of the course averages, one decimal (FR-HOM-001.13). */
  average: number | null;
  courses: ParentCourseRow[];
}

export type ParentWeekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

export interface ParentCourseSlot {
  weekday: ParentWeekday;
  startTime: string;
  endTime: string;
  location: string;
}

export interface ParentCourseGrade {
  id: string;
  title: string;
  /** ISO instant of the grade. */
  date: string;
  /** The grade's bucket ("Pruebas"), or null. */
  bucket: string | null;
  /** The child's published score; null when not scored (shown "—"). */
  score: number | null;
  excused: boolean;
  band: HomeGradeBand | null;
}

export type ParentAttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED' | 'SICK_LEAVE';

/** `GET /api/v1/home/parent/child/:studentId/courses/:courseId` (FR-MOB-003.13). */
export interface ParentCourseDetailResponse {
  student: { id: string; name: string; classGroup: HomeRef | null; school: HomeRef };
  course: { id: string; name: string; code: string; color: CourseColorKey; icon: string; teacherName: string | null };
  /** The course's weekly times for the child's group, by day and hour. */
  schedule: ParentCourseSlot[];
  periods: ParentCoursePeriod[];
  period: ParentCoursePeriod | null;
  scale: ParentCourseScale | null;
  average: number | null;
  band: HomeGradeBand | null;
  /** BR-HOM-001.5 in this course over the period up to today; rate null when nothing counts. */
  attendance: { rate: number | null; counts: Partial<Record<ParentAttendanceStatus, number>> };
  /** Assignments that require a submission: handed in (or graded / excused) of those due in the period. */
  submissions: { handedIn: number; total: number };
  /** The course's assignments due in the period, by due date. */
  work: HomeWorkItem[];
  /** The course's published grades in the period, newest first. */
  grades: ParentCourseGrade[];
}

export const WEEKDAY_SHORT: Record<ParentWeekday, string> = {
  MONDAY: 'Lun',
  TUESDAY: 'Mar',
  WEDNESDAY: 'Mié',
  THURSDAY: 'Jue',
  FRIDAY: 'Vie',
  SATURDAY: 'Sáb',
  SUNDAY: 'Dom',
};

export const ATTENDANCE_STATUS_LABELS: Record<ParentAttendanceStatus, string> = {
  PRESENT: 'Presente',
  LATE: 'Tarde',
  ABSENT: 'Ausente',
  EXCUSED: 'Excusado',
  SICK_LEAVE: 'Incapacidad',
};

/** "8:40 a. m." from "08:40". */
export function clockText(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const suffix = h < 12 ? 'a. m.' : 'p. m.';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * The course's weekly times in one line, e.g. "Lun, Mié y Vie · 8:40 a. m. · Aula 12" when every slot
 * shares the start and room, else one part per slot: "Lun 8:40 a. m. · Mié 10:00 a. m.". Empty when
 * the course has no slots.
 */
export function scheduleText(slots: ParentCourseSlot[]): string {
  if (!slots.length) return '';
  const sameTime = slots.every((s) => s.startTime === slots[0].startTime && s.location === slots[0].location);
  if (sameTime) {
    const days = [...new Set(slots.map((s) => WEEKDAY_SHORT[s.weekday]))];
    const dayText = days.length > 1 ? `${days.slice(0, -1).join(', ')} y ${days[days.length - 1]}` : days[0];
    return [dayText, clockText(slots[0].startTime), slots[0].location].filter(Boolean).join(' · ');
  }
  return slots.map((s) => `${WEEKDAY_SHORT[s.weekday]} ${clockText(s.startTime)}`).join(' · ');
}

/** `GET /api/v1/home/parent/child/:studentId/assignments/:assignmentId` (FR-MOB-003.15). */
export interface ParentAssignmentDetail {
  student: ParentCourseDetailResponse['student'];
  course: ParentCourseDetailResponse['course'];
  /** The course teacher's account, for *Escribir*; null without a teacher. */
  teacherUserId: string | null;
  id: string;
  title: string;
  type: HomeAssignmentType;
  /** The teacher's instructions, as the web's editor saved them (HTML). */
  details: string;
  requireSubmission: boolean;
  /** ISO instant it is due for the child's group. */
  dueAt: string;
  status: HomeWorkStatus;
  score: number | null;
  submission: { fileName: string; submittedAt: string; reviewedAt: string | null } | null;
}

/** `GET …/assignments/:assignmentId/submission-file` (BR-MOB-003.11): valid for 15 minutes. */
export interface ParentSubmissionFile {
  fileName: string;
  downloadUrl: string;
}

/** An assignment in Tareas: the work item with its course's avatar and teacher (FR-MOB-003.16). */
export interface ParentWeekWorkItem extends Omit<HomeWorkItem, 'course'> {
  course: ParentCourseDetailResponse['course'];
  requireSubmission: boolean;
  submittedAt: string | null;
}

/** `GET /api/v1/home/parent/child/:studentId/work?week=YYYY-MM-DD` (FR-MOB-003.16, BR-MOB-003.12). */
export interface ParentWeekWorkResponse {
  student: ParentCourseDetailResponse['student'];
  /** The school's day, `YYYY-MM-DD`. */
  today: string;
  /** The week shown: its Monday. */
  week: string;
  /** Mondays of the school year's first and last weeks; null when the school has no periods. */
  firstWeek: string | null;
  lastWeek: string | null;
  /** Due in the week (Monday to Sunday, the school's clock), by due date. */
  items: ParentWeekWorkItem[];
  /** Current week only: the last 7 days' overdue work due before it, oldest first. */
  overdue: ParentWeekWorkItem[];
}
