import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import { Failure, serve } from '../testing/serve';
import Quiz from './quiz';

const ONE = '/api/v1/quizzes/q1';
const quiz = {
  id: 'q1',
  title: 'Fracciones',
  details: '<p>Repaso</p>',
  course: { id: 'c1', name: 'Mate 7' },
  teacher: { firstName: 'Ana', fatherName: 'Ruiz' },
  questions: ['TEXT', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'MATCH'].map((type, i) => ({
    id: `p${i}`,
    type,
    question: `<p>¿Cuánto es ${i}?</p>`,
    timeLimit: i ? null : 30,
    options: i === 1 ? [{ id: 'o1', option: 'Uno', isCorrect: true }] : [],
  })),
};

describe('Quiz', () => {
  let fixture: ComponentFixture<Quiz>;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(true));
  const text = () => screenText(fixture.nativeElement);
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };

  const render = async (answer: unknown = quiz) => {
    fixture = TestBed.createComponent(Quiz);
    fixture.componentRef.setInput('id', 'q1');
    fixture.detectChanges();
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Complete);
    await serve(fixture, { [ONE]: answer });
  };

  beforeEach(() => {
    toast.showSuccess.mockReset();
    confirm.mockClear();
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { hasPermission: () => true } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('reads in Spanish @FR-LOC-001.7', async () => {
    await render();

    shows(
      'Inicio',
      'Mate 7',
      'Ana Ruiz',
      'Más acciones',
      'Editar',
      'Descripción',
      'Preguntas (5)',
      'Pregunta 1',
      'Texto',
      'Elección simple',
      'Elección múltiple',
      'Verdadero o falso',
      'Emparejar',
      '30 segundos',
      'Correcta',
    );
  });

  it('asks before deleting and says it did, in Spanish', async () => {
    await render();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture.componentInstance.deleteQuiz(quiz);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Eliminar quiz', message: '¿Estás seguro de eliminar "Fracciones"?' }),
    );
    TestBed.inject(HttpTestingController).expectOne(ONE).flush(true);
    expect(toast.showSuccess).toHaveBeenCalledWith('Quiz eliminado correctamente');
  });

  const inEnglish = () => {
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };

  it('reads in English, with the school’s questions untouched @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    shows(
      'More actions',
      'Questions (5)',
      'Question 1',
      'Single choice',
      'Multiple choice',
      'True or false',
      'Matching',
      '30 seconds',
      'Correct',
      'Repaso',
      '¿Cuánto es 0?',
      'Uno',
    );
    inEnglish();
  });

  // `GET /api/v1/quizzes/:id` sends neither the course nor the teacher.
  const { course: _course, teacher: _teacher, ...sent } = quiz;
  const forStudent = {
    ...sent,
    questions: sent.questions.map((q) => ({ ...q, options: q.options.map(({ id, option }) => ({ id, option })) })),
  };

  it.each(['es', 'en'])('draws a quiz without its course, in %s @FR-LOC-001.7', async (language) => {
    if (language === 'en') await speakEnglish();
    await render(forStudent);

    const [description, count, type] =
      language === 'en'
        ? ['Description', 'Questions (5)', 'Single choice']
        : ['Descripción', 'Preguntas (5)', 'Elección simple'];
    shows(description, 'Repaso', count, type, '¿Cuánto es 0?', '¿Cuánto es 4?', 'Uno');
    expect(text()).not.toContain('Mate 7');
  });

  it('writes one second in the singular', async () => {
    await speakEnglish();
    await render({ ...quiz, questions: [{ ...quiz.questions[0], timeLimit: 1 }] });
    shows('1 second');
    expect(text()).not.toContain('1 seconds');
  });

  it('says why it could not be loaded, and our own line after a switch @FR-LOC-001.9', async () => {
    await render(new Failure(403, { message: 'El cuestionario no pertenece a tu organización' }));
    shows('El cuestionario no pertenece a tu organización', 'Reintentar');

    await speakEnglish();
    fixture.detectChanges();
    shows('Couldn’t load the quiz', 'Try again');
    inEnglish();
  });
});
