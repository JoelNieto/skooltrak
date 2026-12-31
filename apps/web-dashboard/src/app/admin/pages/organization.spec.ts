import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import Auth from '../../auth/auth';
import { I18n, provideI18n } from '../../core/i18n/i18n';
import Organization from './organization';

const URL = '/api/v1/organizations/current/language';

type User = { language: 'es' | 'en' | null; organizationLanguage: 'es' | 'en'; effectiveLanguage: 'es' | 'en' };
const admin: User = { language: null, organizationLanguage: 'es', effectiveLanguage: 'es' };

describe('Organization default language (LOC-001-S02)', () => {
  const user = signal<User>(admin);
  let fixture: ComponentFixture<Organization>;
  let http: HttpTestingController;
  let i18n: I18n;
  let toasts: { showSuccess: ReturnType<typeof vi.fn>; showError: ReturnType<typeof vi.fn> };

  const el = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === name) as HTMLButtonElement;
  const followers = () => el().querySelector('[data-testid="language-followers"]')?.textContent?.trim();
  const pressed = (name: string) => button(name).getAttribute('aria-pressed');

  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
    }
  };

  const click = async (name: string) => {
    button(name).click();
    await settle();
  };

  async function create(followerCount = 3) {
    fixture = TestBed.createComponent(Organization);
    await settle();
    http.expectOne(URL).flush({ defaultLanguage: 'es', followers: followerCount });
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    user.set(admin);
    toasts = { showSuccess: vi.fn(), showError: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toasts },
        {
          provide: Auth,
          useValue: {
            user,
            isAuthenticated: signal(true),
            patchUser: (fields: object) => user.update((u) => ({ ...u, ...fields })),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    i18n = TestBed.inject(I18n);
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'es';
  });

  it('@FR-LOC-001.3 shows the current default, its help text and who follows it', async () => {
    await create();

    expect(el().textContent).toContain('Idioma predeterminado');
    expect(el().textContent).toContain('Lo ven las personas que no han elegido un idioma en su perfil.');
    expect(followers()).toBe('3 personas siguen el idioma predeterminado.');
    expect(pressed('Español')).toBe('true');
    expect(pressed('English')).toBe('false');
    expect(button('Guardar cambios').disabled).toBe(true);
  });

  it.each([
    [0, 'Ninguna persona sigue el idioma predeterminado.'],
    [1, '1 persona sigue el idioma predeterminado.'],
  ])('words %i followers', async (count, text) => {
    await create(count);
    expect(followers()).toBe(text);
  });

  it('can save only a selection that differs', async () => {
    await create();
    await click('English');
    expect(button('Guardar cambios').disabled).toBe(false);

    await click('Español');
    expect(button('Guardar cambios').disabled).toBe(true);
  });

  it('@FR-LOC-001.4 saves, switches the admin who follows the default and refreshes the count', async () => {
    await create();
    await click('English');
    await click('Guardar cambios');

    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ defaultLanguage: 'en' });
    request.flush({ defaultLanguage: 'en', followers: 1 });
    // The English texts are a dynamic import, which takes as long as it takes.
    await vi.waitFor(() => expect(i18n.language()).toBe('en'), { timeout: 4000 });
    await settle();

    expect(user()).toEqual({ language: null, organizationLanguage: 'en', effectiveLanguage: 'en' });
    expect(i18n.language()).toBe('en');
    expect(followers()).toBe('1 person follows the default language.');
    expect(el().textContent).toContain("People who haven't chosen a language in their profile see this one.");
    expect(button('Save changes').disabled).toBe(true);
    expect(toasts.showSuccess).toHaveBeenCalledWith('Default language updated');
  });

  it('@FR-LOC-001.3 keeps the selection and the language when saving fails', async () => {
    await create();
    await click('English');
    await click('Guardar cambios');
    http.expectOne(URL).flush('no', { status: 500, statusText: 'Server error' });
    await settle();

    expect(pressed('English')).toBe('true');
    expect(button('Guardar cambios').disabled).toBe(false);
    expect(i18n.language()).toBe('es');
    expect(user()).toEqual(admin);
    expect(toasts.showError).toHaveBeenCalledWith('No se pudo guardar el idioma predeterminado');
  });

  it('offers a retry when loading fails', async () => {
    fixture = TestBed.createComponent(Organization);
    await settle();
    http.expectOne(URL).flush('no', { status: 500, statusText: 'Server error' });
    await settle();

    expect(el().textContent).toContain('No se pudo cargar el idioma de la organización.');
    await click('Reintentar');
    http.expectOne(URL).flush({ defaultLanguage: 'en', followers: 2 });
    await settle();

    expect(pressed('English')).toBe('true');
  });
});
