import { TeacherSections } from './teacher-sections';

/** Who the caller is to this teacher; the server decides it (PPL-003-S02), the page only reads it. */
export type TeacherViewer = 'admin' | 'self' | 'colleague' | 'family';

/** A header button the server sent; the first one is the primary. */
export interface TeacherAction {
  id: 'edit' | 'edit-own' | 'message' | 'preview-family';
  label: string;
  link: string;
}

/** One line of *Cursos y grupos* (`courseRows`): a course taken by one group. */
export interface TeacherCourseRow {
  courseId: string;
  subject: string;
  groupId: string | null;
  groupName: string | null;
  /** `null` for family, who see no class sizes. */
  studentCount: number | null;
  /** `MONDAY` … `SUNDAY`, Monday first. */
  days: string[];
  /** Family only: first names of the caller's children in this row. */
  childNames: string[];
}

/** One line of *Formación*. */
export interface TeacherEducationRow {
  id: string;
  degree: string;
  institution?: string | null;
  year?: number | null;
}

/** `GET /api/v1/teachers/:id`, the parts the layout reads. Typed here because the generated client types it as `void`. */
export interface TeacherProfile {
  id: string;
  name: string;
  fullName: string;
  initials: string;
  gender?: string;
  /** *Prof.*, *Lic.*, *Mgtr.*, *Dr.* or *Dra.*: shown before the name. */
  title?: string | null;
  bio?: string;
  /** Admins, the teacher and colleagues only; never in a family's payload. */
  employeeCode?: string | null;
  education?: TeacherEducationRow[];
  teacherSince?: number | null;
  hiredAt?: string | null;
  officeHours?: string | null;
  acceptsParentMessages?: boolean;
  hasPhoto?: boolean;
  user?: { color?: string | null; email?: string; emailVerified?: boolean } | null;
  private?: {
    documentId?: string;
    birthDate?: string;
    address?: string;
    phoneNumber?: string;
    personalEmail?: string;
  } | null;
  birthday?: { day: number; month: number } | null;
  subjects?: { id: string; name: string }[];
  classGroups?: { id: string; name: string; studentCount: number | null }[];
  courseRows?: TeacherCourseRow[];
  actions?: TeacherAction[];
  roleSummary?: { name: string; custom: boolean; extraPermissions: string[] } | null;
  viewer?: TeacherViewer;
  /** *Ver como familia*: a preview has no guardian, so no courses; the page shows a sample note instead. */
  coursesSample?: boolean;
  sections: TeacherSections;
}

/** `GET /api/v1/teachers/:id/summary` (PPL-003-S05); a stat the server can't compute is `null`. */
export interface TeacherSummary {
  weeklyHours: number | null;
  courses: number;
  homeroom: boolean;
  students: number | null;
  toGrade: number | null;
}

export interface TeacherStatView {
  key: 'hours' | 'courses' | 'students' | 'toGrade';
  label: string;
  value: string;
  note: string;
}

const NONE = '—';

/**
 * The four load cards (PPL-003-S05 FR .3). `summary` is `undefined` while it loads or failed: the cards keep their
 * place and read "—". A `null` stat reads "—" too.
 */
export function teacherStatCards(summary: TeacherSummary | null | undefined): TeacherStatView[] {
  const value = (n: number | null | undefined) => (n === null || n === undefined ? NONE : String(n));
  return [
    { key: 'hours', label: 'Horas semanales', value: value(summary?.weeklyHours), note: '' },
    { key: 'courses', label: 'Cursos', value: value(summary?.courses), note: summary?.homeroom ? 'Más un grupo consejero' : '' },
    { key: 'students', label: 'Estudiantes', value: value(summary?.students), note: 'En todos sus cursos' },
    { key: 'toGrade', label: 'Por calificar', value: value(summary?.toGrade), note: 'Entregas pendientes' },
  ];
}

const DAY_SHORT: Record<string, string> = {
  MONDAY: 'lun',
  TUESDAY: 'mar',
  WEDNESDAY: 'mié',
  THURSDAY: 'jue',
  FRIDAY: 'vie',
  SATURDAY: 'sáb',
  SUNDAY: 'dom',
};

/** *"lun, mié, vie"*. */
export function daysText(days: readonly string[]): string {
  return days.map((d) => DAY_SHORT[d] ?? '').filter(Boolean).join(', ');
}

