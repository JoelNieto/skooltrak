import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { OwnTeacher } from '../core/own-teacher';
import Store from '../core/store';
import Assignment from './assignment';

const DETAIL = {
  id: 'cmasg0000000000000000001',
  key: 'ESP7-3',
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

const toast = { showSuccess: vi.fn(), showError: vi.fn() };

async function setup(role: 'TEACHER' | 'PARENT', routeParam: string = DETAIL.id, schoolId: string | null = null) {
  TestBed.configureTestingModule({
    imports: [Assignment],
    providers: [
      provideI18n(),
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
      { provide: Store, useValue: { currentSchool: signal({ timezone: 'America/Panama' }), currentSchoolId: signal(schoolId) } },
      { provide: Toast, useValue: toast },
      { provide: OwnTeacher, useValue: { id: signal('t1') } },
    ],
  });
  const fixture = TestBed.createComponent(Assignment);
  fixture.componentRef.setInput('id', routeParam);
  fixture.detectChanges();
  return fixture;
}

async function loaded(role: 'TEACHER' | 'PARENT') {
  const fixture = await setup(role);
  TestBed.inject(HttpTestingController).expectOne(`/api/v1/assignments/${DETAIL.id}`).flush(DETAIL);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('Assignment detail', () => {
  it('shows type, teacher and one due date per group', async () => {
    const fixture = await loaded('TEACHER');
    const vm = fixture.componentInstance.vm();
    expect(vm?.type.label).toBe('Tarea');
    expect(vm?.teacher).toEqual({ name: 'Ana Pérez', initials: 'AP' });
    expect(vm?.dueRows.map((r) => r.group)).toEqual(['7°A', '7°B']);
    expect(vm?.next?.group).toBe('7°A');
    expect(vm?.hasDetails).toBe(true);
    expect(vm?.channel).toEqual({ id: 'ch1', closed: false });
  });

  it('hides the Q&A channel from parents (students-only audience)', async () => {
    const fixture = await loaded('PARENT');
    expect(fixture.componentInstance.vm()?.channel).toBeNull();
  });

  it('shows the key above the title and copies it @FR-ACA-003.2', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fixture = await loaded('TEACHER');
    // The page body sits in a @defer block (not rendered in unit tests): check the model and the action.
    expect(fixture.componentInstance.vm()?.assignment.key).toBe('ESP7-3');
    await (fixture.componentInstance as unknown as { copyKey(key: string): Promise<void> }).copyKey('ESP7-3');
    expect(writeText).toHaveBeenCalledWith('ESP7-3');
    expect(toast.showSuccess).toHaveBeenCalledWith('Clave copiada');
  });
});

describe('Assignment detail by key (ACA-003 FR .3)', () => {
  it('loads /assignments/mat7-12 through the key endpoint, with the selected school', async () => {
    const fixture = await setup('PARENT', 'mat7-12', 'sch-1');
    const req = TestBed.inject(HttpTestingController).expectOne('/api/v1/assignments/by-key/mat7-12?schoolId=sch-1');
    req.flush({ ...DETAIL, key: 'MAT7-12' });
    await fixture.whenStable();
    expect(fixture.componentInstance.vm()?.assignment.key).toBe('MAT7-12');
  });

  it('shows "Asignación no encontrada" when the key answers 404', async () => {
    const fixture = await setup('PARENT', 'MAT7-12');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/assignments/by-key/MAT7-12')
      .flush({ message: 'Asignación no encontrada' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect((fixture.componentInstance as unknown as { notFound(): boolean }).notFound()).toBe(true);
  });

  it('still loads an id through the id endpoint', async () => {
    const fixture = await setup('TEACHER', 'cmasg0000000000000000001');
    TestBed.inject(HttpTestingController).expectOne('/api/v1/assignments/cmasg0000000000000000001').flush(DETAIL);
    await fixture.whenStable();
    expect(fixture.componentInstance.vm()?.assignment.id).toBe(DETAIL.id);
  });
});
