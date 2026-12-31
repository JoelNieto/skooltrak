import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { I18n, provideI18n } from './i18n/i18n';
import { translatedTitle, TranslatedTitleStrategy } from './title.strategy';

@Component({ template: '' })
class Page {}

describe('TranslatedTitleStrategy (LOC-001-S05)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([
          { path: 'login', component: Page, data: translatedTitle('login.title') },
          { path: 'plain', component: Page, title: 'Mi horario | Skooltrak' },
        ]),
        { provide: TitleStrategy, useExisting: TranslatedTitleStrategy },
      ],
    });
  });
  afterEach(() => (document.documentElement.lang = 'es'));

  it('writes the translated title and follows a language switch', async () => {
    const router = TestBed.inject(Router);
    const title = TestBed.inject(Title);
    await router.navigateByUrl('/login');
    expect(title.getTitle()).toBe('Inicio de sesión | Skooltrak');

    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    TestBed.tick();
    expect(title.getTitle()).toBe('Sign in | Skooltrak');
  });

  it('leaves a plain title as it is, also after a switch', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/login');
    await router.navigateByUrl('/plain');
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    TestBed.tick();

    expect(TestBed.inject(Title).getTitle()).toBe('Mi horario | Skooltrak');
  });

  it('covers every signed-out route', () => {
    const titled = DASHBOARD_ROUTES.filter((route) => route.data?.['titleKey']).map((route) => route.path);
    expect(titled).toEqual([
      'login',
      'register',
      'forgot-password',
      'reset-password',
      'accept-invitation/:id',
      'invitacion/:token',
      'auth/magic-link',
      'auth/magic-link-callback',
      'onboarding/connect-child',
      // ACA-004: signed in, but outside the shell, so it is titled here too.
      'quizzes/:id/take',
      '**',
    ]);
  });
});