/** *"A"*, *"A y B"*, *"A, B y C"*. */
export function listText(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** The name without the gaps an empty middle name leaves. */
export function plainName(teacher: Pick<TeacherProfile, 'fullName' | 'name'>): string {
  return (teacher.fullName || teacher.name || '').replace(/\s+/g, ' ').trim();
}

/** The name as the H1 shows it (FR .1): *"{title} {full name}"*, without the title when there is none. */
export function displayName(teacher: Pick<TeacherProfile, 'fullName' | 'name' | 'title'>): string {
  return [teacher.title?.trim(), plainName(teacher)].filter(Boolean).join(' ');
}

/** *"Licenciatura en Matemáticas, 2015"*; the year is left out when unknown. */
export function educationTitle(row: Pick<TeacherEducationRow, 'degree' | 'year'>): string {
  return row.year ? `${row.degree}, ${row.year}` : row.degree;
}

/** *"Docente de Matemáticas y Física · Enseña desde 2010"*; each part is left out when empty. */
export function teacherSubline(teacher: Pick<TeacherProfile, 'subjects' | 'teacherSince'>): string {
  const subjects = (teacher.subjects ?? []).map((s) => s.name);
  return [subjects.length ? `Docente de ${listText(subjects)}` : '', teacher.teacherSince ? `Enseña desde ${teacher.teacherSince}` : '']
    .filter(Boolean)
    .join(' · ');
}

/** *"Consejera de 7° A"* / *"Consejero de 7° A"*. */
export function homeroomChip(gender: string | undefined, groupName: string): string {
  return `${gender === 'FEMALE' ? 'Consejera' : 'Consejero'} de ${groupName}`;
}

/** The line under the photo: what the viewer may do with it. */
export function photoCaption(viewer: TeacherViewer | undefined): string {
  switch (viewer) {
    case 'admin':
      return 'La gestiona la docente · Puedes retirarla';
    case 'self':
      return 'Visible para toda la escuela';
    default:
      return 'Foto de perfil';
  }
}

/** The breadcrumb's second step, by who is looking. */
export function viewerCrumb(viewer: TeacherViewer | undefined): { label: string; link: string } {
  if (viewer === 'self') return { label: 'Mi perfil', link: '/profile' };
  return { label: 'Docentes', link: '/teachers' };
}

/** The title of a course row: *"Matemáticas · 7° A"*. */
export function courseTitle(row: Pick<TeacherCourseRow, 'subject' | 'groupName'>): string {
  return row.groupName ? `${row.subject} · ${row.groupName}` : row.subject;
}

/** *"24 estudiantes · lun, mié, vie"*; for family *"Curso de Valeria · lun, mié"*. */
export function courseMeta(row: TeacherCourseRow): string {
  const days = daysText(row.days);
  const first = row.childNames.length
    ? `Curso de ${listText(row.childNames)}`
    : row.studentCount === null
      ? ''
      : `${row.studentCount} ${row.studentCount === 1 ? 'estudiante' : 'estudiantes'}`;
  return [first, days].filter(Boolean).join(' · ');
}

/** *"Grupo consejero · 24 estudiantes"*; no count when the server sent none. */
export function groupMeta(group: { studentCount: number | null }): string {
  if (group.studentCount === null || group.studentCount === undefined) return 'Grupo consejero';
  return `Grupo consejero · ${group.studentCount} ${group.studentCount === 1 ? 'estudiante' : 'estudiantes'}`;
}

/** The note under *Datos personales*, by what the caller reads of the private record. */
export function personalNote(viewer: TeacherViewer | undefined, sections: Pick<TeacherSections, 'private' | 'birthday'>): string {
  if (sections.private === 'full') {
    return viewer === 'self'
      ? 'Solo tú y RR. HH. ven estos datos.'
      : 'Solo RR. HH. (VIEW_STAFF_PRIVATE). Las lecturas quedan registradas.';
  }
  return sections.birthday === 'dayMonth' ? 'Los colegas solo ven el cumpleaños.' : '';
}

/** Whether *Datos personales* has anything to show the caller (absent for family). */
export function showsPersonalData(teacher: Pick<TeacherProfile, 'sections' | 'birthday'>): boolean {
  return teacher.sections.private === 'full' || (teacher.sections.birthday === 'dayMonth' && !!teacher.birthday);
}

/** *"Desde 7 feb 2021"*, or `—` without a hire date. */
export function hiredAtText(date: string | null | undefined): string {
  if (!date) return '—';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '—';
  const text = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(parsed)
    .replace(/\./g, '')
    .replace(/ de /g, ' ');
  return `Desde ${text}`;
}
