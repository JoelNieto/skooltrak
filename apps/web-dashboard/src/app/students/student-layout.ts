import { BadgeTone } from '#/ui';
import { HealthAlert } from './student-health-alerts';
import { ProfileHousehold } from './student-household';
import { SavedHealth } from './student-health-editor';
import { StudentSections } from './student-sections';
import { LanguageFormats } from '@/shared';
import { oneDecimal } from '../core/formatting';

/**
 * What the student profile renders besides `sections` (PPL-002 FR .1, .3, .4). The server decides the
 * tab set and the header actions of the caller's row; the page derives no role. Typed here because the
 * generated client types these responses as `void`.
 */

/** Who is looking: the caller's row of the student matrix (PPL-001 §2). */
export type StudentViewer = 'admin' | 'staff' | 'teacher' | 'guardian' | 'self';

export interface StudentTab {
  id: string;
  label: string;
}

export interface StudentAction {
  id: string;
  label: string;
  link: string;
  queryParams?: Record<string, string>;
}

/** `GET /api/v1/students/:id/summary`. Null = the row can't read it; null inside = no data yet. */
export interface StudentSummary {
  scope: 'all' | 'own' | 'none';
  period: { id: string; name: string } | null;
  courses: { id: string; name: string; subjectName: string; average: number | null; band: 'EXCELLENT' | 'PASSING' | 'BELOW' | null }[];
  average: { value: number | null; max: number | null } | null;
  attendance: { rate: number | null; absences: number; late: number } | null;
  pending: { total: number; overdue: number; nextDueAt: string | null } | null;
  habits: { level: 'SATISFACTORY' | 'REGULAR' | 'ATTENTION' | null; total: number; satisfactory: number; own: boolean } | null;
}

/** The fields of `GET /api/v1/students/:id` this page reads. */
export interface StudentProfile {
  id: string;
  /** The record's own name columns (the form edits them); `name` and `fullName` are for display. */
  firstName?: string;
  middleName?: string | null;
  fatherName?: string;
  motherName?: string | null;
  gender?: string;
  classGroupId?: string | null;
  userId?: string | null;
  name: string;
  fullName: string;
  /** PPL-002 FR .7: what the student is called; visible to every row. */
  preferredName?: string | null;
  /** `ALU-{year}-{sequence}` (BR .1). */
  studentCode?: string;
  enrolledAt?: string | null;
  initials: string;
  color?: string | null;
  email?: string;
  phone?: string | null;
  /** The household with its siblings (PPL-002 FR .9); present when `sections.household` is not `none`. */
  household?: ProfileHousehold;
  /** Learning supports (PPL-002 FR .12); present when the caller's `sections.supports` is `view` or `edit`. */
  accommodations?: string;
  documentId?: string;
  birthDate?: string;
  birthDayMonth?: { day: number; month: number };
  enrollmentStatus?: EnrollmentStatus;
  enrollmentCode?: string | null;
  enrollmentCodeGeneratedAt?: string | null;
  /** Ordered by call priority; present when the caller's row reads emergency contacts. */
  emergencyContacts?: { id?: string; name: string; relationship: string; phone: string; priority: number }[];
  /**
   * The Salud section (PPL-002 FR .11, BR .7): the classroom `alerts` for every row that reads health, plus the
   * record for full access. `hasEmergencyPlan` is absent for the student, who doesn't open the plan.
   */
  health?: SavedHealth & { alerts: HealthAlert[]; hasEmergencyPlan?: boolean };
  hasPhoto?: boolean;
  photoConsent?: { status: 'GRANTED' | 'DENIED' | 'PENDING' } | null;
  photoProposalPending?: boolean;
  user?: { emailVerified?: boolean } | null;
  classGroup?: {
    id: string;
    name: string;
    studyPlanId?: string;
    studyPlan?: { degree?: { name: string } | null; gradeMetric?: { minimumExcellence?: number; minimumApproval?: number } | null } | null;
  } | null;
  homeroomTeacher?: { id: string; name: string } | null;
  parents?: { id: string; name: string; relationship: string; phone?: string; email?: string; hasAccount: boolean }[];
  courses?: { id: string; subject?: { name: string } | null; teacher?: { firstName?: string; fatherName?: string } | null }[];
  studentGrades?: unknown[];
  sections: StudentSections;
  viewer: StudentViewer;
  tabs: StudentTab[];
  actions: StudentAction[];
}

