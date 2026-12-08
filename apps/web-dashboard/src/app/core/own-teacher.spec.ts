import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { OwnTeacher } from './own-teacher';

function setup(opts: { id?: string; parent?: boolean }) {
  const user = signal(opts.id ? { id: opts.id } : null);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Auth, useValue: { user, isParent: computed(() => !!opts.parent), isStudent: computed(() => false) } },
    ],
  });
  return { service: TestBed.inject(OwnTeacher), http: TestBed.inject(HttpTestingController) };
}

describe('OwnTeacher', () => {
  it('exposes the link to the caller teacher profile', async () => {
    const { service, http } = setup({ id: 'u1' });
    TestBed.tick();
    http.expectOne('/api/v1/teachers/me').flush({ id: 'T1' });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(service.link()).toEqual(['/teachers', 'T1']);
    // The account menu opens the teacher's own form (PPL-003-S04).
    expect(service.formLink()).toEqual(['/profile/teacher']);
  });

  it('keeps reading only the id when /teachers/me returns the whole own profile', async () => {
    const { service, http } = setup({ id: 'u1' });
    TestBed.tick();
    http.expectOne('/api/v1/teachers/me').flush({ id: 'T1', firstName: 'Ana', sections: { edit: 'self' }, private: { documentId: 'x' } });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(service.id()).toBe('T1');
  });

  it('has no link when the user has no teacher profile (404)', async () => {
    const { service, http } = setup({ id: 'u1' });
    TestBed.tick();
    http.expectOne('/api/v1/teachers/me').flush(null, { status: 404, statusText: 'Not Found' });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(service.link()).toBeNull();
    expect(service.formLink()).toBeNull();
  });

  it('does not ask for parents', () => {
    const { service, http } = setup({ id: 'u1', parent: true });
    TestBed.tick();
    http.expectNone('/api/v1/teachers/me');
    expect(service.link()).toBeNull();
  });
});
