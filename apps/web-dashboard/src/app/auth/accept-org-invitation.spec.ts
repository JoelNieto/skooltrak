import { httpBearerInterceptor } from '#/client-auth';
import { Toast } from '#/ui';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { DeviceLanguage } from '../core/device-language';
import { I18n, provideI18n } from '../core/i18n/i18n';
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
        provideI18n(),
        provideHttpClient(withInterceptors([httpBearerInterceptor])),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'abc' } } } },
        { provide: Router, useValue: { navigate } },
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: Auth,
          useFactory: () => {
            const http = TestBed.inject(HttpClient);
            return {
              token,
              isAuthenticated: () => false,
              user: () => null,
              reloadUser: () => firstValueFrom(http.get('/api/v1/auth/me')),
            };
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.cookie = 'skooltrak-lang=; Path=/; Max-Age=0';
    document.documentElement.lang = 'es';
  });

  const settle = async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve));
  };

  async function accept() {
    const http = TestBed.inject(HttpTestingController);
    const cmp = TestBed.runInInjectionContext(() => new AcceptOrgInvitation()) as any;
    http
      .expectOne('/api/v1/auth/org-invitations/abc')
      .flush({ state: 'VALID', organizationName: 'Org', organizationLanguage: 'en' });
    expect(cmp.loading()).toBe(true);
    await settle();
    cmp.model.set({ firstName: 'A', lastName: 'B', password: 'password1', acceptTerms: true });
    void cmp.onSubmit(new Event('submit'));
    return { cmp, body: http.expectOne('/api/v1/auth/org-invitations/abc/accept').request.body };
  }

  it("@BR-LOC-001.3 shows the organization's language on a device with no choice, and sends none", async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-PA']);
    const { cmp, body } = await accept();

    expect(cmp.loading()).toBe(false);
    expect(TestBed.inject(I18n).language()).toBe('en');
    expect(body).not.toHaveProperty('language');
  });

  it('@BR-LOC-001.2 sends the language chosen with the switch', async () => {
    TestBed.inject(DeviceLanguage).choose('es');
    const { body } = await accept();

    expect(TestBed.inject(I18n).language()).toBe('es');
    expect(body.language).toBe('es');
  });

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
