import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { DeviceLanguage, LANGUAGE_COOKIE } from './device-language';
import { I18n, provideI18n } from './i18n/i18n';
import { LANGUAGE_STORAGE_KEY, LanguageService, SERVER_LANGUAGE, UserLanguage } from './language.service';

const URL = '/api/v1/auth/me/language';
const spanish: UserLanguage = { language: null, organizationLanguage: 'es', effectiveLanguage: 'es' };
const english: UserLanguage = { language: 'en', organizationLanguage: 'es', effectiveLanguage: 'en' };

const clearCookie = () => (document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`);
const noOrganization: UserLanguage = { language: null, organizationLanguage: null, effectiveLanguage: 'es' };

describe('LanguageService (LOC-001-S01)', () => {
  const authenticated = signal(true);
  const user = signal<UserLanguage | null>(spanish);
  let http: HttpTestingController;
  let service: LanguageService;
  let i18n: I18n;
  let toasts: { showError: ReturnType<typeof vi.fn> };

  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
    }
  };

  function create() {
    toasts = { showError: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toasts },
        {
          provide: Auth,
          useValue: {
            isAuthenticated: authenticated,
            user,
            patchUser: (fields: object) => user.update((u) => (u ? { ...u, ...fields } : u)),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    i18n = TestBed.inject(I18n);
    service = TestBed.inject(LanguageService);
  }

  beforeEach(() => {
    localStorage.clear();
    clearCookie();
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-PA']);
    authenticated.set(true);
    user.set(spanish);
    document.documentElement.lang = 'es';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    clearCookie();
  });

  it('shows the language /auth/me answers and remembers it', async () => {
    user.set(english);
    create();
    await settle();

    expect(i18n.language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });

  it('starts in the remembered language while the user loads', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    user.set(null);
    create();
    await service.ready();

    expect(i18n.language()).toBe('en');
  });

  it('@FR-LOC-001.2 applies a choice before the server answers, then keeps it', async () => {
    create();
    void service.choose('en');
    await settle();

    expect(i18n.language()).toBe('en');
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ language: 'en' });
    request.flush(english);
    await settle();

    expect(i18n.language()).toBe('en');
    expect(service.choice()).toBe('en');
  });

  it('@FR-LOC-001.4 goes back to the organization default with null', async () => {
    user.set(english);
    create();
    await settle();

    void service.choose(null);
    await settle();
    expect(i18n.language()).toBe('es');
    http.expectOne(URL).flush(spanish);
    await settle();

    expect(service.choice()).toBeNull();
  });

  it('@FR-LOC-001.2 brings the previous language back and says so when saving fails', async () => {
    create();
    void service.choose('en');
    await settle();
    http.expectOne(URL).flush('no', { status: 500, statusText: 'Server error' });
    await settle();

    expect(i18n.language()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(service.choice()).toBeNull();
    expect(toasts.showError).toHaveBeenCalledWith('No se pudo guardar el idioma');
  });

  it('@FR-LOC-001.4 follows a new organization default for someone with no choice', async () => {
    create();
    await service.organizationChanged('en');

    expect(user()).toEqual({ language: null, organizationLanguage: 'en', effectiveLanguage: 'en' });
    expect(i18n.language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('@FR-LOC-001.4 keeps the own choice when the organization default changes', async () => {
    user.set({ language: 'es', organizationLanguage: 'es', effectiveLanguage: 'es' });
    create();
    await service.organizationChanged('en');

    expect(service.organizationLanguage()).toBe('en');
    expect(i18n.language()).toBe('es');
  });

  it('lets the latest choice win, saving one at a time', async () => {
    create();
    void service.choose('en');
    await settle();
    void service.choose('es');
    await settle();
    expect(i18n.language()).toBe('es');

    // The second save waits for the first, so the server ends on the second.
    const first = http.expectOne(URL);
    first.flush(english);
    await settle();
    expect(i18n.language()).toBe('es');
    const second = http.expectOne(URL);
    expect(second.request.body).toEqual({ language: 'es' });
    second.flush({ ...spanish, language: 'es' });
    await settle();

    expect(i18n.language()).toBe('es');
    expect(service.choice()).toBe('es');
  });

  it('keeps quiet about a failed save that a later choice replaced', async () => {
    create();
    void service.choose('en');
    await settle();
    void service.choose(null);
    await settle();
    http.expectOne(URL).flush('no', { status: 500, statusText: 'Server error' });
    await settle();
    http.expectOne(URL).flush(spanish);
    await settle();

    expect(toasts.showError).not.toHaveBeenCalled();
  });

  it('goes back to the signed-out language on sign-out and forgets the saved one', async () => {
    user.set(english);
    create();
    await settle();

    authenticated.set(false);
    user.set(null);
    await settle();

    expect(i18n.language()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it('works with browser storage blocked', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    user.set(english);
    create();
    await settle();

    expect(i18n.language()).toBe('en');
  });

  describe('signed out and signing in (LOC-001-S05)', () => {
    const englishBrowser = () => vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US', 'en']);

    const signedOut = () => {
      authenticated.set(false);
      user.set(null);
    };

    it('follows the browser when signed out', async () => {
      englishBrowser();
      signedOut();
      create();
      await settle();

      expect(i18n.language()).toBe('en');
      expect(document.documentElement.lang).toBe('en');
    });

    it('keeps the language on screen until the account is known', async () => {
      englishBrowser();
      signedOut();
      create();
      await settle();

      authenticated.set(true);
      await settle();
      expect(i18n.language()).toBe('en');

      user.set(english);
      await settle();
      expect(i18n.language()).toBe('en');
    });

    it("@BR-LOC-001.2 shows the organization's default after signing in, whatever the switch said", async () => {
      signedOut();
      create();
      TestBed.inject(DeviceLanguage).choose('en');
      await settle();
      expect(i18n.language()).toBe('en');

      authenticated.set(true);
      user.set(spanish);
      await settle();
      expect(i18n.language()).toBe('es');
    });

    it('@BR-LOC-001.2 follows the signed-out rule with no choice and no organization', async () => {
      englishBrowser();
      user.set(noOrganization);
      create();
      await settle();

      expect(i18n.language()).toBe('en');
      expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    });

    it('keeps the own choice without an organization', async () => {
      englishBrowser();
      user.set({ language: 'es', organizationLanguage: null, effectiveLanguage: 'es' });
      create();
      await settle();

      expect(i18n.language()).toBe('es');
    });

    it('starts in the language the server rendered, until the switch is used', async () => {
      signedOut();
      TestBed.configureTestingModule({
        providers: [{ provide: TransferState, useFactory: () => transferred('en') }],
      });
      create();
      await service.ready();
      expect(i18n.language()).toBe('en');

      TestBed.inject(DeviceLanguage).choose('es');
      await settle();
      expect(i18n.language()).toBe('es');
    });
  });
});

function transferred(language: 'es' | 'en'): TransferState {
  const state = new TransferState();
  state.set(SERVER_LANGUAGE, language);
  return state;
}
