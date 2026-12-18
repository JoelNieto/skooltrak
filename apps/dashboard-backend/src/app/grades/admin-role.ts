import { AuthUserContext } from '@/auth';

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/** Org admins, admins and sysadmins: the staff who may change grades of any course of their organization. */
export function isAdminUser(user: AuthUserContext | undefined): boolean {
  return ADMIN_ROLES.has(user?.role?.toUpperCase() ?? '');
}
