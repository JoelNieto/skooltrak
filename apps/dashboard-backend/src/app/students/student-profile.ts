import { Perm } from '@/auth';
import type { AuthUserContext } from '@/auth';

/**
 * Who a caller is to a student, and what that caller's row of the student matrix may read
 * (PPL-001 §2, FR .1 / .5). The server decides here; the UI renders from `sections`.
 */
export type StudentRow = 'admin' | 'staff' | 'teacher' | 'guardian' | 'self';

/** The `sections` capability map returned with a student profile. */
export interface StudentSections {
  /** `edit` = may upload, replace and remove the official photo (`MANAGE_PROFILE_PHOTOS`). */
  photo: 'edit' | 'view';
  /** Image consent (PPL-001 FR .10): `edit` = may record it, `view` = admin/guardian/photo manager read the status, `none` = hidden. */
  photoConsent: 'edit' | 'view' | 'none';
  /** Photo proposals (PPL-001 FR .11): `propose` = the guardian may propose a photo for their child. */
  photoProposal: 'propose' | 'none';
  documentId: 'full' | 'masked' | 'none';
  birthDate: 'full' | 'dayMonth' | 'none';
  /** The student's own phone and login email. */
  contact: 'full' | 'none';
  /**
   * The household: family address, home phone and the siblings the caller may open (PPL-002 FR .9). `edit` = admins
   * write the household; `view` follows `contact === 'full'` (PPL-001 matrix, "Family address and phones").
   */
  household: 'edit' | 'view' | 'none';
  guardianContact: 'full' | 'names';
  emergencyContacts: 'full' | 'none';
  /** `alerts` = only the classroom alerts (health items with *Mostrar en el aula*) and whether a plan exists (PPL-002 BR .7). */
  health: 'full' | 'alerts' | 'none';
  /** `own` = only the courses the caller teaches. */
  grades: 'all' | 'own' | 'none';
  enrollmentCode: boolean;
  /** Learning supports (PPL-002 FR .12): `edit` = admins write them, `view` = teachers and guardians read them, `none` = hidden. */
  supports: 'edit' | 'view' | 'none';
  /** The profile activity log card (admins only, PPL-001 FR .6). */
  activity: boolean;
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);
/** Roles with their own row; any other role reaches the `staff` row through MANAGE_STUDENTS. */
const FIXED_ROLES = new Set(['TEACHER', 'STUDENT', 'PARENT']);

/**
 * The matrix. `staff` and `teacher` get the reduced value wherever the full one needs a permission
 * (`VIEW_STUDENT_CONTACT`, `VIEW_STUDENT_HEALTH`); `sectionsFor` upgrades it when the caller holds it.
 */
const SECTIONS: Record<StudentRow, StudentSections> = {
  admin: {
    photo: 'edit',
    photoConsent: 'edit',
    photoProposal: 'none',
    documentId: 'full',
    birthDate: 'full',
    contact: 'full',
    household: 'edit',
    guardianContact: 'full',
    emergencyContacts: 'full',
    health: 'full',
    grades: 'all',
    supports: 'edit',
    enrollmentCode: true,
    activity: true,
  },
  staff: {
    photo: 'view',
    photoConsent: 'edit',
    photoProposal: 'none',
    documentId: 'full',
    birthDate: 'full',
    contact: 'full',
    household: 'view',
    guardianContact: 'names',
    emergencyContacts: 'full',
    health: 'alerts',
    grades: 'none',
    supports: 'none',
    enrollmentCode: false,
    activity: false,
  },
  teacher: {
    photo: 'view',
    photoConsent: 'none',
    photoProposal: 'none',
    documentId: 'none',
    birthDate: 'dayMonth',
    contact: 'none',
    household: 'none',
    guardianContact: 'names',
    emergencyContacts: 'full',
    health: 'alerts',
    grades: 'own',
    supports: 'view',
    enrollmentCode: false,
    activity: false,
  },
  guardian: {
    photo: 'view',
    photoConsent: 'view',
    photoProposal: 'propose',
    documentId: 'full',
    birthDate: 'full',
    contact: 'full',
    household: 'view',
    guardianContact: 'full',
    emergencyContacts: 'full',
    health: 'full',
    grades: 'all',
    supports: 'view',
    enrollmentCode: false,
    activity: false,
  },
  self: {
    photo: 'view',
    photoConsent: 'none',
    photoProposal: 'none',
    documentId: 'masked',
    birthDate: 'full',
    contact: 'full',
    household: 'view',
    guardianContact: 'names',
    emergencyContacts: 'none',
    health: 'alerts',
    grades: 'all',
    supports: 'none',
    enrollmentCode: false,
    activity: false,
  },
};

