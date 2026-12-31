import { Toast } from '#/ui';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DeviceLanguage, LANGUAGE_COOKIE } from '../core/device-language';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Auth from './auth';
import { LanguageSwitch } from './language-switch';

describe('LanguageSwitch (FR-LOC-001.5)', () => {
  const authenticated = signal(false);
  const showError = vi.fn();
  let fixture: ComponentFixture<LanguageSwitch>;

  const element = () => fixture.nativeElement as HTMLElement;
  const buttons = () => Array.from(element().querySelectorAll('button'));
  const clearCookie = () => (document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`);

  beforeEach(() => {
    clearCookie();
    authenticated.set(false);
    showError.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        { provide: Auth, useValue: { isAuthenticated: authenticated } },
        { provide: Toast, useValue: { showError } },
      ],
    });
    fixture = TestBed.createComponent(LanguageSwitch);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearCookie();
    document.documentElement.lang = 'es';
  });

  it('offers ES and EN, named in their own language', () => {
    expect(buttons().map((b) => [b.textContent?.trim(), b.getAttribute('aria-label'), b.lang])).toEqual([
      ['ES', 'Español', 'es'],
      ['EN', 'English', 'en'],
    ]);
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(element().querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Idioma');
  });

  it('saves the choice on the device once the texts are there', async () => {
    await fixture.componentInstance.choose('en');

    expect(TestBed.inject(DeviceLanguage).choice()).toBe('en');
    expect(document.cookie).toContain('skooltrak-lang=en');
  });

  it('keeps the language, saves nothing and says so when English cannot be downloaded', async () => {
    vi.spyOn(TestBed.inject(I18n), 'load').mockResolvedValue(false);

    await fixture.componentInstance.choose('en');

    expect(TestBed.inject(DeviceLanguage).choice()).toBeNull();
    expect(TestBed.inject(I18n).language()).toBe('es');
    expect(showError).toHaveBeenCalledWith('No se pudo cambiar el idioma. Inténtalo de nuevo.');
  });

  it('@FR-LOC-001.1 shows for someone signed in where the screen asks for the account switch', () => {
    authenticated.set(true);
    fixture.componentRef.setInput('account', true);
    fixture.detectChanges();

    expect(buttons().map((b) => b.textContent?.trim())).toEqual(['ES', 'EN']);
    expect(element().classList).not.toContain('hidden');
  });

  it('renders nothing for someone signed in', () => {
    authenticated.set(true);
    fixture.detectChanges();

    expect(buttons()).toEqual([]);
    expect(element().classList).toContain('hidden');
  });
});
