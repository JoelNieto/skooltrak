import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Toast } from '#/ui';
import Auth from './auth';
import { authClient } from './auth-client';

// Keep the better-auth client off the network.
vi.mock('./auth-client', () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({ data: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Auth', () => {
  let service: Auth;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(Auth);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('current user refused', () => {
    let http: HttpTestingController;
    let navigate: ReturnType<typeof vi.spyOn>;
    let showError: ReturnType<typeof vi.spyOn>;

    const settle = async () => {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
    };

    /** A sign-in that succeeds, followed by the given answer to `auth/me`. */
    const signInAndAnswerMe = async (status: number, message: string) => {
      const signedIn = service.signIn('someone@example.com', 'secret');
      http.expectOne('/api/v1/auth/login').flush({ accessToken: 'token' });
      await signedIn;
      await settle();
      http.expectOne('/api/v1/auth/me').flush({ message }, { status, statusText: 'Error' });
      await settle();
    };

    beforeEach(() => {
      localStorage.clear();
      vi.mocked(authClient.signOut).mockClear();
      http = TestBed.inject(HttpTestingController);
      navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      showError = vi.spyOn(TestBed.inject(Toast), 'showError');
    });

    it('signs out anyone who is not a platform admin and says why, once', async () => {
      await signInAndAnswerMe(403, 'Solo para administradores de la plataforma');

      expect(authClient.signOut).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('access_token')).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
      expect(service.isUserLoading()).toBe(false);
      expect(navigate).toHaveBeenLastCalledWith(['/login']);
      expect(showError).toHaveBeenCalledTimes(1);
      expect(showError).toHaveBeenCalledWith('Esta consola es solo para administradores de la plataforma');
      http.verify();
    });

    it('keeps the session on any other error', async () => {
      await signInAndAnswerMe(500, 'Fallo interno');

      expect(authClient.signOut).not.toHaveBeenCalled();
      expect(localStorage.getItem('access_token')).toBe('token');
      expect(showError).toHaveBeenCalledWith('Fallo interno');
      http.verify();
    });
  });
});
