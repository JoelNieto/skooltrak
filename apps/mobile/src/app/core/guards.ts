import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AccountDeletion } from './account-deletion';
import { MobileAccess } from './mobile-access';
import { MySchools } from './my-schools';
import { Session } from './session';

/** The screen that fits a session: sign-in, the family app, or the web-only screen. */
export function landingPath(session: Session): string {
  if (session.status() !== 'signed-in') {
    return '/sign-in';
  }
  return pathFor(session.access());
}

function pathFor(access: MobileAccess | null): string {
  if (!access) {
    return '/sign-in';
  }
  return access === 'family' ? '/home' : '/web-only';
}

/**
 * Waits for the stored session to be checked (the splash), then lets `allow` decide. When it says
 * no, the user goes to the screen that fits their session instead.
 */
function sessionGuard(allow: (session: Session) => boolean): CanActivateFn {
  return async (): Promise<boolean | UrlTree> => {
    const session = inject(Session);
    const router = inject(Router);
    await session.ready();
    return allow(session) || router.createUrlTree([landingPath(session)]);
  };
}

/** `''`: always redirects to the screen that fits the session. */
export const landingGuard = sessionGuard(() => false);

/** Sign-in is only for signed-out users. */
export const signedOutGuard = sessionGuard((s) => s.status() !== 'signed-in');

/** The family app: guardians who finished onboarding only (FR-MOB-001.8, BR-MOB-001.4). */
export const familyGuard = sessionGuard((s) => s.status() === 'signed-in' && s.access() === 'family');

/** The web-only screen: signed-in users without a mobile experience. */
export const webOnlyGuard = sessionGuard(
  (s) => s.status() === 'signed-in' && s.access() !== null && s.access() !== 'family',
);

/**
 * MOB-001-S02: the family screens need an active school. The only school, or the remembered one,
 * opens directly; otherwise the guardian chooses in the picker (FR-MOB-001.6).
 */
export const activeSchoolGuard: CanActivateFn = async (): Promise<boolean | UrlTree> => {
  const schools = inject(MySchools);
  const router = inject(Router);
  return (await schools.restore()) || router.createUrlTree(['/schools']);
};

/**
 * MOB-001-S04 (BR-MOB-001.9): with a deletion request pending, the guardian first chooses to keep
 * the account or to sign out, on *Conservar mi cuenta*.
 */
export const noPendingDeletionGuard: CanActivateFn = async (): Promise<boolean | UrlTree> => {
  const deletion = inject(AccountDeletion);
  const router = inject(Router);
  return !(await deletion.pending()) || router.createUrlTree(['/keep-account']);
};
