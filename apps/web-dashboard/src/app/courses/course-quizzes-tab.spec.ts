import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideI18n } from '../core/i18n/i18n';
import Auth from '../auth/auth';
import Store from '../core/store';
import { ParentContext } from '../parent/parent-context.service';
import Course from './course';

const COURSE = '/api/v1/courses/c1';
const QUIZZES = '/api/v1/quizzes';
const page = {
  data: [
    {
      id: 'q1',
      title: 'Fracciones',
      course: { id: 'c1', name: 'Mate 7' },
      questionCount: 2,
      totalPoints: 2,
      state: 'DRAFT',
      updatedAt: '2026-12-30T17:00:00Z',
    },
  ],
  meta: { total: 1, page: 1, pageSize: 10, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
};

describe('A course’s Quizzes tab @FR-ACA-004.20', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let permissions: string[];

  const element = () => harness.routeNativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const tabs = () => [...element().querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());
  const tab = (name: string) =>
    [...element().querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.trim() === name);
  const lists = () => http.match((r) => r.url === QUIZZES);

  const open = async (url = '/courses/c1', viewer = 'STAFF') => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, Course);
    await settle();
    http.expectOne(COURSE).flush({
      id: 'c1',
      name: 'Mate 7',
      code: 'M7',
      color: 'primary',
      studyPlan: {},
      viewer: { kind: viewer, student: null },
    });
    await settle();
  };

  beforeEach(() => {
    permissions = ['MANAGE_QUIZZES'];
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([{ path: 'courses/:id', component: Course }], withComponentInputBinding()),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: ParentContext, useValue: { selectedChild: signal(null) } },
        {
          provide: Auth,
          useValue: {
            user: signal(null),
            isAdmin: computed(() => false),
            isTeacher: computed(() => true),
            isParent: computed(() => false),
            isStudent: computed(() => false),
            hasPermission: (p: string) => permissions.includes(p),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('comes after Archivos and asks for the quizzes only once opened', async () => {
    await open();
    expect(tabs().indexOf('Quizzes')).toBe(tabs().indexOf('Archivos') + 1);
    expect(lists()).toHaveLength(0);

    tab('Quizzes')?.click();
    await settle();
    const [request] = lists();
    expect(request.request.params.get('courseId')).toBe('c1');
    expect(request.request.params.get('schoolId')).toBe('s1');
    // The course is fixed, so there are no courses to choose from.
    http.expectNone((r) => r.url === '/api/v1/courses');
    request.flush(page);
    await settle();

    const panel = element().querySelector('app-course-quizzes') as HTMLElement;
    expect(panel.querySelector('[data-testid="quiz-row"]')?.textContent).toContain('Fracciones');
    expect(panel.querySelector('thead')?.textContent).not.toContain('Curso');
    expect(panel.querySelector('[data-testid="quiz-row"]')?.textContent).not.toContain('Mate 7');
    expect([...panel.querySelectorAll('option')].map((o) => o.textContent?.trim())).not.toContain('Curso');
    expect(panel.querySelector('input[type="search"], [role="searchbox"]')?.getAttribute('placeholder')).toBe(
      'Buscar por título',
    );
    const create = [...panel.querySelectorAll('a')].find((a) => a.textContent?.trim() === 'Nuevo quiz');
    expect(create?.getAttribute('href')).toBe('/quizzes/new?course=c1');
  });

  it('opens with `?section=quizzes`, and keeps the list’s state out of the address', async () => {
    await open('/courses/c1?section=quizzes');
    expect(tab('Quizzes')?.getAttribute('aria-selected')).toBe('true');
    const [request] = lists();
    request.flush(page);
    await settle();

    element().querySelector<HTMLElement>('th button')?.click();
    await settle();
    expect(lists()[0].request.params.get('orderBy')).toBe('title');
    expect(TestBed.inject(Router).url).toBe('/courses/c1?section=quizzes');
  });

  it.each([
    ['a teacher without MANAGE_QUIZZES', 'STAFF', []],
    ['a student', 'STUDENT', ['MANAGE_QUIZZES']],
    ['another course’s homeroom teacher', 'HOMEROOM', ['MANAGE_QUIZZES']],
  ])('is not there for %s', async (_, viewer, granted) => {
    permissions = granted as string[];
    await open('/courses/c1?section=quizzes', viewer as string);

    expect(tabs()).not.toContain('Quizzes');
    expect(element().querySelector('app-course-quizzes')).toBeNull();
    expect(lists()).toHaveLength(0);
  });
});
