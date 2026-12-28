import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DeviceLanguage } from '../core/device-language';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Auth from './auth';
import Register from './register';

const CHECK = '/api/v1/auth/check-pending-invitation';
const SEND = '/api/v1/auth/create-invitation-access-link';

describe('Register with a pending invitation', () => {
  let fixture: ComponentFixture<Register>;
  let component: Register;
  let http: HttpTestingController;
  const showError = vi.fn();
  const showSuccess = vi.fn();

  const text = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';

  const submitPendingEmail = () => {
    component.emailForm.email().value.set('ana@example.com');
    component.sendVerificationLink(new Event('submit'));
    http.expectOne(CHECK).flush({ hasPendingInvitation: true });
    fixture.detectChanges();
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
    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { isAuthenticated: () => false } },
        { provide: Toast, useValue: { showError, showSuccess } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Register);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    const [defer] = await fixture.getDeferBlocks();
    await defer.render(DeferBlockState.Complete);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    document.documentElement.lang = 'es';
  });

  it('sends the link right away and says so only after the API answered', () => {
    const request = submitPendingEmail();
    expect(request.request.body).toEqual({ email: 'ana@example.com' });
    expect(text()).not.toContain('Te enviamos un enlace');

    request.flush({ sent: true });
    fixture.detectChanges();

    expect(text()).toContain('Invitación pendiente');
    expect(text()).toContain('Te enviamos un enlace a ana@example.com para configurar tu cuenta.');
    expect(text()).toContain('Reenviar en 60s');
    expect(text()).toContain('Usar otro correo');
  });

  it('resends only after the cooldown', () => {
    submitPendingEmail().flush({ sent: true });

    component.resendInvitationLink();
    http.expectNone(SEND);

    component.cooldown.set(0);
    component.resendInvitationLink();
    http.expectOne(SEND).flush({ sent: true });

    expect(showSuccess).toHaveBeenCalledWith('Enlace reenviado');
  });

  it.each([
    ['fails', { status: 500, statusText: 'Server Error' }, 'No pudimos enviar el enlace. Intenta de nuevo.'],
    ['is limited', undefined, 'Demasiados intentos. Espera unos minutos e intenta de nuevo.'],
  ])('stays on the form when the request %s', (_label, error, message) => {
    const request = submitPendingEmail();
    request.flush(error ? {} : { sent: false }, error);
    fixture.detectChanges();

    expect(showError).toHaveBeenCalledWith(message);
    expect(component.step()).toBe('email');
    expect(component.loading()).toBe(false);
    expect(text()).not.toContain('Te enviamos un enlace');
  });

  it.each([
    [null, undefined],
    ['en', 'en'],
  ] as const)('signs up with the language only when the switch was used (%s)', (choice, sent) => {
    document.cookie = 'skooltrak-lang=; Path=/; Max-Age=0';
    if (choice) TestBed.inject(DeviceLanguage).choose(choice);
    component.registerForm.firstName().value.set('Ana');
    component.registerForm.lastName().value.set('Torres');
    component.registerForm.password().value.set('password-1');
    component.registerForm.confirmPassword().value.set('password-1');

    component.onSubmit(new Event('submit'));

    const { body } = http.expectOne('/api/v1/auth/sign-up').request;
    expect(body.language).toBe(sent);
    expect('language' in body).toBe(!!sent);
    document.cookie = 'skooltrak-lang=; Path=/; Max-Age=0';
  });

  it('@FR-LOC-001.5 reads in English, and a message on screen follows the switch', async () => {
    component.emailForm.email().markAsTouched();
    fixture.detectChanges();
    expect(text()).toContain('El correo electrónico es requerido');

    await toEnglish();

    for (const english of [
      'Create your account',
      'Send verification link',
      'Email is required',
      'All rights reserved.',
    ]) {
      expect(text()).toContain(english);
    }
    expect(text()).not.toContain('correo');
    expect(fixture.nativeElement.querySelector('app-language-switch button[aria-label="Español"]')).toBeTruthy();
  });

  it('asks to confirm the password on its own field, not on the first name', () => {
    expect(
      component.registerForm
        .firstName()
        .errors()
        .map((e) => e.message),
    ).toEqual(['Nombre requerido']);
    expect(
      component.registerForm
        .confirmPassword()
        .errors()
        .map((e) => e.message),
    ).toEqual(['Confirma tu contraseña']);

    component.registerForm.firstName().value.set('Ana');

    expect(component.registerForm.firstName().errors()).toEqual([]);
  });

  it("shows the API's text for a bad link until the language changes, then ours", async () => {
    (component as unknown as { validateToken(token: string, email: string): void }).validateToken('tok', 'a@b.co');
    http
      .expectOne('/api/v1/auth/validate-email-token')
      .flush({ message: 'El enlace venció ayer' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(text()).toContain('El enlace venció ayer');

    await toEnglish();

    expect(text()).toContain('Invalid link');
    expect(text()).toContain('The verification link is invalid or has expired.');
    expect(text()).not.toContain('venció');
  });
});
