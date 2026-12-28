import type { ErrorNamespace } from './types';

/** Sign-in, permissions and organization scope. */
export const ACCESS_ERRORS = {
  notAuthenticated: { es: 'No autenticado', en: 'Not authenticated' },
  userNotFound: { es: 'Usuario no encontrado', en: 'User not found' },
  invalidToken: { es: 'Token no válido', en: 'Invalid token' },
  invalidSession: { es: 'Sesión no válida', en: 'Invalid session' },
  missingPermissions: {
    es: 'No tienes los permisos necesarios para realizar esta acción',
    en: "You don't have the permissions needed for this action",
  },
  missingRole: {
    es: 'No tienes el rol necesario para realizar esta acción',
    en: "You don't have the role needed for this action",
  },
  platformAdminsOnly: { es: 'Solo para administradores de la plataforma', en: 'For platform administrators only' },
  organizationRequired: { es: 'Se requiere una organización activa', en: 'An active organization is required' },
  organizationNotFound: { es: 'No se encontró una organización', en: 'No organization was found' },
  notOrganizationMember: { es: 'No perteneces a esta organización', en: "You don't belong to this organization" },
  schoolDenied: { es: 'La escuela no pertenece a tu organización', en: "The school doesn't belong to your organization" },
  schoolNotFound: { es: 'Escuela no encontrada', en: 'School not found' },
  groupDenied: { es: 'El grupo no pertenece a tu organización', en: "The group doesn't belong to your organization" },
  courseNotFound: { es: 'Curso no encontrado', en: 'Course not found' },
  globalRoleReassign: {
    es: 'Los roles globales predeterminados no se pueden reasignar a una organización',
    en: "Default global roles can't be reassigned to an organization",
  },
  globalRoleDelete: {
    es: 'Los roles globales predeterminados no se pueden eliminar',
    en: "Default global roles can't be deleted",
  },
} satisfies ErrorNamespace;
