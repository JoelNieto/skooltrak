import { provideI18n } from '../core/i18n/i18n';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Store from '../core/store';
import { CourseFilterState } from './course-filters';

describe('CourseFilterState (ACA-002 BR .12)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideI18n()],
    });
  });

  const create = (full: boolean) =>
    TestBed.runInInjectionContext(() => new CourseFilterState({ full, sortKeys: ['name'], pageSizes: [12, 24, 48] }));

  it('gives admins the whole set of filters', () => {
    const { query } = create(true);
    expect(Object.keys(query.filterValues()).sort()).toEqual(
      ['area', 'degreeId', 'needs', 'studyPlanId', 'subjectId', 'teacherId'].sort(),
    );
    expect(query.pageSize()).toBe(12);
  });

  it('leaves Docente and Necesitan atención out for everyone else, so they never reach the URL or the API', () => {
    const { query } = create(false);
    expect(Object.keys(query.filterValues()).sort()).toEqual(['area', 'degreeId', 'studyPlanId', 'subjectId']);
    expect('teacherId' in query.filters).toBe(false);
    expect('needs' in query.filters).toBe(false);
  });

  it('shows no "Necesitan atención" chips to teachers, whatever the counts', () => {
    const state = create(false);
    TestBed.inject(HttpTestingController); // facets stay unanswered: no school yet
    expect(state.attention()).toEqual([]);
    expect(state.namedTeacherId()).toBe('');
  });

  it('holds the quick-chip row (pending) until the first counts arrive, so the list does not jump', () => {
    expect(create(true).facetsPending()).toBe(true);
  });

  describe('requests of the filter lists', () => {
    const LISTS = [
      '/api/v1/study-plans/by-school',
      '/api/v1/degrees/by-school',
      '/api/v1/subjects',
      '/api/v1/teachers',
    ];

    beforeEach(() => {
      TestBed.overrideProvider(Store, { useValue: { currentSchoolId: signal('s1') } });
    });

    const build = (enabled: boolean) =>
      TestBed.runInInjectionContext(
        () => new CourseFilterState({ full: true, sortKeys: ['name'], enabled: () => enabled }),
      );

    it('asks for nothing when the page holds the filters back (students and parents)', () => {
      build(false);
      TestBed.tick();
      expect(TestBed.inject(HttpTestingController).match(() => true)).toEqual([]);
    });

    it('offers empty lists, without throwing or clearing the chosen plan, when they fail', async () => {
      const state = build(true);
      state.query.filters.degreeId.set('d1');
      state.query.filters.studyPlanId.set('p1');
      state.query.filters.subjectId.set('su1');
      state.query.filters.teacherId.set('t1');
      TestBed.tick();

      const http = TestBed.inject(HttpTestingController);
      for (const url of LISTS) {
        http.expectOne((req) => req.url === url).flush(null, { status: 403, statusText: 'Forbidden' });
      }

      await new Promise((resolve) => setTimeout(resolve)); // a resource settles a microtask after the response
      expect(() => TestBed.tick()).not.toThrow();
      expect(state.degreeOptions()).toEqual([]);
      expect(state.planOptions()).toEqual([]);
      expect(state.selectedDegreeName()).toBe('');
      expect(state.selectedStudyPlanName()).toBe('');
      expect(state.selectedSubjectName()).toBe('');
      expect(state.teacherChipLabel()).toBe('Docente: ');
      expect(state.query.filters.studyPlanId()).toBe('p1');
    });
  });
});
