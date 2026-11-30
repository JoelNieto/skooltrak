import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import Store from '../core/store';
import Assignment from './assignment';

const DETAIL = {
  id: 'cmasg0000000000000000001',
  title: 'Lectura del capítulo 3',
  details: '<p>Lean y resuman.</p>',
  type: 'HOMEWORK',
  date: '2099-01-10T13:00:00Z',
  requireSubmission: false,
  course: { id: 'cmcrs0000000000000000001', name: 'Español 7°', color: 'BLUE' },
  teacher: { firstName: 'Ana', fatherName: 'Pérez', userId: 'u1' },
  dates: [
    { id: 'd1', date: '2099-01-10T13:00:00Z', classGroup: { id: 'g1', name: '7°A' } },
    { id: 'd2', date: '2099-01-12T13:00:00Z', classGroup: { id: 'g2', name: '7°B' } },
  ],
  channel: { id: 'ch1', closesAt: null, archivedAt: null },
};

async function setup(role: 'TEACHER' | 'PARENT') {
  TestBed.configureTestingModule({
    imports: [Assignment],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: Auth,
        useValue: {
          isAdmin: computed(() => false),
          isTeacher: computed(() => role === 'TEACHER'),
          isStudent: computed(() => false),
          isParent: computed(() => role === 'PARENT'),
        },
      },
      { provide: Store, useValue: { currentSchool: signal({ timezone: 'America/Panama' }) } },
    ],
  });
  const fixture = TestBed.createComponent(Assignment);
  fixture.componentRef.setInput('id', DETAIL.id);
  fixture.detectChanges();
  TestBed.inject(HttpTestingController).expectOne(`/api/v1/assignments/${DETAIL.id}`).flush(DETAIL);
  await fixture.whenStable();
  return fixture;
}

describe('Assignment detail', () => {
  it('shows type, teacher and one due date per group', async () => {
    const fixture = await setup('TEACHER');
    const vm = fixture.componentInstance.vm();
    expect(vm?.type.label).toBe('Tarea');
    expect(vm?.teacher).toEqual({ name: 'Ana Pérez', initials: 'AP' });
    expect(vm?.dueRows.map((r) => r.group)).toEqual(['7°A', '7°B']);
    expect(vm?.next?.group).toBe('7°A');
    expect(vm?.hasDetails).toBe(true);
    expect(vm?.channel).toEqual({ id: 'ch1', closed: false });
  });

  it('hides the Q&A channel from parents (students-only audience)', async () => {
    const fixture = await setup('PARENT');
    expect(fixture.componentInstance.vm()?.channel).toBeNull();
  });
});
