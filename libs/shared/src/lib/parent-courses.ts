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
  /** The course's subject name ("Matemáticas"): the family app's course title. */
  subjectName: string;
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
  course: { id: string; name: string; subjectName: string; code: string; color: CourseColorKey; icon: string; teacherName: string | null };
  /** The course teacher's account, for *Escribir*; null without a teacher or account (FR-MOB-003.18). */
  teacherUserId: string | null;
  /** The teacher's profile photo, ready to show (signed link or external URL); null without one. */
  teacherImageUrl: string | null;
  /** The teacher accepts guardians' messages, or a conversation about this child already has messages (COM-004 BR .12). */
  canWrite: boolean;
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

/** "8:40 a. m." from "08:40", joined with non-breaking spaces (U+00A0) so a time never wraps inside itself. */
export function clockText(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const suffix = h < 12 ? 'a.\u00a0m.' : 'p.\u00a0m.';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')}\u00a0${suffix}`;
}

const WEEK_ORDER: ParentWeekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
/** More groups than this end in "…": the header stays a line or two, Horario has the rest. */
const MAX_SCHEDULE_GROUPS = 3;

/** "Lun", "Lun y Mié", "Lun, Mié y Vie", "Lun a Vie", "Lun a Mié y Vie": three or more days in a row collapse. */
function daysText(days: ParentWeekday[]): string {
  const sorted = [...new Set(days)].sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b));
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && WEEK_ORDER.indexOf(sorted[j + 1]) === WEEK_ORDER.indexOf(sorted[j]) + 1) j++;
    if (j - i >= 2) parts.push(`${WEEKDAY_SHORT[sorted[i]]} a ${WEEKDAY_SHORT[sorted[j]]}`);
    else for (let k = i; k <= j; k++) parts.push(WEEKDAY_SHORT[sorted[k]]);
    i = j + 1;
  }
  return listText(parts);
}

/** "a", "a y b", "a, b y c". */
function listText(parts: string[]): string {
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

/**
 * The course's weekly times in one line. Hours shared by the same days go together, and a run of
 * three or more days collapses: "Lun, Mié y Vie · 8:40 a. m. · Aula 12" or "Lun a Vie · 7:00 a. m. y
 * 1:00 p. m. · Aula 12" (the room when every slot shares it). Days with different hours are listed
 * by group, "Lun 8:40 a. m. · Jue 1:00 p. m.", at most three, then "…". Empty without slots.
 */
export function scheduleText(slots: ParentCourseSlot[]): string {
  if (!slots.length) return '';
  const daysByTime = new Map<string, ParentWeekday[]>();
  for (const s of [...slots].sort((a, b) => a.startTime.localeCompare(b.startTime))) {
    daysByTime.set(s.startTime, [...(daysByTime.get(s.startTime) ?? []), s.weekday]);
  }
  // Times on exactly the same days form one group, ordered by their first day, then time.
  const groups = new Map<string, { days: ParentWeekday[]; times: string[] }>();
  for (const [time, days] of daysByTime) {
    const key = [...new Set(days)].sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b)).join(',');
    const group = groups.get(key) ?? { days, times: [] };
    group.times.push(time);
    groups.set(key, group);
  }
  const ordered = [...groups.values()].sort(
    (a, b) => Math.min(...a.days.map((d) => WEEK_ORDER.indexOf(d))) - Math.min(...b.days.map((d) => WEEK_ORDER.indexOf(d))),
  );
  const timesText = (times: string[]) => listText(times.map(clockText));

  if (ordered.length === 1) {
    const location = slots.every((s) => s.location && s.location === slots[0].location) ? slots[0].location : '';
    return [daysText(ordered[0].days), timesText(ordered[0].times), location].filter(Boolean).join(' · ');
  }
  const shown = ordered.slice(0, MAX_SCHEDULE_GROUPS).map((g) => `${daysText(g.days)} ${timesText(g.times)}`);
  return ordered.length > MAX_SCHEDULE_GROUPS ? `${shown.join(' · ')} · …` : shown.join(' · ');
}

/** `GET /api/v1/home/parent/child/:studentId/assignments/:assignmentId` (FR-MOB-003.15). */
export interface ParentAssignmentDetail {
  student: ParentCourseDetailResponse['student'];
  course: ParentCourseDetailResponse['course'];
  /** The course teacher's account, for *Escribir*; null without a teacher. */
  teacherUserId: string | null;
  id: string;
  /** ACA-003: the assignment's key, e.g. `MAT7-12`. */
  key: string;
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
