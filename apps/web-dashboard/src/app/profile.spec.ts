import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from './auth/auth';
import { provideI18n } from './core/i18n/i18n';
import { OwnStudent } from './core/own-student';
import { OwnTeacher } from './core/own-teacher';
import Profile from './profile';

const ada = {
  id: 'u1',
  firstName: 'Ada',
  lastName: 'Admin',
  email: 'ada@skooltrak.test',
  image: '',
  themePreference: 'system',
  language: null as string | null,
  organizationLanguage: 'es',
  effectiveLanguage: 'es',
};

describe('Profile language (LOC-001-S01)', () => {
  const user = signal<typeof ada | null>(ada);
  let fixture: ComponentFixture<Profile>;
  let http: HttpTestingController;

  const el = () => fixture.nativeElement as HTMLElement;
  const firstName = () => el().querySelector('#firstName') as HTMLInputElement;
  const button = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === name) as HTMLButtonElement;

  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
    }
  };

  const type = async (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await settle();
  };

  beforeEach(async () => {
    // The English dictionary is a lazy chunk: loaded up front so that `settle` is not racing its first transform.
    await import('./core/i18n/en');
    localStorage.clear();
    user.set(ada);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OwnTeacher, useValue: { link: signal(null) } },
        { provide: OwnStudent, useValue: { link: signal(null) } },
        {
          provide: Auth,
          useValue: {
            user,
            isAuthenticated: signal(true),
            isUserLoading: signal(false),
            userName: computed(() => 'Ada Admin'),
            userInitials: computed(() => 'AA'),
            role: computed(() => 'PARENT'),
            patchUser: (fields: object) => user.update((u) => (u ? { ...u, ...fields } : u)),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Profile);
    await settle();
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'es';
  });

  it('@FR-LOC-001.1 offers both languages and the organization default, which is selected', () => {
    expect(button('Español').getAttribute('aria-pressed')).toBe('false');
    expect(button('English').getAttribute('aria-pressed')).toBe('false');
    expect(button('Usar el idioma de la organización (Español)').getAttribute('aria-pressed')).toBe('true');
  });

  it('@FR-LOC-001.2 switches the page and keeps what was typed, before and after the save', async () => {
    await type(firstName(), 'Adela');

    button('English').click();
    await settle();

    expect(el().textContent).toContain('Personal information');
    expect(el().textContent).toContain('Guardian');
    expect(el().textContent).toContain('Translation is in progress. Some screens are still in Spanish.');
    expect(button("Use the organization's language (Spanish)")).toBeTruthy();
    expect(firstName().value).toBe('Adela');

    http
      .expectOne('/api/v1/auth/me/language')
      .flush({ language: 'en', organizationLanguage: 'es', effectiveLanguage: 'en' });
    await settle();

    expect(firstName().value).toBe('Adela');
    expect(button('English').getAttribute('aria-pressed')).toBe('true');
  });

  it('takes a change made to the account, and only that field', async () => {
    await type(firstName(), 'Adela');

    user.set({ ...ada, lastName: 'Byron', themePreference: 'dark' });
    await settle();

    expect(firstName().value).toBe('Adela');
    expect((el().querySelector('#lastName') as HTMLInputElement).value).toBe('Byron');
  });

  it('translates a validation message already on screen', async () => {
    await type(firstName(), '');
    expect(el().textContent).toContain('Los nombres son requeridos');

    button('English').click();
    await settle();

    expect(el().textContent).toContain('First name is required');
    expect(el().textContent).not.toContain('Los nombres son requeridos');
  });
});