export type EnrollmentStatus = 'ACTIVE' | 'CANDIDATE' | 'RETIRED';

export const ENROLLMENT_LABELS: Record<EnrollmentStatus, string> = {
  ACTIVE: 'Activa',
  CANDIDATE: 'Candidata',
  RETIRED: 'Retirada',
};

export const ENROLLMENT_TONES: Record<EnrollmentStatus, BadgeTone> = {
  ACTIVE: 'success',
  CANDIDATE: 'warning',
  RETIRED: 'neutral',
};

/** The selected tab: the requested one when the server sent it, else the first (Resumen). */
export function resolveTab(requested: string | null | undefined, tabs: readonly StudentTab[]): string {
  if (requested && tabs.some((t) => t.id === requested)) return requested;
  return tabs[0]?.id ?? 'summary';
}

/**
 * Whole years between a birth date and `today`. Null without a birth date (teachers receive only the
 * day and month, PPL-001) or for a date in the future.
 */
export function ageInYears(birthDate: string | Date | null | undefined, today: Date = new Date()): number | null {
  if (!birthDate) return null;
  // Birth dates are stored at noon UTC: read the calendar day in UTC so no timezone shifts it.
  const born = new Date(birthDate);
  if (Number.isNaN(born.getTime())) return null;
  let age = today.getUTCFullYear() - born.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < born.getUTCMonth() ||
    (today.getUTCMonth() === born.getUTCMonth() && today.getUTCDate() < born.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export function ageLabel(age: number | null): string {
  if (age === null) return '';
  return age === 1 ? '1 año' : `${age} años`;
}

/**
 * The line under the name (FR .1): *Le dicen “Anita” · 9 años*, with only the parts the viewer has: the
 * preferred name is for every row, the age for rows that read the full birth date.
 */
export function identityLine(student: Pick<StudentProfile, 'preferredName' | 'birthDate' | 'sections'>, today: Date = new Date()): string {
  const preferred = student.preferredName?.trim();
  const age = student.sections.birthDate === 'full' ? ageLabel(ageInYears(student.birthDate, today)) : '';
  return [preferred ? `Le dicen “${preferred}”` : '', age].filter(Boolean).join(' · ');
}

/** The breadcrumb crumb that leads back to where the viewer came from. */
export function viewerCrumb(viewer: StudentViewer | undefined, groupName?: string | null): { label: string; link: string } {
  switch (viewer) {
    case 'teacher':
      return { label: groupName ? `Mis grupos · ${groupName}` : 'Mis grupos', link: '/groups' };
    case 'guardian':
      return { label: 'Mis hijos', link: '/parent/portal' };
    case 'self':
      return { label: 'Mi perfil', link: '/profile' };
    default:
      return { label: 'Alumnos', link: '/students' };
  }
}

/** The line under the photo (design notes): what the viewer may do with it. */
export function photoCaption(
  viewer: StudentViewer | undefined,
  consentLabel: string | null,
): string {
  switch (viewer) {
    case 'admin':
    case 'staff':
      return consentLabel ?? 'Foto oficial';
    case 'guardian':
      return 'Puedes proponer otra';
    case 'self':
      return 'Foto oficial de la escuela';
    default:
      return 'Foto oficial';
  }
}

/** The label of the photo button: editors change the photo, guardians propose another; nobody else has one. */
export function photoActionLabel(sections: Pick<StudentSections, 'photo' | 'photoProposal'>): string | null {
  if (sections.photo === 'edit') return 'Cambiar foto';
  if (sections.photoProposal === 'propose') return 'Proponer otra foto';
  return null;
}

export interface StatView {
  key: 'average' | 'attendance' | 'pending' | 'habits';
  label: string;
  value: string;
  note: string;
}

const NONE = '—';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const HABIT_LABELS = { SATISFACTORY: 'Satisfactorio', REGULAR: 'Regular', ATTENTION: 'Requiere atención' } as const;

/** "mar 17 nov" / "Tue Nov 17", the day a work falls due. */
export function dueDay(iso: string, formats: LanguageFormats): string {
  return formats.weekdayDate(iso, { timeZone: 'UTC' }).replace(/,/g, '');
}

/**
 * The four stat cards from the summary (FR .3). A stat the row can't read shows "—" with a short
 * note; so does one without data yet. A teacher's cards say they cover their own course(s).
 */
export function statCards(summary: StudentSummary | null | undefined, formats: LanguageFormats): StatView[] {
  const own = summary?.scope === 'own';
  const courseNames = [...new Set((summary?.courses ?? []).map((c) => c.subjectName))];
  const period = summary?.period?.name ?? null;
  const unavailable = 'No disponible para tu rol';
  const loading = '';

  const average = ((): StatView => {
    const label = own ? (courseNames.length === 1 ? `Promedio en ${courseNames[0]}` : 'Promedio en tus cursos') : 'Promedio general';
    if (!summary) return { key: 'average', label, value: NONE, note: loading };
    if (!summary.average) return { key: 'average', label, value: NONE, note: unavailable };
    const { value, max } = summary.average;
    if (value === null) return { key: 'average', label, value: NONE, note: period ? 'Sin notas publicadas' : 'Sin periodo en curso' };
    const courses = summary.courses.length;
    const where = own ? 'Tu curso' : plural(courses, 'curso', 'cursos');
    return {
      key: 'average',
      label,
      value: max ? `${oneDecimal(formats, value)} / ${formats.number(max)}` : oneDecimal(formats, value),
      note: [own ? where : period, own ? period : where].filter(Boolean).join(' · '),
    };
  })();

  const attendance = ((): StatView => {
    const label = own ? 'Asistencia en tus clases' : 'Asistencia';
    if (!summary) return { key: 'attendance', label, value: NONE, note: loading };
    if (!summary.attendance) return { key: 'attendance', label, value: NONE, note: unavailable };
    const { rate, absences, late } = summary.attendance;
    if (rate === null) return { key: 'attendance', label, value: NONE, note: 'Sin registros todavía' };
    const note = own
      ? plural(late, 'tardanza', 'tardanzas')
      : `${plural(absences, 'ausencia', 'ausencias')} sin justificar`;
    return { key: 'attendance', label, value: formats.percent(rate, { maxFractionDigits: 0 }), note };
  })();

  const pending = ((): StatView => {
    const label = 'Tareas pendientes';
    if (!summary) return { key: 'pending', label, value: NONE, note: loading };
    if (!summary.pending) return { key: 'pending', label, value: NONE, note: unavailable };
    const { total, overdue, nextDueAt } = summary.pending;
    const parts: string[] = [];
    if (nextDueAt) parts.push(`${own ? 'Vence' : 'La próxima vence'} ${dueDay(nextDueAt, formats)}`);
    if (overdue) parts.push(plural(overdue, 'vencida', 'vencidas'));
    return { key: 'pending', label, value: String(total), note: parts.join(' · ') || 'Nada por entregar' };
  })();

  const habits = ((): StatView => {
    const label = summary?.habits?.own ? 'Hábitos (tu evaluación)' : 'Hábitos y actitudes';
    if (!summary) return { key: 'habits', label, value: NONE, note: loading };
    if (!summary.habits) return { key: 'habits', label, value: NONE, note: summary.scope === 'none' ? unavailable : 'Sin evaluación publicada' };
    const { level, own: ownMarks } = summary.habits;
    if (!level) return { key: 'habits', label, value: NONE, note: ownMarks ? 'No has evaluado este corte' : 'Sin evaluación publicada' };
    return {
      key: 'habits',
      label,
      value: HABIT_LABELS[level],
      note: ownMarks ? `Último corte${period ? ` · ${period}` : ''}` : 'Promedio de docentes',
    };
  })();

  return [average, attendance, pending, habits];
}
