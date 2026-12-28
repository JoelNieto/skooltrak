import { Toast } from '#/ui';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Auth from './auth';
import Login from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  const signIn = vi.fn().mockResolvedValue(undefined);
  const showError = vi.fn();

  beforeEach(async () => {
    signIn.mockClear();
    showError.mockClear();
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideI18n(),
        provideRouter([]),
        { provide: Auth, useValue: { signIn, isAuthenticated: () => false } },
        { provide: Toast, useValue: { showError } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    const [defer] = await fixture.getDeferBlocks();
    await defer.render(DeferBlockState.Complete);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('links to register, forgot password and passwordless access', () => {
    const hrefs = Array.from(fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(expect.arrayContaining(['/register', '/forgot-password', '/auth/magic-link']));
  });

  it('toggles password visibility', () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[autocomplete="current-password"]');
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.eye');
    expect(input.type).toBe('password');
    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-label')).toBe('Ocultar contraseña');
  });

  it('does not sign in with an invalid form', async () => {
    await component.onSubmit(new Event('submit'));
    expect(signIn).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith('Llenar todos los campos');
  });

  it('offers the language switch beside the sign-up link', () => {
    const header: HTMLElement = fixture.nativeElement.querySelector('header');
    expect(header.querySelector('app-language-switch button[aria-label="English"]')).toBeTruthy();
  });

  it('@FR-LOC-001.5 changes every text in place and keeps what was typed', async () => {
    const element = fixture.nativeElement as HTMLElement;
    const text = () => element.textContent?.replace(/\s+/g, ' ') ?? '';
    const input = element.querySelector<HTMLInputElement>('input[autocomplete="email"]')!;
    input.value = 'ana@example.com';
    input.dispatchEvent(new Event('input'));
    await component.onSubmit(new Event('submit'));
    await fixture.whenStable();
    expect(text()).toContain('Bienvenido de nuevo');
    expect(text()).toContain('La contraseña es requerida');

    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    fixture.detectChanges();
    await fixture.whenStable();

    for (const english of [
      'Welcome back',
      'Create account',
      'Password is required',
      'Your school, connected',
      'attendance.sync',
      'All rights reserved.',
    ]) {
      expect(text()).toContain(english);
    }
    expect(text()).not.toContain('Contraseña');
    expect(element.querySelector('.eye')?.getAttribute('aria-label')).toBe('Show password');
    expect(input.value).toBe('ana@example.com');

    await component.onSubmit(new Event('submit'));
    expect(showError).toHaveBeenLastCalledWith('Fill in all the fields');
    document.documentElement.lang = 'es';
  });
});
