import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import { Failure, serve } from '../testing/serve';
import Quizzes from './quizzes';

const LIST = '/api/v1/quizzes';
const quizzes = [
  {
    id: 'q1',
    title: 'Fracciones',
    details: '<p>Repaso</p>',
    createdAt: '2026-12-01T12:00:00Z',
    course: { name: 'Mate 7' },
    teacher: { firstName: 'Ana', fatherName: 'Ruiz' },
  },
  { id: 'q2', title: 'Verbos', details: '', createdAt: '2026-12-02T12:00:00Z', course: null, teacher: null },
];

describe('Quizzes', () => {
  let fixture: ComponentFixture<Quizzes>;
  let manages = true;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(true));
  const text = () => screenText(fixture.nativeElement);
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };
  const render = async (list: unknown = quizzes) => {
    fixture = TestBed.createComponent(Quizzes);
    await serve(fixture, { [LIST]: list });
  };

  beforeEach(() => {
    manages = true;
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    confirm.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentOrganizationId: signal('o1') } },
        { provide: Auth, useValue: { hasPermission: () => manages } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('lists the quizzes in Spanish @FR-LOC-001.7', async () => {
    await render();

    shows(
      'Inicio',
      'Nuevo quiz',
      'Filtrar quizzes',
      'Buscar por título, curso o profesor',
      '2 quizzes',
      'Título',
      'Descripción',
      'Curso',
      'Profesor',
      'Creado',
      'Acciones',
      'Acciones para Fracciones',
      'Repaso',
      'Ana Ruiz',
    );
  });

  it('asks for the organization’s quizzes when the person manages them', async () => {
    fixture = TestBed.createComponent(Quizzes);
    fixture.detectChanges();
    TestBed.tick();

    const request = TestBed.inject(HttpTestingController).expectOne((r) => r.url === LIST);
    expect(request.request.params.get('organizationId')).toBe('o1');
  });

  it('asks for nothing and lists nothing for a student', async () => {
    manages = false;
    const requests = vi.spyOn(TestBed.inject(HttpTestingController), 'match');
    await render();

    expect(requests.mock.results.flatMap((result) => result.value)).toEqual([]);
    shows('0 quizzes', 'Aún no hay quizzes');
    expect(text()).not.toContain('Fracciones');
    expect(text()).not.toContain('Nuevo quiz');
  });

  it('says there are none, in Spanish', async () => {
    await render([]);
    shows('Aún no hay quizzes', 'Nuevo quiz');
  });

  it('keeps the table’s error state', async () => {
    await render(new Failure());
    shows('No se pudo cargar la información');
  });

  it('asks before deleting and says it did, in Spanish', async () => {
    await render();

    fixture.componentInstance.deleteQuiz(quizzes[0]);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Eliminar quiz', message: '¿Estás seguro de eliminar "Fracciones"?' }),
    );
    TestBed.inject(HttpTestingController).expectOne(`${LIST}/q1`).flush(true);
    expect(toast.showSuccess).toHaveBeenCalledWith('Quiz eliminado correctamente');
  });

  const inEnglish = () => {
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };

  it('lists the quizzes in English @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    shows(
      'Home',
      'Quizzes',
      'New quiz',
      'Search by title, course or teacher',
      '2 quizzes',
      'Description',
      'Created',
      'Actions for Fracciones',
      'Repaso',
    );
    inEnglish();
  });

  it('has its empty and error states, and its delete, in English', async () => {
    await speakEnglish();
    await render([]);
    shows('No quizzes yet');
    inEnglish();

    await render(new Failure());
    shows('Couldn’t load the information');

    await render();
    const http = TestBed.inject(HttpTestingController);
    fixture.componentInstance.deleteQuiz({ id: 'q1' });
    expect(confirm).toHaveBeenLastCalledWith({
      title: 'Delete quiz',
      message: 'Are you sure you want to delete “this quiz”?',
    });
    http
      .expectOne(`${LIST}/q1`)
      .flush({ message: 'You can only manage your own' }, { status: 403, statusText: 'Forbidden' });
    expect(toast.showError).toHaveBeenLastCalledWith('You can only manage your own');

    fixture.componentInstance.deleteQuiz(quizzes[0]);
    http.expectOne(`${LIST}/q1`).flush(null, { status: 500, statusText: 'Error' });
    expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t delete the quiz');
  });
});
