import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import AcceptInvitation from './accept-invitation';
import Auth from './auth';
import { authClient } from './auth-client';

// Better Auth keeps the `fetch` it finds when it is created, so the stub goes in before the imports.
const network = vi.hoisted(() => {
  const real = globalThis.fetch;
  const fetched = vi.fn<typeof fetch>();
  globalThis.fetch = fetched;
  return { real, fetched };
});

/** What Better Auth answers: an English text and a code. */
const refusal = (code: string, status = 400) =>
  new Response(JSON.stringify({ code, message: 'English from Better Auth' }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('Better Auth calls in the language on screen (@FR-LOC-001.9 @BR-LOC-001.11)', () => {
  afterAll(() => (globalThis.fetch = network.real));
  const showError = vi.fn();
  const showSuccess = vi.fn();
  const { fetched } = network;
  let answer: () => Response;

  const toEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
  };
  const header = (path: string) => {
    const call = fetched.mock.calls.find(([input]) =>
      String(input instanceof Request ? input.url : input).includes(path),
    );
    return new Headers(call?.[1]?.headers).get('Accept-Language');
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    answer = () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    fetched.mockImplementation(async (input) =>
      String(input).includes('get-session')
        ? new Response('null', { headers: { 'content-type': 'application/json' } })
        : answer(),
    );
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { params: { id: 'inv-1' } } } },
        { provide: Router, useValue: { navigate: vi.fn(), url: '/' } },
        { provide: Toast, useValue: { showError, showSuccess } },
      ],
    });
  });

  afterEach(() => {
    document.documentElement.lang = 'es';
  });

  it('sends the header with the Better Auth client', async () => {
    await toEnglish();

    await authClient.signOut();

    expect(header('/api/auth/sign-out')).toBe('en');
  });

  it('sends the header with the two direct calls', async () => {
    const auth = TestBed.inject(Auth);
    await toEnglish();

    await auth.requestPasswordReset('ana@example.com');
    await auth.changePassword('old-password', 'new-password');

    expect(header('/api/auth/request-password-reset')).toBe('en');
    expect(header('/api/auth/change-password')).toBe('en');
    expect(showSuccess).toHaveBeenCalledWith('Password changed successfully');
  });

  it('says why a password change was refused, by its code', async () => {
    const auth = TestBed.inject(Auth);
    answer = () => refusal('INVALID_PASSWORD');

    await auth.changePassword('wrong', 'new-password');
    await toEnglish();
    await auth.changePassword('wrong', 'new-password');

    expect(showError.mock.calls).toEqual([
      ['La contraseña actual no es correcta'],
      ['The current password is incorrect'],
    ]);
  });

  it('never shows the English text of a code it does not name', async () => {
    const auth = TestBed.inject(Auth);
    answer = () => refusal('SOMETHING_NEW');

    await auth.changePassword('old-password', 'new-password');

    expect(showError).toHaveBeenCalledWith('No se pudo cambiar la contraseña');
  });

  it.each([
    ['YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION', 'Esta invitación es para otro correo'],
    ['SOMETHING_NEW', 'No se pudo aceptar la invitación.'],
  ])('says why an invitation was refused (%s)', async (code, text) => {
    localStorage.setItem('access_token', 'jwt');
    answer = () => refusal(code, 403);

    const screen = TestBed.runInInjectionContext(() => new AcceptInvitation());

    await vi.waitFor(() => expect(screen.loading()).toBe(false));
    expect(screen.error()).toBe(text);
  });
});
