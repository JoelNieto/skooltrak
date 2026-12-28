import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { DeviceLanguage } from '../core/device-language';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Auth from './auth';

// Better Auth keeps the `fetch` it finds when it is created, so the stub goes in before the imports.
const realFetch = vi.hoisted(() => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('null', { headers: { 'content-type': 'application/json' } });
  return real;
});

describe('Auth error texts', () => {
  const showError = vi.fn();
  afterAll(() => (globalThis.fetch = realFetch));

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate: vi.fn(), navigateByUrl: vi.fn(), url: '/' } },
        { provide: Toast, useValue: { showError, showSuccess: vi.fn() } },
      ],
    });
  });

  /** Signs in against an API that answers `status` with `body`; status 0 is a request that never arrived. */
  const signIn = async (status: number, body: object | string | null = null) => {
    const result = TestBed.inject(Auth).signIn('ana@example.com', 'password');
    const request = TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/login');
    if (status === 0) request.error(new ProgressEvent('error'));
    else request.flush(body, { status, statusText: 'Error' });
    expect(await result).toBe(false);
  };

  it.each([
    [0, 'No pudimos conectar con Skooltrak. Inténtalo de nuevo.'],
    [401, 'Credenciales inválidas'],
    [502, 'No pudimos iniciar sesión. Inténtalo de nuevo.'],
  ])('says why a sign-in without an API text failed (%i)', async (status, text) => {
    await signIn(status);

    expect(showError).toHaveBeenCalledWith(text);
  });

  it("shows the API's own text", async () => {
    await signIn(429, { message: 'Demasiados intentos. Inténtalo de nuevo más tarde.' });

    expect(showError).toHaveBeenCalledWith('Demasiados intentos. Inténtalo de nuevo más tarde.');
  });

  it('follows the language on screen', async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');

    await signIn(0);

    expect(showError).toHaveBeenCalledWith("We couldn't connect to Skooltrak. Try again.");
    document.documentElement.lang = 'es';
  });

  it.each([
    [null, { token: 'tok', newPassword: 'password-1' }],
    ['en', { token: 'tok', newPassword: 'password-1', language: 'en' }],
  ] as const)('sends a new password with the language of the switch only (%s)', (choice, body) => {
    document.cookie = 'skooltrak-lang=; Path=/; Max-Age=0';
    if (choice) TestBed.inject(DeviceLanguage).choose(choice);

    void TestBed.inject(Auth).resetPassword('tok', 'password-1');

    expect(TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/reset-password').request.body).toEqual(body);
    document.cookie = 'skooltrak-lang=; Path=/; Max-Age=0';
  });

  it("never shows Angular's text when the current user can't be loaded", async () => {
    localStorage.setItem('access_token', 'jwt');
    TestBed.inject(Auth);
    TestBed.tick();

    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/auth/me')
      .flush('Bad gateway', { status: 502, statusText: 'Bad Gateway' });

    await vi.waitFor(() => expect(showError).toHaveBeenCalledWith('No se pudo cargar tu cuenta. Inténtalo de nuevo.'));
  });
});
