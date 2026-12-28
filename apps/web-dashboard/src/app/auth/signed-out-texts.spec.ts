import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { I18n, Language, provideI18n } from '../core/i18n/i18n';
import NotFound from '../not-found';
import AcceptInvitation from './accept-invitation';
import Auth from './auth';
import ConnectChild from './connect-child';
import MagicLinkCallback from './magic-link-callback';
import MagicLinkRequest from './magic-link-request';

/** LOC-001-S05: the signed-out pages that have no spec of their own. */
describe('signed-out pages in both languages', () => {
  let fixture: ComponentFixture<unknown>;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent?.replace(/\s+/g, ' ') ?? '';

  async function render<T>(component: Type<T>, url = '/', params: Record<string, string> = {}) {
    window.history.pushState({}, '', url);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        { provide: Auth, useValue: { isAuthenticated: () => false, isAuthenticatedSync: () => false } },
        ...(params['id'] ? [{ provide: ActivatedRoute, useValue: { snapshot: { params } } }] : []),
      ],
    });
    const created = TestBed.createComponent(component);
    fixture = created;
    await fixture.whenStable();
    fixture.detectChanges();
    return created.componentInstance;
  }

  const show = async (language: Language) => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  afterEach(() => {
    fixture.destroy();
    TestBed.inject(HttpTestingController).verify();
    window.history.pushState({}, '', '/');
    document.documentElement.lang = 'es';
  });

  it('@FR-LOC-001.5 accept-invitation asks to sign in', async () => {
    await render(AcceptInvitation, '/accept-invitation/abc', { id: 'abc' });
    expect(text()).toContain('Inicia sesión para continuar');

    await show('en');

    expect(text()).toContain('Sign in to continue');
    expect(text()).toContain('Create account');
    expect(element().querySelector('app-language-switch button')).toBeTruthy();
  });

  it('@FR-LOC-001.5 magic link request, with its validation message', async () => {
    const component = await render(MagicLinkRequest);
    component.emailForm.email().markAsTouched();
    fixture.detectChanges();
    expect(text()).toContain('Por favor, ingresa un correo válido.');

    await show('en');

    expect(text()).toContain('Please enter a valid email.');
    expect(text()).toContain('Send sign-in link');
    expect(text()).not.toContain('correo');
  });

  it('@FR-LOC-001.5 magic link callback without a token', async () => {
    await render(MagicLinkCallback, '/auth/magic-link-callback');
    expect(text()).toContain('Enlace inválido: falta el token.');

    await show('en');

    expect(text()).toContain('Invalid link: the token is missing.');
    expect(text()).toContain('Go to sign in');
  });

  it("shows the API's text only in the language it was asked in, without asking again", async () => {
    await render(MagicLinkCallback, '/auth/magic-link-callback?token=tok');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/auth/magic-link/verify')
      .flush({ message: 'El enlace ya se usó' }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(text()).toContain('El enlace ya se usó');

    await show('en');
    expect(text()).toContain('Invalid or expired link');

    await show('es');
    expect(text()).toContain('El enlace ya se usó');
  });

  it('@FR-LOC-001.5 connect child without a token', async () => {
    await render(ConnectChild, '/onboarding/connect-child');
    expect(text()).toContain('Código QR inválido: falta el token.');

    await show('en');

    expect(text()).toContain('Invalid QR code: the token is missing.');
  });

  it('@FR-LOC-001.5 page not found', async () => {
    await render(NotFound);
    expect(text()).toContain('Página no encontrada');

    await show('en');

    for (const english of ['Page not found', 'Home', 'Go back']) expect(text()).toContain(english);
    expect(text()).not.toContain('Regresar');
  });
});
