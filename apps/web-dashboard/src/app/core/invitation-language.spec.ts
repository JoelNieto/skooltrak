import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import Auth from '../auth/auth';
import { I18n, provideI18n } from './i18n/i18n';
import { forgetInvitationLanguage, invitationLinkLanguage } from './invitation-language';
import { LanguageService } from './language.service';

@Component({ template: '' })
class Page {}

describe('?lang= on an invitation link (LOC-001-S05)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-PA']);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        { provide: Auth, useValue: { isAuthenticated: () => false, user: () => null } },
        provideRouter([
          {
            path: 'invite',
            component: Page,
            canActivate: [invitationLinkLanguage],
            canDeactivate: [forgetInvitationLanguage],
          },
          { path: 'login', component: Page },
        ]),
      ],
    });
    TestBed.inject(LanguageService);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = 'es';
  });

  const open = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    return TestBed.inject(I18n).language();
  };

  it('is applied by the time the page opens, and forgotten on leaving it', async () => {
    await TestBed.inject(Router).navigateByUrl('/invite?lang=en');
    expect(TestBed.inject(I18n).language()).toBe('en');

    expect(await open('/login')).toBe('es');
  });

  it('ignores a value that is not a language', async () => {
    expect(await open('/invite?lang=fr')).toBe('es');
  });
});
