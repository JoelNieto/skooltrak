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
}

/** How many data groups are hidden or reduced for the caller. */
export function hiddenTeacherSectionCount(sections: TeacherSections | null | undefined): number {
  if (!sections) return 0;
  return [sections.private !== 'full', !sections.workEmail, sections.courses !== 'all'].filter(Boolean).length;
}
