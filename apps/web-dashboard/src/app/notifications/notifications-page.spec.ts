import { Toast } from '#/ui';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { I18n, Language, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { NotificationsBadge } from './notifications-badge';
import NotificationsPage from './notifications-page';

const LIST = '/api/v1/notifications';

const item = (id: string, read: boolean, title: string) => ({
  id,
  type: 'GRADE_PUBLISHED',
  title,
  message: `message ${id}`,
  read,
  createdAt: '2026-12-27T15:00:00Z',
});

describe('NotificationsPage (LOC-001-S06)', () => {
  let fixture: ComponentFixture<NotificationsPage>;
  let http: HttpTestingController;
  let i18n: I18n;
  const showError = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const textOf = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const button = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === name) as HTMLButtonElement;

  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
    }
  };

  const speak = async (language: Language) => {
    await i18n.load(language);
    i18n.activate(language);
    await settle();
  };

  const answer = async (notifications: ReturnType<typeof item>[], unread: number) => {
    http.expectOne(LIST).flush({ notifications, unread });
    await settle();
  };

  beforeEach(async () => {
    // The English dictionary is a lazy chunk: loaded up front so that `settle` is not racing its first transform.
    await import('../core/i18n/en');
    showError.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: { showError } },
        { provide: NotificationsBadge, useValue: { refresh: vi.fn(), unread: signal(0) } },
      ],
    });
    TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    i18n = TestBed.inject(I18n);
    fixture = TestBed.createComponent(NotificationsPage);
    await settle();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('is in Spanish as before', async () => {
    await answer([item('n1', false, 'Nueva calificación'), item('n2', true, 'Ausencia registrada')], 1);

    expect(textOf()).toContain('Notificaciones');
    expect(textOf()).toContain('1 sin leer');
    expect(textOf()).toContain('Inicio');
    expect(button('Marcar todo como leído')).toBeTruthy();
    expect(el().querySelector('ul')?.getAttribute('aria-label')).toBe('Notificaciones');
    const rows = el().querySelectorAll('li button');
    expect(rows[0].getAttribute('aria-label')).toBe('Sin leer: Nueva calificación');
    expect(rows[0].textContent).toContain('Nueva');
    expect(rows[1].getAttribute('aria-label')).toBe('Ausencia registrada');
  });

  it('@FR-LOC-001.7 asks again and shows everything in English when the language changes', async () => {
    await answer([item('n1', false, 'Nueva calificación')], 1);

    await speak('en');
    const request = http.expectOne(LIST);
    expect(request.request.headers.get('Accept-Language')).toBe('en');
    request.flush({ notifications: [item('n1', false, 'New grade'), item('n2', false, 'Absence recorded')], unread: 2 });
    await settle();

    expect(el().querySelector('h1')?.textContent?.trim()).toBe('Notifications');
    expect(textOf()).toContain('2 unread');
    expect(button('Mark all as read')).toBeTruthy();
    expect(el().querySelector('ul')?.getAttribute('aria-label')).toBe('Notifications');
    expect(el().querySelector('li button')?.getAttribute('aria-label')).toBe('Unread: New grade');
    expect(textOf()).toContain('Dec 27, 2026');
  });

  it('@FR-LOC-001.7 has its empty state in both languages', async () => {
    await answer([], 0);
    expect(textOf()).toContain('Estás al día.');
    expect(textOf()).toContain('Sin notificaciones');
    expect(textOf()).toContain('Aquí verás los avisos que te envíe la plataforma.');

    await speak('en');
    await answer([], 0);
    expect(textOf()).toContain('You’re all caught up.');
    expect(textOf()).toContain('No notifications');
    expect(textOf()).toContain('Notices from the platform will show here.');
  });

  it('@FR-LOC-001.7 has its load error in both languages', async () => {
    http.expectOne(LIST).flush('', { status: 500, statusText: 'Error' });
    await settle();
    expect(textOf()).toContain('No se pudieron cargar tus notificaciones');
    expect(textOf()).toContain('Inténtalo de nuevo más tarde.');
    expect(textOf()).not.toContain('Estás al día.');

    await speak('en');
    http.expectOne(LIST).flush('', { status: 500, statusText: 'Error' });
    await settle();
    expect(textOf()).toContain('Couldn’t load your notifications');
    expect(textOf()).toContain('Try again later.');
    expect(textOf()).not.toContain('You’re all caught up.');
  });

  it('@FR-LOC-001.7 says in the reader’s language that marking failed', async () => {
    await speak('en');
    // The first request was sent in Spanish and is cancelled by the switch.
    const [current] = http.match(LIST).filter((r) => !r.cancelled);
    current.flush({ notifications: [item('n1', false, 'New grade')], unread: 1 });
    await settle();

    button('Mark all as read').click();
    http.expectOne(`${LIST}/read`).flush('', { status: 500, statusText: 'Error' });
    await settle();
    expect(showError).toHaveBeenLastCalledWith('Couldn’t mark the notifications as read');

    (el().querySelector('li button') as HTMLButtonElement).click();
    http.expectOne(`${LIST}/n1/read`).flush('', { status: 500, statusText: 'Error' });
    await settle();
    expect(showError).toHaveBeenLastCalledWith('Couldn’t mark the notification as read');
  });

  describe('a quiz notification @FR-ACA-004.21', () => {
    const LINK = '/quizzes/q1/take?org=o1';
    const quiz = (change: object = {}) => ({
      ...item('n1', false, 'Nuevo quiz'),
      type: 'QUIZ_SCHEDULED',
      link: LINK,
      ...change,
    });
    const row = () => el().querySelector('ul[aria-label] > li > *') as HTMLElement;
    let navigate: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    });

    const opened = () => navigate.mock.calls.map(([url]: unknown[]) => String(url));

    it.each(['QUIZ_SCHEDULED', 'QUIZ_RESULTS', 'QUIZ_MORE_TIME', 'QUIZ_NEW_CHANCE'])('is a link: %s marks it read and goes to the quiz', async (type) => {
      await answer([quiz({ type })], 1);
      expect(row().tagName).toBe('A');
      expect(row().getAttribute('href')).toBe(LINK);
      expect(row().getAttribute('aria-label')).toBe('Sin leer: Nuevo quiz');

      row().click();
      // The quiz opens without waiting for the server.
      expect(opened()).toEqual([LINK]);
      http.expectOne(`${LIST}/n1/read`).flush({ updated: 1 });
      await settle();
      expect(TestBed.inject(NotificationsBadge).refresh).toHaveBeenCalled();
    });

    it('goes there also when marking fails', async () => {
      await answer([quiz()], 1);
      row().click();
      http.expectOne(`${LIST}/n1/read`).flush('', { status: 500, statusText: 'Error' });
      await settle();

      expect(opened()).toEqual([LINK]);
      expect(showError).toHaveBeenLastCalledWith('No se pudo marcar la notificación como leída');
    });

    it('goes there when already read, marking nothing', async () => {
      await answer([quiz({ read: true })], 0);
      row().click();

      expect(opened()).toEqual([LINK]);
      http.expectNone(`${LIST}/n1/read`);
    });

    it('is marked read when opened in another tab with the middle button', async () => {
      await answer([quiz()], 1);
      row().dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true }));

      http.expectOne(`${LIST}/n1/read`).flush({ updated: 1 });
    });

    it('leaves the other buttons of the mouse alone', async () => {
      await answer([quiz()], 1);
      const press = new MouseEvent('auxclick', { button: 2, bubbles: true, cancelable: true });
      row().dispatchEvent(press);

      expect(press.defaultPrevented).toBe(false);
      http.expectNone(`${LIST}/n1/read`);
    });

    it.each([
      ['another type', { type: 'GRADE_PUBLISHED' }],
      ['no link', { link: null }],
      ['an address elsewhere', { link: 'https://example.com/quizzes' }],
      ['a protocol-relative address', { link: '//example.com/quizzes' }],
      ['a backslash address', { link: '/\\example.com' }],
    ])('stays a button with %s', async (_, change) => {
      await answer([quiz(change)], 1);
      expect(row().tagName).toBe('BUTTON');

      row().click();
      http.expectOne(`${LIST}/n1/read`).flush({ updated: 1 });
      expect(opened()).toEqual([]);
    });
  });
});
