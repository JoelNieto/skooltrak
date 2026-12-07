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
