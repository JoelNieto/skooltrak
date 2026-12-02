/** The subset of `GET /api/v1/auth/me` the app uses. */
export interface MobileUser {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  onboardingStep?: string | null;
  role?: { name: string } | null;
}

/**
 * What the app may show a signed-in user (FR-MOB-001.8, BR-MOB-001.4):
 * - `family`: a guardian who finished onboarding — the only mobile experience in this release;
 * - `finish-setup`: no role yet, or onboarding not finished — "finish setting up on the web";
 * - `web-only`: any other role (admin, teacher, office staff, student) — "available on the web".
 * Neither of the last two ever loads school data.
 */
export type MobileAccess = 'family' | 'finish-setup' | 'web-only';

/** Onboarding steps that mean the account isn't set up yet (see libs/auth onboarding-step.ts). */
const UNFINISHED_STEPS = new Set(['choose-path', 'school-setup', 'waiting-approval']);

export function mobileAccessFor(user: MobileUser): MobileAccess {
  const role = user.role?.name ?? null;
  if (!role || (user.onboardingStep && UNFINISHED_STEPS.has(user.onboardingStep))) {
    return 'finish-setup';
  }
  return role === 'PARENT' ? 'family' : 'web-only';
}

export function displayNameOf(user: MobileUser): string {
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || user.displayName || user.email;
}
