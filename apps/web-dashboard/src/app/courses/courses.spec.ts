import { provideI18n } from '../core/i18n/i18n';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import Store from '../core/store';
import Courses from './courses';

describe('Courses', () => {
  let component: Courses;
  let fixture: ComponentFixture<Courses>;

  beforeEach(async () => {
    const user = signal(null);
    await TestBed.configureTestingModule({
      imports: [Courses],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18n(),
        {
          provide: Auth,
          useValue: {
            user,
            userName: computed(() => ''),
            userInitials: computed(() => ''),
            userColor: computed(() => undefined),
            themePreference: computed(() => undefined),
            isAdmin: computed(() => false),
            isTeacher: computed(() => false),
            isStudent: computed(() => false),
            isParent: computed(() => false),
            hasPermission: () => false,
            logout: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Courses);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

// `value()` throws on a failed request: a failed list must not leave the rest of the page undrawn.
describe('Courses with a failed request', () => {
  const list = {
    data: [{ id: 'c1', name: 'Matemáticas 7A', color: '#123456' }],
    meta: { total: 1, page: 1, pageSize: 12, totalPages: 1 },
  };
  const homeroom = [{ group: { id: 'g1', name: '7°B' }, courses: [] }];
  const failure = { status: 500, statusText: 'Server Error' };

  let fixture: ComponentFixture<Courses>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Courses],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18n(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        {
          provide: Auth,
          useValue: {
            isTeacher: signal(true),
            isStudent: signal(false),
            isParent: signal(false),
            hasPermission: () => false,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Courses);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  const request = (url: string) => http.expectOne((req) => req.url === url);
  // A resource settles a microtask after the response.
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('says the course list failed, and still draws the heading, filters and homeroom courses', async () => {
    request('/api/v1/courses').flush(null, failure);
    await settle();
    request('/api/v1/courses/homeroom').flush(homeroom);
    await settle();

    expect(text()).toContain('Error al cargar cursos');
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent?.trim()).toBe('Cursos');
    expect((fixture.nativeElement as HTMLElement).querySelector('ui-table-toolbar input')).toBeTruthy();
    expect(text()).toContain('Cursos de 7°B');
  });

  it('still shows the course list when only the homeroom list fails', async () => {
    request('/api/v1/courses/homeroom').flush(null, failure);
    await settle();
    request('/api/v1/courses').flush(list);
    await settle();

    expect(text()).toContain('Matemáticas 7A');
    expect(text()).not.toContain('Error al cargar cursos');
    expect(text()).not.toContain('Eres docente consejero');
  });
});
