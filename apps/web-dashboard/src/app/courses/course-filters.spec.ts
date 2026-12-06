import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CourseFilterState } from './course-filters';

describe('CourseFilterState (ACA-002 BR .12)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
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
});
