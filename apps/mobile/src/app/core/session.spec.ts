import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { apiInterceptor } from './api.interceptor';
import { Connectivity } from './connectivity';
import { MobileUser } from './mobile-access';
import { OfflineCache } from './offline-cache';
import { Session, SignInFailed } from './session';
import { MemoryTokenStore, TokenStore } from './token-store';

const parent: MobileUser = {
  id: 'u1',
  email: 'paula@familia.test',
  firstName: 'Paula',
  lastName: 'Acudiente',
  onboardingStep: 'completed',
  role: { name: 'PARENT' },
};

/** Lets pending promise callbacks (secure storage, firstValueFrom) run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Session', () => {
  let store: MemoryTokenStore;
  let http: HttpTestingController;
  let router: Router;

  function setup(): Session {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: TokenStore, useValue: store },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    return TestBed.inject(Session);
  }

  beforeEach(() => {
    store = new MemoryTokenStore();
  });

  afterEach(() => http.verify());

  it('@FR-MOB-001.2 @FR-MOB-001.3 signs in with email and password and keeps the token in the store', async () => {
    const session = setup();
    const ready = session.ready();
    await ready;
    expect(session.status()).toBe('signed-out');

    const signingIn = session.signIn(' paula@familia.test ', 'secreta');
    const signIn = http.expectOne('/api/auth/sign-in/email');
    expect(signIn.request.method).toBe('POST');
    expect(signIn.request.body).toEqual({ email: 'paula@familia.test', password: 'secreta', rememberMe: true });
    expect(signIn.request.headers.has('Authorization')).toBe(false);
    expect(signIn.request.credentials).toBe('omit');
    signIn.flush({ token: 'tok-123', user: { id: 'u1' } });
    await flush();

    const me = http.expectOne('/api/v1/auth/me');
    expect(me.request.headers.get('Authorization')).toBe('Bearer tok-123');
    me.flush(parent);

    await expect(signingIn).resolves.toBe('family');
    expect(session.status()).toBe('signed-in');
    expect(await store.read()).toBe('tok-123');
  });

  it('@FR-MOB-001.3 restores a stored session on launch', async () => {
    await store.write('tok-123');
    const session = setup();
    const ready = session.ready();
    await flush();
    const me = http.expectOne('/api/v1/auth/me');
    expect(me.request.headers.get('Authorization')).toBe('Bearer tok-123');
    me.flush(parent);
    await ready;
    expect(session.status()).toBe('signed-in');
    expect(session.access()).toBe('family');
  });

  it('sends the user back to sign-in when the stored session expired, and forgets it', async () => {
    await store.write('expired');
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').flush({ message: 'Not authenticated' }, { status: 401, statusText: 'Unauthorized' });
    await ready;
    expect(session.status()).toBe('signed-out');
    expect(session.expired()).toBe(true);
    expect(await store.read()).toBeNull();
  });

  it('keeps the stored session when the API is unreachable on launch', async () => {
    await store.write('tok-123');
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').error(new ProgressEvent('error'), { status: 0 });
    await ready;
    expect(session.status()).toBe('unreachable');
    expect(await store.read()).toBe('tok-123');
  });

  it('@FR-MOB-003.11 opens offline with the user last signed in with this session, and forgets it on sign-out', async () => {
    localStorage.clear();
    await store.write('tok-123');
    new OfflineCache().saveSession('tok-123', parent);
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').error(new ProgressEvent('error'), { status: 0 });
    await ready;
    expect(session.status()).toBe('signed-in');
    expect(session.user()?.id).toBe('u1');
    expect(TestBed.inject(Connectivity).offline()).toBe(true);

    const leaving = session.signOut();
    await flush();
    http.expectOne('/api/auth/sign-out').error(new ProgressEvent('error'), { status: 0 });
    await leaving;
    expect(Object.keys(localStorage).filter((k) => k.startsWith('skooltrak.offline.'))).toEqual([]);
  });

  it('@FR-MOB-003.11 does not open offline with another session’s user', async () => {
    localStorage.clear();
    await store.write('tok-new');
    new OfflineCache().saveSession('tok-old', parent);
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').error(new ProgressEvent('error'), { status: 0 });
    await ready;
    expect(session.status()).toBe('unreachable');
  });

  it.each([
    [401, {}, 'credentials', 'Correo o contraseña incorrectos.'],
    [403, { code: 'EMAIL_NOT_VERIFIED' }, 'unverified', 'Debes verificar tu correo'],
    [403, { code: 'INVALID_ORIGIN' }, 'unknown', 'No pudimos iniciar sesión'],
    [429, {}, 'too-many', 'Demasiados intentos'],
    [0, null, 'offline', 'No hay conexión a internet'],
  ])('@FR-MOB-001.2 explains a failed sign-in (HTTP %s)', async (status, body, reason, message) => {
    const session = setup();
    await session.ready();
    const signingIn = session.signIn('paula@familia.test', 'mala');
    const request = http.expectOne('/api/auth/sign-in/email');
    if (status === 0) {
      request.error(new ProgressEvent('error'), { status: 0 });
    } else {
      request.flush(body, { status, statusText: 'Error' });
    }
    const error = await signingIn.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SignInFailed);
    expect((error as SignInFailed).reason).toBe(reason);
    expect((error as SignInFailed).message).toContain(message);
    expect(session.status()).toBe('signed-out');
    expect(await store.read()).toBeNull();
  });

  it('@FR-MOB-001.4 signs out on the server, then forgets the session on the phone', async () => {
    await store.write('tok-123');
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').flush(parent);
    await ready;

    const signingOut = session.signOut();
    const signOut = http.expectOne('/api/auth/sign-out');
    expect(signOut.request.headers.get('Authorization')).toBe('Bearer tok-123');
    signOut.flush({ success: true });
    await signingOut;

    expect(session.status()).toBe('signed-out');
    expect(session.user()).toBeNull();
    expect(await store.read()).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/sign-in', { replaceUrl: true });
  });

  it('@FR-MOB-001.4 still forgets the session on the phone when signing out offline', async () => {
    await store.write('tok-123');
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').flush(parent);
    await ready;

    const signingOut = session.signOut();
    http.expectOne('/api/auth/sign-out').error(new ProgressEvent('error'), { status: 0 });
    await signingOut;
    expect(session.status()).toBe('signed-out');
    expect(await store.read()).toBeNull();
  });

  it('signs out locally when the API rejects the session mid-use', async () => {
    await store.write('tok-123');
    const session = setup();
    const ready = session.ready();
    await flush();
    http.expectOne('/api/v1/auth/me').flush(parent);
    await ready;

    TestBed.inject(HttpClient).get('/api/v1/anything').subscribe({ error: () => undefined });
    http.expectOne('/api/v1/anything').flush({}, { status: 401, statusText: 'Unauthorized' });
    await flush();

    expect(session.status()).toBe('signed-out');
    expect(session.expired()).toBe(true);
    expect(await store.read()).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/sign-in', { replaceUrl: true });
  });
});

