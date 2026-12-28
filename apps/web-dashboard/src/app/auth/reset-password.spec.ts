import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Auth from './auth';
import ResetPassword from './reset-password';

const SEND = '/api/v1/auth/create-invitation-access-link';
const REQUESTED = 'Si hay una invitación pendiente para este correo, te enviamos un enlace nuevo. Revisa tu correo.';

describe('ResetPassword with an invalid link', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let http: HttpTestingController;
  const showError = vi.fn();
  const showSuccess = vi.fn();

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent?.replace(/\s+/g, ' ') ?? '';
  const resendButton = () =>
    element().querySelector<HTMLButtonElement>('button[type="button"]:not(app-language-switch button)');

  const useLink = () => {
    resendButton()?.click();
    return http.expectOne(SEND);
  };

  const toEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    showError.mockClear();
    showSuccess.mockClear();
    window.history.pushState({}, '', '/reset-password?error=INVALID_TOKEN&email=ana%40example.com');
    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { isAuthenticated: () => false } },
        { provide: Toast, useValue: { showError, showSuccess } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ResetPassword);
    http = TestBed.inject(HttpTestingController);
    const [defer] = await fixture.getDeferBlocks();
    await defer.render(DeferBlockState.Complete);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    window.history.pushState({}, '', '/');
    document.documentElement.lang = 'es';
  });

  it('asks for a new set-password link through the signed-out route', () => {
    const request = useLink();
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'ana@example.com' });

    request.flush({ sent: true });
    fixture.detectChanges();

    expect(showSuccess).toHaveBeenCalledWith(REQUESTED);
    expect(text()).toContain(REQUESTED);
    expect(text()).toContain('Volver al inicio de sesión');
    expect(resendButton()).toBeNull();
  });

  it.each([
    ['fails', { status: 500, statusText: 'Server Error' }, 'No pudimos enviar el enlace. Intenta de nuevo.'],
    ['is limited', undefined, 'Demasiados intentos. Espera unos minutos e intenta de nuevo.'],
  ])('keeps the button when the request %s', (_label, error, message) => {
    useLink().flush(error ? {} : { sent: false }, error);
    fixture.detectChanges();

    expect(showError).toHaveBeenCalledWith(message);
    expect(showSuccess).not.toHaveBeenCalled();
    expect(text()).not.toContain(REQUESTED);
    expect(resendButton()?.disabled).toBe(false);
  });

  it('@FR-LOC-001.5 reads in English, and a message on screen follows the switch', async () => {
    expect(text()).toContain('El enlace es inválido o ha expirado.');

    await toEnglish();

    for (const english of ['New password', 'The link is invalid or has expired.', 'Resend invitation']) {
      expect(text()).toContain(english);
    }
    expect(text()).not.toContain('enlace');

    useLink().flush({ sent: true });
    fixture.detectChanges();
    expect(text()).toContain('If there’s a pending invitation for this email, we sent you a new link.');
  });
});
