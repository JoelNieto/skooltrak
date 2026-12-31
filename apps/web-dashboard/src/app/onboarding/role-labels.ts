import type { AreaT } from '../core/i18n/i18n';
import type { onboardingEs } from './i18n/onboarding.es';

const ROLE_KEYS = {
  ORG_ADMIN: 'role.orgAdmin',
  TEACHER: 'role.teacher',
  STUDENT: 'role.student',
  PARENT: 'role.parent',
} as const;

/** A role's name in the language on screen; an unknown one is shown as it is. */
export function roleLabel(t: AreaT<typeof onboardingEs>, role: string): string {
  return Object.prototype.hasOwnProperty.call(ROLE_KEYS, role) ? t(ROLE_KEYS[role as keyof typeof ROLE_KEYS]) : role;
}
