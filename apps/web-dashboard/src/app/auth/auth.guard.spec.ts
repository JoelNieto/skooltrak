import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import Auth from './auth';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { provideI18n } from '../core/i18n/i18n';
import { LanguageService } from '../core/language.service';
import {
  adminGuard,
  authGuard,
  onboardingCompletedGuard,
  parentGuard,
  staffGuard,
  studentGuard,
  teacherGuard,
} from './auth.guard';

@Component({ template: '' })
class Stub {}

/** Mirrors the shape of DASHBOARD_ROUTES: role-gated `home` children under an auth-guarded shell. */
const routes: Route[] = [
  { path: 'login', component: Stub },
  { path: 'onboarding/choose-path', component: Stub },
  {
    path: '',
    canActivate: [authGuard, onboardingCompletedGuard],
    canActivateChild: [authGuard],
    children: [
      { path: 'home', canMatch: [adminGuard], component: Stub, data: { home: 'admin' } },
      { path: 'home', canMatch: [teacherGuard], component: Stub, data: { home: 'teacher' } },
      { path: 'home', canMatch: [studentGuard], component: Stub, data: { home: 'student' } },
      { path: 'home', canMatch: [parentGuard], component: Stub, data: { home: 'parent' } },
      { path: '', redirectTo: 'home', pathMatch: 'full' },
    ],
  },
  { path: '**', component: Stub, data: { notFound: true } },
];

function setup(state: { authenticated: boolean; user: unknown; role?: string }) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      {
        provide: Auth,
        useValue: {
          isAuthenticated: signal(state.authenticated),
          user: signal(state.user),
          role: signal(state.role),
          onboardingStep: signal(null),
          waitUntilReady: () => Promise.resolve(true),
          hasPermission: () => false,
        },
      },
    ],
  });
}

describe('dashboard route guards', () => {
  it.each(['/', '/home'])('sends a logged-out visitor from %s to /login instead of the 404 page', async (url) => {
    setup({ authenticated: false, user: null });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(url);

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('sends a user whose token is stale (me failed) to /login', async () => {
    setup({ authenticated: true, user: null });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/home');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('opens the role-specific home for an onboarded teacher', async () => {
    setup({ authenticated: true, user: { organizationId: 'org-1' }, role: 'TEACHER' });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/');

    const router = TestBed.inject(Router);
    expect(router.url).toBe('/home');
    expect(router.routerState.snapshot.root.firstChild?.firstChild?.data).toEqual({ home: 'teacher' });
  });
});

/** With the app's own routes: someone who isn't a member yet has no role home to match (it was the 404 page). */
describe('dashboard routes, by who is signed in', () => {
  function signIn(person: { organizationId: string | null; role?: string; step: string | null }) {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(DASHBOARD_ROUTES),
        { provide: LanguageService, useValue: { ready: () => Promise.resolve() } },
        {
          provide: Auth,
          useValue: {
            isAuthenticated: signal(true),
            user: signal({ organizationId: person.organizationId }),
            role: signal(person.role),
            onboardingStep: signal(person.step),
            waitUntilReady: () => Promise.resolve(true),
            hasPermission: () => false,
          },
        },
      ],
    });
  }

  // No router outlet: the guards and lazy routes run, and no screen is created.
  async function open(url: string): Promise<Router> {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    return router;
  }

  const leaf = (router: Router) => {
    let route = router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    return route.routeConfig;
  };

  const notMembers = [
    { who: 'a new sign-up', organizationId: null, step: 'choose-path', to: '/onboarding/choose-path' },
    { who: 'someone awaiting approval', organizationId: null, step: 'waiting-approval', to: '/onboarding/waiting-approval' },
    { who: 'a school setup without a role', organizationId: null, step: 'school-setup', to: '/onboarding/setup' },
    { who: 'an account with no step', organizationId: null, step: null, to: '/onboarding/choose-path' },
    { who: 'an organization without a role', organizationId: 'org-1', step: null, to: '/onboarding/choose-path' },
    { who: 'the placeholder `member` role', organizationId: 'org-1', role: 'member', step: null, to: '/onboarding/choose-path' },
    { who: 'a role without an organization', organizationId: null, role: 'STUDENT', step: null, to: '/onboarding/choose-path' },
  ];

  describe.each(notMembers)('$who', ({ to, ...person }) => {
    it.each(['/', '/home', '/communication/direct-reports'])(`goes from %s to ${to}`, async (url) => {
      signIn(person);

      const router = await open(url);

      expect(router.url).toBe(to);
    });
  });

  it.each([
    ['ADMIN', adminGuard],
    ['ORG_ADMIN', adminGuard],
    ['TEACHER', teacherGuard],
    ['STUDENT', studentGuard],
    ['PARENT', parentGuard],
    ['STAFF', staffGuard],
  ])('opens the %s home for a member', async (role, guard) => {
    signIn({ organizationId: 'org-1', role, step: 'completed' });

    const router = await open('/');

    expect(router.url).toBe('/home');
    expect(leaf(router)?.canMatch).toEqual([guard]);
  });

  it.each(['/teacher/attendance', '/teacher/reports'])('goes from the removed page %s to the home', async (url) => {
    signIn({ organizationId: 'org-1', role: 'TEACHER', step: 'completed' });

    const router = await open(url);

    expect(router.url).toBe('/home');
    expect(leaf(router)?.canMatch).toEqual([teacherGuard]);
  });

  it('sends an admin in the middle of the setup to the wizard', async () => {
    signIn({ organizationId: 'org-1', role: 'ORG_ADMIN', step: 'school-setup' });

    expect((await open('/home')).url).toBe('/onboarding/setup');
  });

  it('keeps the 404 page for a member on a route of another role', async () => {
    signIn({ organizationId: 'org-1', role: 'TEACHER', step: 'completed' });

    const router = await open('/communication/direct-reports');

    expect(router.url).toBe('/communication/direct-reports');
    expect(leaf(router)?.path).toBe('**');
  });
});
