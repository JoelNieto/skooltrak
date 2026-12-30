import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Toast } from '#/ui';
import ClassGroupsForm from '../admin/forms/class-groups-form';
import AssignmentForm from '../assignments/assignment-form';
import Auth from '../auth/auth';
import GradeReport from '../students/grade-report';
import { meSchool } from '../testing/me-school';
import { provideI18n } from './i18n/i18n';
import { Sidebar } from './sidebar';
import Store from './store';

/** The pages that read the current school, fed only by what the sidebar gets from `GET /me/schools`. */
describe('Current school from /me/schools', () => {
  let http: HttpTestingController;

  // `whenStable` never settles with the sidebar's timers, so let microtasks and effects run by hand.
  const settle = async (fixture: ComponentFixture<unknown>) => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      TestBed.tick();
    }
  };

  const open = async <T>(component: Type<T>, inputs: Record<string, unknown> = {}) => {
    const fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await settle(fixture);
    return fixture;
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 'u1' }),
            userName: computed(() => ''),
            userInitials: computed(() => ''),
            userColor: computed(() => undefined),
            themePreference: computed(() => undefined),
            role: computed(() => undefined),
            isAdmin: computed(() => false),
            isTeacher: computed(() => false),
            isStudent: computed(() => false),
            isParent: computed(() => false),
            hasPermission: () => false,
            logout: vi.fn(),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);

    const sidebar = await open(Sidebar);
    http.expectOne('/api/v1/me/schools').flush([meSchool]);
    await settle(sidebar);
    expect(TestBed.inject(Store).currentSchool()).toEqual(meSchool);
  });

  it('the assignment form asks for the organization’s teachers', async () => {
    await open(AssignmentForm, { data: {} });
    http.expectOne('/api/v1/teachers/by-organization/o1');
  });

  it('the group form asks for the organization’s teachers', async () => {
    await open(ClassGroupsForm);
    http.expectOne('/api/v1/teachers/by-organization/o1');
  });

  it('the grade report asks for the school year’s periods', async () => {
    await open(GradeReport, { id: 'st1' });
    const request = http.expectOne((r) => r.url === '/api/v1/periods/by-year');
    expect(request.request.params.get('year')).toBe('2026');
    expect(request.request.params.get('schoolId')).toBe('s1');
  });
});
