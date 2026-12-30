import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import MyCoursesPage from './my-courses';

describe('MyCoursesPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MyCoursesPage],
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { isParent: signal(true), hasPermission: () => false } },
      ],
    });
  });

  it('says the courses could not be loaded when a parent’s children list fails', async () => {
    const fixture = TestBed.createComponent(MyCoursesPage);
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    http.expectOne('/api/v1/home/parent/children').flush(null, { status: 500, statusText: 'Server Error' });
    // A resource settles a microtask after the response.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(el.textContent).toContain('No se pudieron cargar tus cursos');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Cursos');
    expect(el.textContent).not.toContain('Sin hijos vinculados');
    http.expectNone((req) => req.url === '/api/v1/courses/mine');
  });
});
