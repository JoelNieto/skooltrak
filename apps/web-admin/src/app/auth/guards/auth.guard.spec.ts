import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom, isObservable, Observable } from 'rxjs';
import Auth, { isPlatformAdmin } from '../auth';
import { authGuard } from './auth.guard';

function setup(state: { ready: boolean; authenticated: boolean; platformAdmin: boolean }) {
  const ready = signal(state.ready);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: Auth,
        useValue: {
          isUserReady: ready,
          isAuthenticated: () => state.authenticated,
          isPlatformAdmin: () => state.platformAdmin,
        },
      },
    ],
  });
  const result = TestBed.runInInjectionContext(() =>
    authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  ) as Observable<boolean | UrlTree>;
  return { result, ready };
}

describe('authGuard (IAM-001 BR .2)', () => {
  it('lets a signed-in platform admin in', async () => {
    const { result } = setup({ ready: true, authenticated: true, platformAdmin: true });
    expect(isObservable(result)).toBe(true);
    await expect(firstValueFrom(result)).resolves.toBe(true);
  });

  it('sends anyone else to /login @FR-IAM-001.17', async () => {
    const { result } = setup({ ready: true, authenticated: true, platformAdmin: false });
    const tree = (await firstValueFrom(result)) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/login');
  });

  it('waits for /auth/me before deciding', async () => {
    const { result, ready } = setup({ ready: false, authenticated: true, platformAdmin: true });
    let decided: boolean | UrlTree | undefined;
    result.subscribe((v) => (decided = v));
    TestBed.tick();
    expect(decided).toBeUndefined();
    ready.set(true);
    TestBed.tick();
    expect(decided).toBe(true);
  });
});

describe('isPlatformAdmin', () => {
  it('is true only for SYSADMIN', () => {
    expect(isPlatformAdmin({ role: { name: 'SYSADMIN' } })).toBe(true);
    expect(isPlatformAdmin({ role: { name: 'ORG_ADMIN' } })).toBe(false);
    expect(isPlatformAdmin({ role: null })).toBe(false);
    expect(isPlatformAdmin(null)).toBe(false);
  });
});