/**
 * The sections of a row. A homeroom teacher sees every course's grades, like `studentCoursesScope`.
 * `staff` and `teacher` read the full health record and guardians' contact details when the caller
 * holds `VIEW_STUDENT_HEALTH` / `VIEW_STUDENT_CONTACT` (a custom role such as "Docente + Enfermería").
 */
export function sectionsFor(row: StudentRow, homeroom = false, permissions: readonly string[] = []): StudentSections {
  const sections = { ...SECTIONS[row] };
  if (row === 'teacher' && homeroom) sections.grades = 'all';
  if (row === 'staff' || row === 'teacher') {
    if (permissions.includes(Perm.VIEW_STUDENT_HEALTH)) sections.health = 'full';
    if (permissions.includes(Perm.VIEW_STUDENT_CONTACT)) sections.guardianContact = 'full';
    if (permissions.includes(Perm.MANAGE_PROFILE_PHOTOS)) {
      sections.photo = 'edit';
      // Photo managers read the consent status (they see an unconsented photo); recording needs MANAGE_STUDENTS.
      if (sections.photoConsent === 'none') sections.photoConsent = 'view';
    }
    if (permissions.includes(Perm.MANAGE_STUDENTS)) sections.photoConsent = 'edit';
  }
  return sections;
}

/**
 * The sensitive sections this read returns in full, for the access log (FR .6, BR .4). Guardians and
 * the student read their own record, which is not logged.
 */
export function loggedSections(row: StudentRow, sections: StudentSections): string[] {
  if (row === 'guardian' || row === 'self') return [];
  const logged: string[] = [];
  if (sections.health === 'full') logged.push('health');
  if (sections.guardianContact === 'full') logged.push('guardianContact');
  return logged;
}

/** The student facts the row is decided from. */
export interface StudentAccessFacts {
  organizationId: string;
  userId: string | null;
  /** The caller's parent links to this student (empty when none). */
  parents: unknown[];
}

/**
 * The first row of the matrix that matches, or `null`. A `teacher` result is a candidate: it still
 * needs the relationship check (teaches an active course, or homeroom).
 */
export function matchRow(user: AuthUserContext, student: StudentAccessFacts): StudentRow | null {
  const role = user.role?.toUpperCase() ?? '';
  const sameOrg = student.organizationId === user.organizationId;
  if (ADMIN_ROLES.has(role) && sameOrg) return 'admin';
  if (student.parents.length) return 'guardian';
  if (student.userId === user.userId) return 'self';
  if (sameOrg && !FIXED_ROLES.has(role) && !ADMIN_ROLES.has(role) && user.permissions?.includes(Perm.MANAGE_STUDENTS)) {
    return 'staff';
  }
  // A teacher by role, or any other role without MANAGE_STUDENTS (e.g. "Docente + Enfermería"): the
  // service then checks the relationship (a Teacher record that teaches the student, BR .2).
  if (sameOrg && !ADMIN_ROLES.has(role) && role !== 'STUDENT' && role !== 'PARENT') return 'teacher';
  return null;
}

/** `8-123-4545` becomes `8-•••-••45`: the first segment and the last two characters stay. */
export function maskDocumentId(documentId: string): string {
  const dash = documentId.indexOf('-');
  const head = dash >= 0 ? dash : 1;
  if (documentId.length <= head + 2) return '•'.repeat(documentId.length);
  const middle = documentId.slice(head, -2).replace(/[^-]/g, '•');
  return `${documentId.slice(0, head)}${middle}${documentId.slice(-2)}`;
}

/** Day and month of a birth date stored at noon UTC (`TransformDateToNoon`); never the year. */
export function birthDayMonth(birthDate: Date | string): { day: number; month: number } {
  const date = new Date(birthDate);
  return { day: date.getUTCDate(), month: date.getUTCMonth() + 1 };
}

/** Writable columns a caller may not read in full; `update` drops them so a form can't blank them. Health is its own record (`PUT :id/health`). */
export function unreadableFields(sections: StudentSections): string[] {
  const fields: string[] = [];
  if (sections.documentId !== 'full') fields.push('documentId');
  if (sections.birthDate !== 'full') fields.push('birthDate');
  if (sections.contact !== 'full') fields.push('phone');
  return fields;
}
