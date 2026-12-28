import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { apiInterceptor } from './api.interceptor';
import { SessionToken } from './session-token';

describe('apiInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let token: SessionToken;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    token = TestBed.inject(SessionToken);
  });

  afterEach(() => backend.verify());

  it('@BR-MOB-001.2 sends the session as a bearer token and never sends cookies', () => {
    token.value.set('tok-123');
    http.get('/api/v1/auth/me').subscribe();
    const req = backend.expectOne('/api/v1/auth/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-123');
    expect(req.request.credentials).toBe('omit');
    expect(req.request.withCredentials).toBe(false);
    req.flush({});
  });

  it('@FR-LOC-001.9 @BR-LOC-001.11 asks the API for Spanish, signed in or not', () => {
    http.post('/api/auth/sign-in/email', {}).subscribe();
    const signedOut = backend.expectOne('/api/auth/sign-in/email');
    expect(signedOut.request.headers.get('Accept-Language')).toBe('es');
    signedOut.flush({});

    token.value.set('tok-123');
    http.get('/api/v1/auth/me').subscribe();
    const signedIn = backend.expectOne('/api/v1/auth/me');
    expect(signedIn.request.headers.get('Accept-Language')).toBe('es');
    signedIn.flush({});
  });

  it('leaves requests outside the API alone', () => {
    token.value.set('tok-123');
    http.get('/brand/logo.svg', { responseType: 'text' }).subscribe();
    const req = backend.expectOne('/brand/logo.svg');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.headers.has('Accept-Language')).toBe(false);
    req.flush('');
  });

  it('reports a 401 only for requests that carried a session', () => {
    const rejected = vi.fn();
    token.rejected.subscribe(rejected);

    http.post('/api/auth/sign-in/email', {}).subscribe({ error: () => undefined });
    backend.expectOne('/api/auth/sign-in/email').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(rejected).not.toHaveBeenCalled();

    token.value.set('tok-123');
    http.get('/api/v1/auth/me').subscribe({ error: () => undefined });
    backend.expectOne('/api/v1/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(rejected).toHaveBeenCalledTimes(1);
  });
});
