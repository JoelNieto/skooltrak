import { LanguageFormats } from '@/shared';
/**
 * The `sections` map `GET /api/v1/teachers/:id` returns (PPL-001 FR .5). The server decides what each
 * caller may see; the page renders from it. Typed here because the generated client types this
 * response as `void`.
 */
export interface TeacherSections {
  /** `edit` = may upload, replace and remove the photo (the teacher, admins and photo managers). */
  photo: 'edit' | 'view';
  /** Document, birth date, address, phone, personal email and the birthday switch (`private` in the payload). */
  private: 'full' | 'none';
  /** `dayMonth` = a colleague whose teacher shares it gets `birthday: { day, month }`; `full` = the whole date in `private`. */
  birthday: 'full' | 'dayMonth' | 'none';
  /** The institutional email. */
  workEmail: boolean;
  /** `family` = only the courses, subjects and groups of the caller's children. */
  courses: 'all' | 'family';
  /** `full` = every field the caller can read; `self` = the teacher's own editable fields; `none` = read-only. */
  edit: 'full' | 'self' | 'none';
  /** The load stats row (PPL-003-S05): admins, the teacher themself and `MANAGE_TEACHERS` holders. */
  stats: boolean;
}

/**
 * The fields a teacher edits on their own profile (`self` mode, BR-PPL-003.2); the server drops anything else.
 * `education` has its own endpoint (`PUT /teachers/:id/education`).
 */
export const TEACHER_SELF_FIELDS = [
  'title',
  'bio',
  'education',
  'teacherSince',
  'officeHours',
  'acceptsParentMessages',
  'address',
  'phoneNumber',
  'personalEmail',
  'shareBirthday',
] as const;

/** The part of `TEACHER_SELF_FIELDS` stored in the private record: saved with `PUT /teachers/:id/private`. */
export const TEACHER_SELF_PRIVATE_FIELDS = ['address', 'phoneNumber', 'personalEmail', 'shareBirthday'] as const;

/** A teacher's private record as `GET /teachers/:id` and `GET /teachers/:id/private` return it. */
export interface TeacherPrivate {
  documentId: string;
  birthDate: string;
  address: string;
  phoneNumber: string;
  personalEmail: string;
  shareBirthday: boolean;
}

/** *"14 de marzo"* for the birthday a colleague may see (day and month, never the year). */
export function formatBirthday(birthday: { day: number; month: number } | null | undefined, formats: LanguageFormats): string {
  if (!birthday) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  // A leap year, so that 29 February exists.
  return formats.longDayMonth(`2024-${two(birthday.month)}-${two(birthday.day)}`);
}

/** Whether the form field is editable in this mode: all of them in `full`, only the teacher's own in `self`. */
export function isTeacherFieldEditable(field: string, edit: TeacherSections['edit'] | undefined): boolean {
  if (edit === 'full') return true;
  return edit === 'self' && (TEACHER_SELF_FIELDS as readonly string[]).includes(field);
}

/** Whether the caller may edit anything on this profile (their own fields or all of them). */
export function canEditTeacher(sections: TeacherSections | null | undefined): boolean {
  return !!sections && sections.edit !== 'none';
}

/** How many data groups are hidden or reduced for the caller. */
export function hiddenTeacherSectionCount(sections: TeacherSections | null | undefined): number {
  if (!sections) return 0;
  return [sections.private !== 'full', !sections.workEmail, sections.courses !== 'all'].filter(Boolean).length;
}
