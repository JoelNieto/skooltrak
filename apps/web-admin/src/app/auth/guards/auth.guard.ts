import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateChildFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import Auth from '../auth';

export const authGuard: CanActivateChildFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const isReady$ = toObservable(auth.isUserReady);

  return isReady$.pipe(
    filter((isReady) => isReady),
    map(() => {
      // Check the signal value directly after loading completes
      // to avoid race conditions with combineLatest
      // IAM-001 BR .2: platform admins only; Auth signs anyone else out.
      const isAuthenticated = auth.isAuthenticated() && auth.isPlatformAdmin();
      if (!isAuthenticated) {
        return router.createUrlTree(['/login']);
      }
      return true;
    }),
    take(1)
  );
};
