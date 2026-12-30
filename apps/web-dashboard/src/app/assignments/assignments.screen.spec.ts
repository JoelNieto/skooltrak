import { assignmentsEn } from './i18n/assignments.en';
import { assignmentsEs } from './i18n/assignments.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import { Failure, serve } from '../testing/serve';
import Assignments from './assignments';

const LIST = '/api/v1/assignments/dates/by-school';
const row = {
  id: 'd1',
  date: '2026-12-30T17:00:00Z',
  classGroup: { name: '7°A' },
  assignment: {
    id: 'a1',
    key: 'MAT7-12',
    title: 'Guía 4',
    details: '<p>Fracciones</p>',
    course: { name: 'Mate 7' },
    teacher: { firstName: 'Ana', fatherName: 'Ruiz' },
  },
};

describe('Assignments, the screen', () => {
  let fixture: ComponentFixture<Assignments>;
  const text = () => screenText(fixture.nativeElement);
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };
  const render = async (list: unknown = [row]) => {
    fixture = TestBed.createComponent(Assignments);
    await serve(fixture, { [LIST]: list });
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'));
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1'), currentStudentGroupId: signal(undefined) } },
        { provide: Auth, useValue: { isStudent: signal(false) } },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.lang = 'es';
  });

  it('reads in Spanish @FR-LOC-001.7', async () => {
    await render();

    shows(
      'Inicio',
      'Asignaciones',
      'Filtrar asignaciones',
      'Semana anterior',
      'Semana siguiente',
      'Hoy',
      'Buscar por título, clave, curso o profesor',
      '1 asignación',
      'Título',
      'Detalles',
      'Fecha de entrega',
      'Grupo',
      'Curso',
      'Profesor',
      'Fracciones',
      'Ana Ruiz',
    );
  });

  it('has its empty and error states in Spanish', async () => {
    await render([]);
    shows('0 asignaciones', 'No hay asignaciones esta semana', 'Usa las flechas para ver otras semanas.');

    await render(new Failure());
    shows('No se pudo cargar la información');
  });

  const inEnglish = () => {
    expect(spanishLeft(text(), differing(assignmentsEs.list, assignmentsEn.list) as object)).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };

  it('reads in English @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    shows(
      'Home',
      'Assignments',
      'Previous week',
      'Next week',
      'Today',
      'Search by title, key, course or teacher',
      '1 assignment',
      'Due date',
      'Teacher',
      'Guía 4',
      'Mate 7',
    );
    inEnglish();
  });

  it('has its empty and error states in English', async () => {
    await speakEnglish();
    await render([]);
    shows('0 assignments', 'No assignments this week', 'Use the arrows to see other weeks.');
    inEnglish();

    await render(new Failure());
    shows('Couldn’t load the information');
    inEnglish();
  });
});
