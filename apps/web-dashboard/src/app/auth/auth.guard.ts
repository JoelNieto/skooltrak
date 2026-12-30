import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, CanMatchFn, Router, UrlTree } from '@angular/router';
import Auth from './auth';
import { OnboardingStep } from './onboarding-step';

/** A member belongs to an organization and has a role in it: what the dashboard's role homes are for. */
function isMember(auth: Auth): boolean {
  const organizationId = (auth.user() as { organizationId?: string | null } | null)?.organizationId;
  return !!organizationId && !!auth.role() && auth.role() !== 'member';
}

/**
 * Where a signed-in person goes before they may use the dashboard; null when they may.
 * `onboardingCompletedGuard` and the `canMatch` guards both ask here, so they can't disagree.
 */
function onboardingUrlTree(auth: Auth, router: Router): UrlTree | null {
  const step = auth.onboardingStep();
  // Org admins mid school-setup still need the setup wizard.
  if (step === OnboardingStep.SCHOOL_SETUP) {
    return router.createUrlTree(['/onboarding/setup']);
  }
  if (isMember(auth)) {
    return null;
  }
  if (step === OnboardingStep.WAITING_APPROVAL) {
    return router.createUrlTree(['/onboarding/waiting-approval']);
  }
  return router.createUrlTree(['/onboarding/choose-path']);
}

/**
 * Redirects to /login when there is no session, or a session/token exists but `me` failed.
 *
 * Role/permission `canMatch` guards must use this instead of returning `false` for anonymous
 * users: `canMatch` runs before the parent's `canActivate: [authGuard]`, so if every `home`
 * child rejects the match the parent never matches either and the router falls through to `**`
 * (404) instead of reaching `authGuard`.
 */
function urlTreeIfMeMissing(auth: Auth, router: Router): UrlTree | null {
  if (!auth.isAuthenticated() || auth.user() == null) {
    return router.createUrlTree(['/login']);
  }
  return null;
}

/**
 * What a `canMatch` guard answers before looking at the role or permissions. Someone who isn't a
 * member is redirected, for the same reason as above: `onboardingCompletedGuard` would never run.
 * Null leaves a member to the role, so a route that doesn't match gives way to the next one.
 */
function urlTreeInsteadOfMatch(auth: Auth, router: Router): UrlTree | null {
  return urlTreeIfMeMissing(auth, router) ?? (isMember(auth) ? null : onboardingUrlTree(auth, router));
}

export const authGuard: CanActivateFn & CanActivateChildFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    return true;
  }
  return router.createUrlTree(['/login']);
};

export const teacherGuard: CanMatchFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.waitUntilReady();
  return urlTreeInsteadOfMatch(auth, router) ?? auth.role() === 'TEACHER';
};

export const adminGuard: CanMatchFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.waitUntilReady();
  return urlTreeInsteadOfMatch(auth, router) ?? (auth.role() === 'ADMIN' || auth.role() === 'ORG_ADMIN');
};

export const studentGuard: CanMatchFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.waitUntilReady();
  return urlTreeInsteadOfMatch(auth, router) ?? auth.role() === 'STUDENT';
};

/** COM-004: school office staff (Personal administrativo). */
export const staffGuard: CanMatchFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.waitUntilReady();
  return urlTreeInsteadOfMatch(auth, router) ?? auth.role() === 'STAFF';
};

export const parentGuard: CanMatchFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.waitUntilReady();
  return urlTreeInsteadOfMatch(auth, router) ?? auth.role() === 'PARENT';
};

/**
 * Factory that creates a CanActivate guard requiring at least one of
 * the given permission descriptiveIds (OR logic).
 */
export function permissionGuard(...permissions: string[]): CanActivateFn {
  return async () => {
    const auth = inject(Auth);
    const router = inject(Router);
    await auth.waitUntilReady();
    const missing = urlTreeIfMeMissing(auth, router);
    if (missing) {
      return missing;
    }

    if (permissions.some((p) => auth.hasPermission(p))) {
      return true;
    }

    return router.createUrlTree(['/home']);
  };
}

/**
 * Factory that creates a CanMatch guard requiring at least one of
 * the given permission descriptiveIds (OR logic).
 */
export function permissionMatchGuard(...permissions: string[]): CanMatchFn {
  return async () => {
    const auth = inject(Auth);
    const router = inject(Router);
    await auth.waitUntilReady();
    return urlTreeInsteadOfMatch(auth, router) ?? permissions.some((p) => auth.hasPermission(p));
  };
}

/**
 * Guard for the onboarding flow.
 * Requires authentication. Allows access to onboarding routes
 * for users who haven't completed onboarding yet.
 */
export const onboardingGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  // Wait for user data to be available
  await auth.waitUntilReady();
  const missing = urlTreeIfMeMissing(auth, router);
  if (missing) {
    return missing;
  }

  const step = auth.onboardingStep();

  // Only send fully-onboarded users (org + role) to the dashboard. A user with
  // an org but no role must stay in onboarding, otherwise /home matches no
  // role-gated child route and falls through to the 404 page.
  if (isMember(auth) && (step === OnboardingStep.COMPLETED || step == null || step === '')) {
    return router.createUrlTree(['/home']);
  }

  // Allow access to onboarding routes
  return true;
};

/**
 * Guard that ensures onboarding is completed before accessing the dashboard.
 * Redirects to the appropriate onboarding step if not completed.
 *
 * A user with no `organizationId` has NOT finished onboarding, regardless of `onboardingStep`.
 */
export const onboardingCompletedGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  // Wait for user data
  await auth.waitUntilReady();
  const missing = urlTreeIfMeMissing(auth, router);
  if (missing) {
    return missing;
  }

  return onboardingUrlTree(auth, router) ?? true;
};
