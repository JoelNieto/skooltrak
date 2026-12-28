import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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

  beforeEach(async () => {
    showError.mockClear();
    showSuccess.mockClear();
    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: {} },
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
});
