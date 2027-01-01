import { Confirmation, Modal, Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { vi } from 'vitest';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { RAW_KEY } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import AttendanceForm from './attendance-form';
import CourseAttendance from './course-attendance';
import { attendanceEn } from './i18n/attendance.en';
import { attendanceEs } from './i18n/attendance.es';
import { ATTENDANCE_TEXTS } from './i18n/attendance.texts';

const STUDENTS = '/api/v1/attendance/students';
const SESSIONS = '/api/v1/attendance/sessions';
const COUNT = '/api/v1/attendance/sessions/count';
const BATCH = '/api/v1/attendance/records/batch';
const GROUPS = '/api/v1/class-groups/by-course/c1';
const SPANISH = differing(attendanceEs, attendanceEn);

const student = (id: string, firstName: string) => ({ id, firstName, fatherName: 'Green' });
const STUDENT_LIST = [student('s1', 'Nora'), student('s2', 'Omar')];
const groups = [{ id: 'g1', name: '7A' }];
const record = (id: string, status: string, who = STUDENT_LIST[0]) => ({
  id,
  studentId: who.id,
  status,
  comment: null,
  student: who,
});
const session = {
  id: 'x1',
  date: '2026-12-04T00:00:00.000Z',
  courseId: 'c1',
  classGroupId: 'g1',
  teacherId: 't',
  classGroup: groups[0],
  records: [
    record('r1', 'PRESENT'),
    record('r2', 'ABSENT'),
    record('r3', 'LATE'),
    record('r4', 'SICK_LEAVE'),
    record('r5', 'EXCUSED'),
  ],
};

describe('Attendance in Spanish and English (LOC-001-S15)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn((_options: unknown) => of(true));
  let closed: Subject<unknown>;
  const open = vi.fn((_component: unknown, _options: Record<string, unknown>) => ({ closed }));

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/attendance.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        { provide: Modal, useValue: { open } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(ATTENDANCE_TEXTS);
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    open.mockClear();
    confirm.mockClear();
    closed = new Subject();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const plain = () => (element().textContent ?? '').replace(/\s+/g, ' ');
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen() + plain()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => (b.textContent?.replace(/\s+/g, ' ').trim() || b.getAttribute('aria-label')) === label,
    ) as HTMLButtonElement;
  const switchTo = async (language: 'es' | 'en') => {
    await TestBed.inject(I18n).load(language);
    TestBed.inject(I18n).activate(language);
    await serve(fixture, {});
  };
  async function render(component: Type<unknown>, props: Record<string, unknown>, answers: Record<string, unknown>) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(props)) fixture.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }

  describe('taking and correcting', () => {
    let done: unknown[];
    const form = async (data: object, answers: Record<string, unknown> = {}) => {
      await render(AttendanceForm, { data }, answers);
      done = [];
      (fixture.componentInstance as AttendanceForm).closeModal.subscribe((value) => done.push(value));
    };
    const fresh = (answers: Record<string, unknown> = { [STUDENTS]: STUDENT_LIST }) =>
      form({ courseId: 'c1', groups, classGroupId: 'g1', date: '2026-12-07' }, answers);
    const submit = () => element().querySelector('form')?.requestSubmit();
    const comments = () => [...element().querySelectorAll<HTMLInputElement>('tbody input')];
    const pressed = () =>
      [...element().querySelectorAll('tbody [aria-pressed="true"]')].map((b) => b.getAttribute('aria-label'));

    it.each([
      [
        'es',
        [
          'Fecha',
          'Grupo',
          'Seleccionar grupo...',
          'Marcar todos:',
          'Presente',
          'Ausente',
          'Tardanza',
          'Permiso médico',
          'Excusado',
          'Estudiante',
          'Estado',
          'Comentario',
          'Estado de Nora Green',
          'Comentario opcional...',
          'Cancelar',
          'Guardar',
        ],
      ],
      [
        'en',
        [
          'Date',
          'Group',
          'Choose a group…',
          'Mark everyone:',
          'Present',
          'Absent',
          'Late arrival',
          'Medical leave',
          'Excused',
          'Student',
          'Status',
          'Comment',
          'Status of Nora Green',
          'Optional comment…',
          'Cancel',
          'Save',
        ],
      ],
    ] as const)('@FR-LOC-001.7 writes the form (%s)', async (language, texts) => {
      await TestBed.inject(I18n).load(language);
      TestBed.inject(I18n).activate(language);
      await fresh();
      shows(...texts);
      if (language === 'en') inEnglish();
    });

    it('keeps the marked statuses and comments across a switch, without saving or asking again', async () => {
      await fresh();
      button('Tardanza').click();
      element().querySelectorAll<HTMLButtonElement>('tbody tr:nth-child(2) [aria-label="Ausente"]')[0].click();
      comments()[1].value = 'Bus';
      comments()[1].dispatchEvent(new Event('input'));
      await serve(fixture, {});
      expect(pressed()).toEqual(['Tardanza', 'Ausente']);

      await switchTo('en');

      expect(pressed()).toEqual(['Late arrival', 'Absent']);
      expect(comments()[1].value).toBe('Bus');
      inEnglish();
      http.expectNone((r) => r.url.startsWith('/api/'));

      await switchTo('es');
      expect(pressed()).toEqual(['Tardanza', 'Ausente']);
    });

    it('saves once on a double click, then says so and closes', async () => {
      await fresh();
      submit();
      submit();
      const [request, ...more] = http.match(SESSIONS);
      expect(more).toEqual([]);
      expect(request.request.body.records).toEqual([
        { studentId: 's1', status: 'PRESENT', comment: null },
        { studentId: 's2', status: 'PRESENT', comment: null },
      ]);
      request.flush({});
      expect(toast.showSuccess).toHaveBeenCalledWith('Asistencia registrada correctamente');
      expect(done).toEqual([true]);
    });

    it.each([
      [
        400,
        { message: 'Attendance for this course and group was already taken on that date' },
        'Attendance for this course and group was already taken on that date',
      ],
      [500, { message: 'Internal server error' }, 'Couldn’t save the attendance'],
      [0, null, 'Couldn’t save the attendance'],
    ])('says why a save was refused or failed (%i), keeping the marks', async (status, body, message) => {
      await switchTo0('en');
      await fresh();
      button('Late arrival').click();
      await serve(fixture, {});
      submit();
      await serve(fixture, { [SESSIONS]: new Failure(status, body) });

      expect(toast.showError).toHaveBeenCalledWith(message);
      expect(done).toEqual([]);
      expect(pressed()).toEqual(['Late arrival', 'Late arrival']);
      expect(button('Save').disabled).toBe(false);
    });

    const switchTo0 = async (language: 'es' | 'en') => {
      await TestBed.inject(I18n).load(language);
      TestBed.inject(I18n).activate(language);
    };

    it('says the students could not be loaded, and tries again', async () => {
      await fresh({ [STUDENTS]: new Failure(500) });
      shows('No se pudieron cargar los estudiantes.');
      expect(element().querySelector('table')).toBeNull();
      await switchTo('en');
      shows('Couldn’t load the students.');
      inEnglish();
      submit();
      expect(toast.showError).toHaveBeenCalledWith('There are no students to take attendance for');
      http.expectNone(SESSIONS);

      button('Try again').click();
      await serve(fixture, { [STUDENTS]: STUDENT_LIST });
      shows('Nora Green', 'Omar Green');
      expect(screen()).not.toContain('Couldn’t load');
    });

    it('says a group has no students', async () => {
      await fresh({ [STUDENTS]: [] });
      shows('No hay estudiantes en este grupo para el curso seleccionado');
      await switchTo('en');
      shows('This group has no students in this course');
      inEnglish();
    });

    it('asks for the fields that are missing', async () => {
      await switchTo0('en');
      await form({ courseId: 'c1', groups });
      // Dispatched: a browser would stop a click on the empty required fields first.
      element()
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { cancelable: true }));
      expect(toast.showError).toHaveBeenCalledWith('Fill in all the required fields');
    });

    it('corrects a session: the button, the toast and the failure', async () => {
      await form({ courseId: 'c1', groups, session });
      shows('Actualizar');
      await switchTo('en');
      shows('Update');
      expect(pressed()).toEqual(['Present', 'Absent', 'Late arrival', 'Medical leave', 'Excused']);
      inEnglish();

      submit();
      submit();
      const [failed, ...more] = http.match(BATCH);
      expect(more).toEqual([]);
      failed.flush(null, { status: 500, statusText: 'Error' });
      expect(toast.showError).toHaveBeenCalledWith('Couldn’t update the attendance');

      submit();
      http.expectOne(BATCH).flush([]);
      expect(toast.showSuccess).toHaveBeenCalledWith('Attendance updated');
      expect(done).toEqual([true]);
    });
  });

  describe('the course’s list', () => {
    const answers = (over: Record<string, unknown> = {}) => ({
      [GROUPS]: groups,
      [COUNT]: 1,
      [SESSIONS]: [session],
      ...over,
    });
    const list = (over: Record<string, unknown> = {}) => render(CourseAttendance, { courseId: 'c1' }, answers(over));

    it.each([
      [
        'es',
        [
          'Nueva asistencia',
          'Filtrar asistencias',
          '1 sesión',
          'Fecha',
          'Grupo',
          'Presentes',
          'Ausentes',
          'Tardanzas',
          'Otros',
          'Acciones',
          'Acciones para 7A',
          'viernes, 4 de diciembre de 2026',
        ],
      ],
      [
        'en',
        [
          'New attendance',
          'Filter attendance',
          '1 class',
          'Date',
          'Group',
          'Present',
          'Absent',
          'Late',
          'Other',
          'Actions',
          'Actions for 7A',
          'Friday, December 4, 2026',
        ],
      ],
    ] as const)('@FR-LOC-001.7 writes the list (%s)', async (language, texts) => {
      await list();
      await switchTo(language);
      shows(...texts);
      // The filters open over the page.
      button(language === 'es' ? 'Filtros' : 'Filters').click();
      await serve(fixture, {});
      const panel = screenText(document.querySelector('.ui-filter-panel') as Element);
      for (const text of language === 'es' ? ['Grupo', 'Todos los grupos'] : ['Group', 'All groups']) {
        expect(panel).toContain(text);
      }
      if (language === 'en') inEnglish();
    });

    it('counts many and has an empty state', async () => {
      await list({ [COUNT]: 2 });
      shows('2 sesiones');
      await switchTo('en');
      shows('2 classes');
    });

    it('has its empty state in both languages', async () => {
      await list({ [COUNT]: 0, [SESSIONS]: [] });
      shows('Aún no hay asistencias', 'Las sesiones de asistencia que registres aparecerán aquí.');
      await switchTo('en');
      shows('No attendance yet', 'The attendance you take will show up here.');
      inEnglish();
    });

    it('shows a session’s detail with each status', async () => {
      await list();
      (fixture.componentInstance as CourseAttendance).viewSession(session as never);
      await serve(fixture, {});
      shows('Asistencia - viernes', 'Presente', 'Ausente', 'Tardanza', 'Permiso médico', 'Excusado', 'Cerrar');
      await switchTo('en');
      shows('Attendance - Friday', 'Present', 'Absent', 'Late arrival', 'Medical leave', 'Excused', 'Close');
      inEnglish();
    });

    it('says the sessions and the groups could not be loaded, and tries again', async () => {
      await list({ [GROUPS]: new Failure(500), [SESSIONS]: new Failure(500) });
      shows('No se pudieron cargar los grupos.', 'No se pudo cargar la información');
      await switchTo('en');
      shows('Couldn’t load the groups.');
      inEnglish();
      [...element().querySelectorAll('button')]
        .filter((b) => b.textContent?.trim() === 'Try again')
        .forEach((b) => b.click());
      await serve(fixture, answers());
      shows('Actions for 7A');
      expect(screen()).not.toContain('Couldn’t load');
    });

    it.each([
      ['a new session', undefined],
      ['a corrected one', session],
    ])('reads the list again after %s', async (_name, existing) => {
      await list();
      (fixture.componentInstance as CourseAttendance).openForm(existing as never);
      const title = open.mock.calls[0][1]['title'] as () => string;
      expect(title()).toBe(existing ? 'Editar asistencia' : 'Nueva asistencia');

      closed.next(true);
      fixture.detectChanges();
      TestBed.tick();
      expect(http.match((r) => r.url === SESSIONS)).toHaveLength(1);
    });

    it('does not read it again when the form is cancelled', async () => {
      await list();
      (fixture.componentInstance as CourseAttendance).openForm();
      closed.next(false);
      fixture.detectChanges();
      TestBed.tick();
      http.expectNone((r) => r.url === SESSIONS);
    });

    it.each([
      [
        'es',
        'Eliminar sesión de asistencia',
        '¿Está seguro de eliminar esta sesión de asistencia?',
        'No se pudo eliminar la asistencia.',
      ],
      ['en', 'Delete attendance', 'Delete this attendance?', 'Couldn’t delete the attendance.'],
    ] as const)('asks before deleting and says a delete failed (%s)', async (language, title, message, failure) => {
      await list();
      await switchTo(language);
      (fixture.componentInstance as CourseAttendance).deleteSession(session as never);
      expect(confirm).toHaveBeenCalledWith({ title, message });
      await serve(fixture, { [`${SESSIONS}/x1`]: new Failure(500) });
      expect(toast.showError).toHaveBeenCalledWith(failure);
    });

    it('gives the API’s reason for a refused delete', async () => {
      await list();
      (fixture.componentInstance as CourseAttendance).deleteSession(session as never);
      await serve(fixture, { [`${SESSIONS}/x1`]: new Failure(404, { message: 'Asistencia no encontrada' }) });
      expect(toast.showError).toHaveBeenCalledWith('Asistencia no encontrada');
    });
  });
});
