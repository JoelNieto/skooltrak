import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Toast } from '#/ui';
import { provideI18n } from '../core/i18n/i18n';
import Store from '../core/store';
import AssignmentForm from './assignment-form';

const COURSE = 'cmcrs0000000000000000001';

async function setup() {
  TestBed.configureTestingModule({
    imports: [AssignmentForm],
    providers: [
      provideI18n(),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
      {
        provide: Store,
        useValue: {
          currentSchoolId: signal('s1'),
          currentOrganizationId: signal('o1'),
          currentTeacher: signal({ id: 't1' }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(AssignmentForm);
  fixture.componentRef.setInput('data', { courseId: COURSE });
  fixture.detectChanges();
  TestBed.tick();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/api/v1/courses/by-school/s1').flush([{ id: COURSE, name: 'Español 7°' }]);
  http.expectOne('/api/v1/teachers/by-organization/o1').flush([{ id: 't1', name: 'Ana Pérez' }]);
  http.expectOne(`/api/v1/class-groups/by-course/${COURSE}`).flush([
    { id: 'g1', name: '7°A' },
    { id: 'g2', name: '7°B' },
  ]);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, http };
}

describe('AssignmentForm', () => {
  it('prefills course and teacher and builds one date per group', async () => {
    const { fixture } = await setup();
    const form = fixture.componentInstance.form;
    expect(form.courseId().value()).toBe(COURSE);
    expect(form.teacherId().value()).toBe('t1');
    expect(form.type().value()).toBe('HOMEWORK');
    expect(form.groupDates().value().map((g) => g.classGroupId)).toEqual(['g1', 'g2']);
  });

  it('copies the first group date to every group', async () => {
    const { fixture } = await setup();
    const c = fixture.componentInstance;
    c.form.groupDates[0].date().value.set('2099-03-01T09:30');
    c.applyFirstDateToAll();
    expect(c.form.groupDates().value().map((g) => g.date)).toEqual(['2099-03-01T09:30', '2099-03-01T09:30']);
  });

  it('posts the earliest group date as the assignment date', async () => {
    const { fixture, http } = await setup();
    const c = fixture.componentInstance;
    c.form.title().value.set('Lectura');
    c.form.groupDates[0].date().value.set('2099-03-05T08:00');
    c.form.groupDates[1].date().value.set('2099-03-02T08:00');
    const done = c.onSubmit();
    const req = http.expectOne('/api/v1/assignments');
    expect(req.request.body.date).toBe(new Date('2099-03-02T08:00').toISOString());
    expect(req.request.body.groupDates).toHaveLength(2);
    req.flush({});
    await done;
    expect(c.saving()).toBe(false);
  });
});
