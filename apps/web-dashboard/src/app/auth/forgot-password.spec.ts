import { Toast } from '#/ui';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Auth from './auth';
import ForgotPassword from './forgot-password';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  const requestPasswordReset = vi.fn();
  const showError = vi.fn();

  const text = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';
  const submit = async (email: string) => {
    component.formModel.set({ email });
    await component.onSubmit(new Event('submit'));
    fixture.detectChanges();
  };

  const toEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    fixture.detectChanges();
    await fixture.whenStable();
  };

  afterEach(() => (document.documentElement.lang = 'es'));

  beforeEach(async () => {
    requestPasswordReset.mockReset().mockResolvedValue(true);
    showError.mockClear();
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideI18n(),
        provideRouter([]),
        { provide: Auth, useValue: { requestPasswordReset, isAuthenticated: () => false } },
        { provide: Toast, useValue: { showError } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    const [defer] = await fixture.getDeferBlocks();
    await defer.render(DeferBlockState.Complete);
    fixture.detectChanges();
  });

  it('asks for the link in one step and does not say whether the account exists', async () => {
    expect(text()).toContain('Enviar enlace');

    await submit('ana@example.com');

    expect(requestPasswordReset).toHaveBeenCalledWith('ana@example.com');
    expect(text()).toContain(
      'Si hay una cuenta con ana@example.com, te enviamos un enlace para restablecer tu contraseña.',
    );
    expect(text()).toContain('Volver al inicio de sesión');
  });

  it('goes back to an empty form with "Usar otro correo"', async () => {
    await submit('ana@example.com');

    component.useAnotherEmail();
    fixture.detectChanges();

    expect(component.formModel().email).toBe('');
    expect(fixture.nativeElement.querySelector('input[type="email"]')).toBeTruthy();
  });

  it('does not claim to have sent the link when the request fails', async () => {
    requestPasswordReset.mockResolvedValue(false);

    await submit('ana@example.com');

    expect(showError).toHaveBeenCalledWith('No pudimos enviar el enlace. Espera unos minutos e intenta de nuevo.');
    expect(text()).not.toContain('Si hay una cuenta');
    expect(component.loading()).toBe(false);
  });

  it('asks for nothing with an invalid email', async () => {
    await submit('ana');

    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('@FR-LOC-001.5 reads in English, and a message on screen follows the switch', async () => {
    component.form.email().markAsTouched();
    fixture.detectChanges();
    expect(text()).toContain('El correo electrónico es requerido');

    await toEnglish();

    for (const english of ['Reset your password', 'Send link', 'Email is required', 'Remember your password?']) {
      expect(text()).toContain(english);
    }
    expect(text()).not.toContain('contraseña');

    await submit('ana@example.com');
    expect(text()).toContain('If there’s an account for ana@example.com, we sent you a link to reset your password.');
  });
});
