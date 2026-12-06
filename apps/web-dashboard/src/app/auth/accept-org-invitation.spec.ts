import { httpBearerInterceptor } from '#/client-auth';
import { Toast } from '#/ui';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import AcceptOrgInvitation from './accept-org-invitation';
import Auth from './auth';

describe('AcceptOrgInvitation', () => {
  const navigate = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    localStorage.clear();
    navigate.mockClear();
    // Mirrors Auth: the signal is set, but localStorage only changes in an async effect.
    const token = signal<string | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([httpBearerInterceptor])),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'abc' } } } },
        { provide: Router, useValue: { navigate } },
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: Auth,
          useFactory: () => {
            const http = TestBed.inject(HttpClient);
            return { token, reloadUser: () => firstValueFrom(http.get('/api/v1/auth/me')) };
          },
        },
      ],
    });
  });

  afterEach(() => localStorage.clear());

  it('persists the access token before requesting /me', async () => {
    const http = TestBed.inject(HttpTestingController);
    const cmp = TestBed.runInInjectionContext(() => new AcceptOrgInvitation()) as any;
    http.expectOne('/api/v1/auth/org-invitations/abc').flush({ state: 'VALID', organizationName: 'Org' });
    await Promise.resolve();
    cmp.model.set({ firstName: 'A', lastName: 'B', password: 'password1', acceptTerms: true });

    const submit = cmp.onSubmit(new Event('submit'));
    http.expectOne('/api/v1/auth/org-invitations/abc/accept').flush({ accessToken: 'jwt-123' });
    await new Promise((resolve) => setTimeout(resolve));
    expect(localStorage.getItem('access_token')).toBe('jwt-123');
    const me = http.expectOne('/api/v1/auth/me');
    expect(me.request.headers.get('Authorization')).toBe('Bearer jwt-123');
    me.flush({});
    await submit;
    expect(navigate).toHaveBeenCalledWith(['/onboarding/setup']);
  });
});
