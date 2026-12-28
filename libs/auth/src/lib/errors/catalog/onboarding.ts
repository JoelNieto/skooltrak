import type { ErrorNamespace } from './types';

/** Organization invitations and the first school (IAM-001). */
export const ONBOARDING_ERRORS = {
  tooManyAttempts: { es: 'Demasiados intentos. Intenta de nuevo más tarde.', en: 'Too many attempts. Try again later.' },
  emailHasAccount: { es: 'Este correo ya tiene una cuenta', en: 'This email already has an account' },
  noAdminRole: {
    es: 'La organización no tiene un rol de administrador',
    en: "The organization doesn't have an administrator role",
  },
  firstSchoolAdminOnly: {
    es: 'Solo el administrador de la organización puede crear su primera escuela',
    en: 'Only the organization administrator can create its first school',
  },
  organizationHasSchools: { es: 'La organización ya tiene escuelas', en: 'The organization already has schools' },
  invitationLinkInvalid: { es: 'Este enlace ya no es válido', en: 'This link is no longer valid' },
  invitationExpired: { es: 'Esta invitación venció', en: 'This invitation has expired' },
  invitationAccepted: { es: 'Ya aceptaste esta invitación', en: 'You have already accepted this invitation' },
} satisfies ErrorNamespace;
