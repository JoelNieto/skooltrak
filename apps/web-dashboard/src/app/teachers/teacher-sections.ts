/**
 * The `sections` map `GET /api/v1/teachers/:id` returns (PPL-001 FR .5). The server decides what each
 * caller may see; the page renders from it. Typed here because the generated client types this
 * response as `void`.
 */
export interface TeacherSections {
  /** `edit` = may upload, replace and remove the photo (the teacher, admins and photo managers). */
  photo: 'edit' | 'view';
  /** Document, birth date, address, phone and personal email. */
  private: 'full' | 'none';
  /** The institutional email. */
  workEmail: boolean;
  /** `family` = only the courses, subjects and groups of the caller's children. */
  courses: 'all' | 'family';
  /** `full` = every field the caller can read; `self` = the teacher's own editable fields; `none` = read-only. */
  edit: 'full' | 'self' | 'none';
}

/** The fields a teacher edits on their own profile (`self` mode); the server drops anything else. */
export const TEACHER_SELF_FIELDS = [
  'about',
  'teacherSince',
  'officeHours',
  'acceptsParentMessages',
  'address',
  'phoneNumber',
  'personalEmail',
] as const;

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
