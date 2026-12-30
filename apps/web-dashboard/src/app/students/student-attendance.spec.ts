import { studentEn } from './i18n/student.en';
import { studentEs } from './i18n/student.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import { Failure, serve } from '../testing/serve';
import StudentAttendance from './student-attendance';

const STUDENT = 'cmstu0000000000000000001';
const STATS = `/api/v1/attendance/stats/by-student/${STUDENT}`;
const RECORDS = `/api/v1/attendance/records/by-student/${STUDENT}`;

const stats = {
  total: 20,
  present: 19,
  absent: 1,
  late: 2,
  sickLeave: 1,
  excused: 1,
  presentPercentage: 95,
  absentPercentage: 5,
};
const record = (id: string, status: string, comment: string | null = null) => ({
  id,
  status,
  comment,
  attendanceSession: {
    id: `s${id}`,
    date: `2026-12-0${id}T12:00:00Z`,
    course: { id: 'c', name: 'Mate 7', subject: { name: 'Matemática' } },
    classGroup: { id: 'g', name: '7°A' },
  },
});
const records = ['PRESENT', 'ABSENT', 'LATE', 'SICK_LEAVE', 'EXCUSED'].map((status, i) =>
  record(String(i + 1), status, i ? null : 'Llegó bien'),
);

describe('StudentAttendance', () => {
  let fixture: ComponentFixture<StudentAttendance>;
  const text = () => screenText(fixture.nativeElement);
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };

  const render = async (over: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(StudentAttendance);
    await serve(fixture, { [STATS]: stats, [RECORDS]: records, ...over });
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentStudentId: signal(STUDENT) } },
      ],
    });
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('reads in Spanish @FR-LOC-001.7', async () => {
    await render();

    shows(
      'Mi Asistencia',
      'Resumen de asistencia por curso y sesiones recientes.',
      'Asistencias | 19 | 95% del total',
      'Tardanzas | 2 | Procura llegar a tiempo',
      'Faltas | 1 | 5% del total',
      'Permisos | 2 | Justificadas',
      'Registro reciente',
      'Filtrar asistencia',
      'Estado',
      '5 registros',
      'Fecha',
      'Curso',
      'Observación',
      'Matemática',
      'Llegó bien',
      'Presente',
      'Ausente',
      'Tardanza',
      'Permiso médico',
      'Excusado',
    );
  });

  it('filters by the status shown, in Spanish', async () => {
    await render();
    const filters = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Filtros'),
    );
    filters?.click();
    fixture.detectChanges();
    const select = document.body.querySelector('.ui-filter-panel select') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent?.trim())).toEqual([
      'Todos',
      'Presente',
      'Ausente',
      'Tardanza',
      'Permiso médico',
      'Excusado',
    ]);
    select.value = 'LATE';
    select.dispatchEvent(new Event('change'));
    await serve(fixture, {});
    shows('Estado: Tardanza', 'Limpiar filtros', '1 registro');
  });

  it('says there are no records, in Spanish', async () => {
    await render({ [RECORDS]: [] });
    shows('0 registros', 'No hay registros de asistencia');
  });

  it('keeps the table’s error state when the records fail', async () => {
    await render({ [RECORDS]: new Failure() });
    shows('No se pudo cargar la información');
  });

  const inEnglish = () => {
    expect(spanishLeft(text(), differing(studentEs.attendance, studentEn.attendance) as object)).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };

  it('reads in English @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    shows(
      'My attendance',
      'Your attendance by course and your latest classes.',
      'Attended | 19 | 95% of the total',
      'Late arrivals | 2 | Try to arrive on time',
      'Absences | 1 | 5% of the total',
      'Excused absences | 2 | With a valid reason',
      'Recent records',
      '5 records',
      'Present',
      'Absent',
      'Late arrival',
      'Medical leave',
      'Excused',
      'Matemática',
      'Llegó bien',
    );
    inEnglish();
  });

  it('has its empty and error states in English, and retries', async () => {
    await speakEnglish();
    await render({ [RECORDS]: [] });
    shows('0 records', 'No attendance records');
    inEnglish();

    await render({ [RECORDS]: new Failure(), [STATS]: new Failure() });
    shows('My attendance', 'Couldn’t load the information', 'Try again');
    inEnglish();

    [...(fixture.nativeElement as Element).querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Try again'))
      ?.click();
    await serve(fixture, { [RECORDS]: records });
    shows('5 records');
  });
});
