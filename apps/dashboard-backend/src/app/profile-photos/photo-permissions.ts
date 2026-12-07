import { Perm } from '@/auth';
import type { AuthUserContext } from '@/auth';

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/** Admins hold `MANAGE_PROFILE_PHOTOS` implicitly (like `PermissionsGuard`); anyone else needs the permission. */
export function canManagePhotos(user: AuthUserContext | undefined): boolean {
  if (!user?.userId) return false;
  return ADMIN_ROLES.has(user.role?.toUpperCase() ?? '') || !!user.permissions?.includes(Perm.MANAGE_PROFILE_PHOTOS);
}

/** Guardians and students never change an official photo in S03 (proposals come in S05). */
export function isFamilyRole(user: AuthUserContext | undefined): boolean {
  const role = user?.role?.toUpperCase();
  return role === 'PARENT' || role === 'STUDENT';
}

/** Roles that may record a student's image consent: admins, or `MANAGE_STUDENTS` holders (never a guardian or student). */
export function canRecordConsent(user: AuthUserContext | undefined): boolean {
  if (!user?.userId || isFamilyRole(user)) return false;
  return ADMIN_ROLES.has(user.role?.toUpperCase() ?? '') || !!user.permissions?.includes(Perm.MANAGE_STUDENTS);
}

/**
 * Who still gets a student's official photo when the consent is not *Autorizado* (BR .8): admins of the
 * organization, the student's guardians and the holders of `MANAGE_PROFILE_PHOTOS` (they manage the photo,
 * so they must see it to replace it). `row` is the caller's student-profile row (`matchRow`); everyone
 * else (teachers, other staff, the student) gets initials.
 */
export function seesUnconsentedPhoto(row: 'admin' | 'staff' | 'teacher' | 'guardian' | 'self', user: AuthUserContext): boolean {
  if (row === 'admin' || row === 'guardian') return true;
  return (row === 'staff' || row === 'teacher') && canManagePhotos(user);
}
