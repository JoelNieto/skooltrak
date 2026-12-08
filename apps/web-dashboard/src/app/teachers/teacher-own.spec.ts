import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, UrlTree } from '@angular/router';
import { firstValueFrom, isObservable, Observable } from 'rxjs';
import { OWN_PREVIEW_ROUTE, OWN_PROFILE_ROUTE, ownEditRedirect, ownTeacherEditGuard } from './teacher-own';

/** PPL-003-S04: `/teachers/:id/edit` on one's own record opens `/profile/teacher`, whoever the caller is. */
describe('ownEditRedirect', () => {
  it("sends one's own record to the own form", () => {
    expect(ownEditRedirect('T1', 'T1')).toBe('/profile/teacher');
    expect(OWN_PROFILE_ROUTE).toBe('/profile/teacher');
    expect(OWN_PREVIEW_ROUTE).toBe('/profile/teacher/preview');
  });

  it("leaves another teacher's record alone", () => {
    expect(ownEditRedirect('T2', 'T1')).toBeNull();
  });

  it('leaves it alone for a caller with no teacher record, and without an id', () => {
    expect(ownEditRedirect('T1', null)).toBeNull();
    expect(ownEditRedirect('T1', undefined)).toBeNull();
    expect(ownEditRedirect(null, 'T1')).toBeNull();
    expect(ownEditRedirect('', '')).toBeNull();
  });
});

describe('ownTeacherEditGuard', () => {
  function run(id: string) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const route = { paramMap: { get: (key: string) => (key === 'id' ? id : null) } } as unknown as ActivatedRouteSnapshot;
    const result = runInInjectionContext(TestBed.inject(EnvironmentInjector), () => ownTeacherEditGuard(route, {} as never)) as Observable<boolean | UrlTree>;
    expect(isObservable(result)).toBe(true);
    return { result: firstValueFrom(result), http: TestBed.inject(HttpTestingController), router: TestBed.inject(Router) };
  }

  it('redirects an admin who is the teacher to /profile/teacher', async () => {
    const { result, http, router } = run('T1');
    http.expectOne('/api/v1/teachers/me').flush({ id: 'T1', sections: { edit: 'self' } });
    expect((await result).toString()).toBe(router.parseUrl('/profile/teacher').toString());
  });

  it("lets an admin open another teacher's edit page", async () => {
    const { result, http } = run('T2');
    http.expectOne('/api/v1/teachers/me').flush({ id: 'T1' });
    expect(await result).toBe(true);
  });

  it('lets a caller with no teacher record through (404 from /me)', async () => {
    const { result, http } = run('T2');
    http.expectOne('/api/v1/teachers/me').flush(null, { status: 404, statusText: 'Not Found' });
    expect(await result).toBe(true);
  });
});
