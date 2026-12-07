import { Perm } from '@/auth';
import type { AuthUserContext } from '@/auth';

/**
 * Who a caller is to a teacher, and what that caller's row of the teacher matrix may read
 * (PPL-001 §2, FR .3 / .5, BR .1 / .3). The server decides here; the UI renders from `sections`.
 */
export type TeacherRow = 'admin' | 'self' | 'colleague' | 'family';

/** The `sections` capability map returned with a teacher profile. */
export interface TeacherSections {
  /** `edit` = may upload, replace and remove the photo: the teacher, admins and `MANAGE_PROFILE_PHOTOS` holders. */
  photo: 'edit' | 'view';
  /** Document, birth date, address, phone, personal email. */
  private: 'full' | 'none';
  /** The institutional email (`user.email`). */
  workEmail: boolean;
  /** `family` = only the courses, subjects and groups linked to the caller's children (or the caller). */
  courses: 'all' | 'family';
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);
const FAMILY_ROLES = new Set(['PARENT', 'STUDENT']);

/**
 * The sections of a row. A colleague reads private details only with `VIEW_STAFF_PRIVATE`. The
 * colleague's birthday opt-in has no field yet (PPL-003), so colleagues get no birth date at all.
 */
export function teacherSectionsFor(row: TeacherRow, permissions: readonly string[] = []): TeacherSections {
  switch (row) {
    case 'admin':
    case 'self':
      return { photo: 'edit', private: 'full', workEmail: true, courses: 'all' };
    case 'colleague':
      return {
        photo: permissions.includes(Perm.MANAGE_PROFILE_PHOTOS) ? 'edit' : 'view',
        private: permissions.includes(Perm.VIEW_STAFF_PRIVATE) ? 'full' : 'none',
        workEmail: true,
        courses: 'all',
      };
    case 'family':
      return { photo: 'view', private: 'none', workEmail: false, courses: 'family' };
  }
}

/** The teacher facts the row is decided from. */
export interface TeacherAccessFacts {
  organizationId: string;
  userId: string | null;
}

/**
 * The first row of the matrix that matches, or `null` for another organization. A `family` result is
 * a candidate: it still needs the relationship check (BR .3).
 */
export function matchTeacherRow(user: AuthUserContext, teacher: TeacherAccessFacts): TeacherRow | null {
  if (!user.organizationId || teacher.organizationId !== user.organizationId) return null;
  const role = user.role?.toUpperCase() ?? '';
  if (ADMIN_ROLES.has(role)) return 'admin';
  if (teacher.userId && teacher.userId === user.userId) return 'self';
  if (FAMILY_ROLES.has(role)) return 'family';
  return 'colleague';
}

/** Writable columns a caller may not read in full; `update` drops them so a form can't blank them. */
export const TEACHER_PRIVATE_FIELDS = ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail'] as const;

export function unreadableTeacherFields(sections: TeacherSections): string[] {
  return sections.private === 'full' ? [] : [...TEACHER_PRIVATE_FIELDS];
}
