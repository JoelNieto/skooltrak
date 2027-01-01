import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast } from '#/ui';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import QuizGrade from './quiz-grade';
import { parsePoints } from './quiz-score-editor';

@Component({ template: 'otra página' })
class Elsewhere {}

const QUIZ = '/api/v1/quizzes/q9';
const TO_GRADE = `${QUIZ}/to-grade`;
const answerUrl = (id: string) => `/api/v1/quiz-answers/${id}`;

const answer = (id: string, firstName: string, points: number | null = null, change: object = {}) => ({
  id,
  attemptId: `at-${id}`,
  student: { id: `s-${id}`, firstName, fatherName: 'Pérez', motherName: null },
  text: `Lo de ${firstName}`,
  points,
  comment: null as string | null,
  gradedAt: points === null ? null : '2026-12-30T14:27:00.000Z',
  gradedBy: points === null ? null : 'Tina Cronos',
  version: `v-${id}`,
  reasonRequired: false,
  ...change,
});

const question = (id: string, number: number, answers: number, leftToGrade: number) => ({
  id,
  number,
  text: `<p>Pregunta ${id}</p>`,
  points: 3,
  answers,
  leftToGrade,
});

const page = (change: object = {}) => ({
  groups: [{ id: 'ga', name: '7°S' }],
  classGroupId: 'ga',
  leftToGrade: 3,
  questions: [question('p4', 4, 3, 2), question('p5', 5, 1, 1)],
  questionId: 'p4',
  answers: [answer('a1', 'Ana'), answer('a2', 'Beto', 1, { comment: 'Bien' }), answer('a3', 'Carla')],
  ...change,
});

/** The page once the students can see their scores. */
const seenPage = () => page({ answers: page().answers.map((a) => ({ ...a, reasonRequired: true })) });

const graded = (id: string, points: number, question: number, group: number, change: object = {}) => ({
  id,
  attemptId: `at-${id}`,
  points,
  comment: null,
  gradedAt: '2026-12-31T14:00:00.000Z',
  gradedBy: 'Tina Cronos',
  version: `w-${id}`,
  score: null,
  leftToGrade: { question, group },
  ...change,
});

describe('Grading written answers @FR-ACA-004.14 @FR-ACA-004.16', () => {
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });

  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const confirm = vi.fn<(options: { title: string }) => Observable<boolean>>(() => of(true));

  const toast = { showSuccess: vi.fn(), showError: vi.fn() };

  const element = () => harness.routeNativeElement as HTMLElement;
  const text = () => screenText(element()).replace(/\u00a0/g, ' ');
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const q = <T extends Element = HTMLElement>(selector: string) => element().querySelector<T>(selector) as T;
  const button = (name: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === name,
    ) as HTMLButtonElement;
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  const field = (name: string) => q<HTMLInputElement>(`[data-field="${name}"]`);
  const type = async (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    await settle();
  };
  const url = () => TestBed.inject(Router).url;
  const student = () => q('[data-testid="grade-answer"] h2').textContent?.trim();

  /** Answers the reading of the answers that is waiting, and says what was asked for. */
  const read = async (value: object, status = 200) => {
    const [request, ...others] = http.match((r) => r.url === TO_GRADE);
    expect(others).toHaveLength(0);
    request.flush(value, { status, statusText: 'x' });
    await settle();
    return request.request.params;
  };
  const patched = async (id: string, value: object, status = 200) => {
    const request = http.expectOne({ method: 'PATCH', url: answerUrl(id) });
    request.flush(value, { status, statusText: 'x' });
    await settle();
    return request.request.body;
  };
  const open = async (value: object = page(), address = '/quizzes/q9/grade?group=ga') => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address, QuizGrade);
    await settle();
    for (const request of http.match(QUIZ)) {
      request.flush({ id: 'q9', title: 'Fracciones', timezone: 'America/Panama', showAnswers: true, questions: [] });
    }
    await read(value);
  };
  const save = () => click(button('Guardar y seguir'));

  beforeEach(() => {
    confirm.mockClear();
    toast.showSuccess.mockReset();
    confirm.mockReturnValue(of(true));
    const route = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find(
      (r) => r.path === 'quizzes/:id/grade',
    ) as Route;
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'quizzes', component: Elsewhere },
            { path: 'quizzes/:id', component: Elsewhere },
            { path: route.path, canDeactivate: route.canDeactivate, component: QuizGrade },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: Confirmation, useValue: { confirm } },
        { provide: Toast, useValue: toast },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    document.documentElement.lang = 'es';
  });

  it('reads points with a comma or a point', () => {
    expect(['1,5', '1.5', ' 2 ', '3.', ',5', '-1', '1,5,0', 'dos', ''].map(parsePoints)).toEqual([
      1.5,
      1.5,
      2,
      3,
      0.5,
      null,
      null,
      null,
      null,
    ]);
  });

  it('shows the first answer waiting and keeps its place in the address', async () => {
    await open();
    expect(student()).toBe('Ana Pérez');
    shows('Calificar respuestas', 'Fracciones', 'Pregunta 4 · 2 por calificar', 'Pregunta 5 · 1 por calificar');
    shows('Respuesta 1 de 3', 'Lo de Ana', 'Puntos (de 0 a 3)', '3 puntos', 'Volver a los resultados');
    shows('El estudiante lo lee cuando se publican los resultados');
    expect(url()).toBe('/quizzes/q9/grade?group=ga&question=p4&student=s-a1');
    expect(button('Anterior').disabled).toBe(true);
    expect(field('reason')).toBeNull();
  });

  it('opens on the student of the address, graded ones with who and when', async () => {
    await open(page(), '/quizzes/q9/grade?group=ga&question=p4&student=s-a2');
    expect(student()).toBe('Beto Pérez');
    expect(field('points').value).toBe('1');
    expect(field('comment').value).toBe('Bien');
    shows('Calificada por Tina Cronos', '9:27');
  });

  it('saves and goes to the next one waiting, focusing and announcing the student', async () => {
    await open(page(), '/quizzes/q9/grade?group=ga&question=p4&student=s-a3');
    await click(button('Todos los puntos'));
    expect(field('points').value).toBe('3');
    await save();
    expect(await patched('a3', graded('a3', 3, 1, 2))).toEqual({ points: 3, comment: '', version: 'v-a3' });
    // None after her: the earlier one.
    expect(student()).toBe('Ana Pérez');
    expect(url()).toContain('student=s-a1');
    expect(document.activeElement).toBe(q('[data-testid="grade-answer"] h2'));
    expect(q('[data-testid="grade-announcement"]').textContent).toContain('Ana Pérez. Respuesta 1 de 3');
    shows('Pregunta 4 · 1 por calificar');
  });

  it('goes on to the other questions, then says the group is done', async () => {
    await open(page({ answers: [answer('a1', 'Ana')] }));
    await type('points', '1,5');
    // Enter in the points saves: the field is in the form.
    (field('points').closest('form') as HTMLFormElement).requestSubmit();
    await settle();
    expect(await patched('a1', graded('a1', 1.5, 0, 1))).toMatchObject({ points: 1.5 });
    const asked = await read(page({ questionId: 'p5', answers: [answer('b1', 'Dani')], leftToGrade: 1 }));
    expect(asked.get('questionId')).toBe('p5');
    expect(student()).toBe('Dani Pérez');
    expect(url()).toContain('question=p5&student=s-b1');

    await type('points', '2');
    await save();
    await patched('b1', graded('b1', 2, 0, 0));
    shows('Calificaste todas las respuestas de 7°S', 'Volver a los resultados');
    expect(q('[data-testid="grade-answer"]')).toBeNull();
    expect(q<HTMLAnchorElement>('[data-testid="grade-done"] a').getAttribute('href')).toBe(
      '/quizzes/q9?tab=results&group=ga',
    );
  });

  it('goes over graded answers one by one, staying on the last, when none waited', async () => {
    const reviewed = page({ leftToGrade: 0, answers: [answer('a1', 'Ana', 1), answer('a2', 'Beto', 2)] });
    await open(reviewed);
    await type('points', '2');
    await save();
    await patched('a1', graded('a1', 2, 0, 0));
    expect(student()).toBe('Beto Pérez');
    expect(toast.showSuccess).toHaveBeenCalledWith('Calificación guardada');

    await type('points', '3');
    await save();
    await patched('a2', graded('a2', 3, 0, 0));
    expect(student()).toBe('Beto Pérez');
    expect(field('points').value).toBe('3');
    expect(toast.showSuccess).toHaveBeenCalledTimes(2);
    expect(q('[data-testid="grade-done"]')).toBeNull();
    http.expectNone((r) => r.url === TO_GRADE);
  });

  it('shows the answer with no space of its own around it', async () => {
    await open();
    expect(q('[data-testid="grade-text"]').textContent).toBe('Lo de Ana');
  });

  it('refuses points out of range, and saves nothing twice', async () => {
    await open();
    for (const value of ['', '4', '1,55', '-1']) {
      await type('points', value);
      await save();
    }
    shows('Los puntos van de 0 a 3, con un decimal como máximo');
    expect(document.activeElement).toBe(field('points'));
    http.expectNone((r) => r.method === 'PATCH');

    await type('points', '2');
    await save();
    await save();
    await patched('a1', graded('a1', 2, 1, 2));
    http.expectNone((r) => r.method === 'PATCH');
  });

  it('moves without saving, asking first when something is typed', async () => {
    await open();
    await click(button('Siguiente'));
    expect(student()).toBe('Beto Pérez');
    expect(confirm).not.toHaveBeenCalled();

    await type('comment', 'Muy bien');
    confirm.mockReturnValue(of(false));
    await click(button('Siguiente'));
    expect(student()).toBe('Beto Pérez');
    expect(field('comment').value).toBe('Muy bien');
    expect(confirm.mock.calls[0][0].title).toBe('Calificación sin guardar');

    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/quizzes');
    expect(url()).toContain('/grade');

    confirm.mockReturnValue(of(true));
    await click(button('Anterior'));
    expect(student()).toBe('Ana Pérez');
    await TestBed.inject(Router).navigateByUrl('/quizzes');
    expect(url()).toBe('/quizzes');
  });

  it('changes of question and of group, replacing the address', async () => {
    await open(
      page({
        groups: [
          { id: 'ga', name: '7°S' },
          { id: 'gb', name: '7°T' },
        ],
      }),
    );
    const select = field('question') as unknown as HTMLSelectElement;
    select.value = 'p5';
    select.dispatchEvent(new Event('change'));
    await settle();
    const groups = [
      { id: 'ga', name: '7°S' },
      { id: 'gb', name: '7°T' },
    ];
    const other = page({ groups, questionId: 'p5', answers: [answer('b1', 'Dani')] });
    expect((await read(other)).get('questionId')).toBe('p5');
    expect(student()).toBe('Dani Pérez');

    await click(button('7°T'));
    const asked = await read(page({ classGroupId: 'gb', groups: [{ id: 'gb', name: '7°T' }], answers: [] }));
    expect([asked.get('classGroupId'), asked.get('questionId')]).toEqual(['gb', null]);
    shows('Nadie respondió esta pregunta');
  });

  it('asks for a reason only once the score is seen and the points change', async () => {
    await open(seenPage(), '/quizzes/q9/grade?group=ga&question=p4&student=s-a2');
    await type('comment', 'Otra cosa');
    expect(field('reason')).toBeNull();
    await type('points', '2');
    expect(field('reason')).not.toBeNull();
    await save();
    http.expectNone((r) => r.method === 'PATCH');
    shows('Escribe el motivo del cambio, entre 3 y 300 caracteres');
    await type('reason', ' Sumé mal ');
    await save();
    expect(await patched('a2', graded('a2', 2, 2, 3))).toMatchObject({ points: 2, reason: 'Sumé mal' });
  });

  it('shows what someone else saved, keeping what was typed, and saves over it next time', async () => {
    await open();
    await type('comment', 'Mío');
    await type('points', '1');
    await save();
    await patched('a1', { code: 'QUIZ_ANSWER_CHANGED', message: 'Cambió' }, 409);
    await read(page({ answers: [answer('a1', 'Ana', 2, { comment: 'Suyo', version: 'other' })] }));
    shows('Otra persona cambió esta respuesta: ahora tiene 2 puntos', 'Su comentario: “Suyo”');
    expect([field('points').value, field('comment').value]).toEqual(['1', 'Mío']);
    await save();
    expect(await patched('a1', graded('a1', 1, 0, 0))).toEqual({ points: 1, comment: 'Mío', version: 'other' });
  });

  it('takes the other person’s value in a field that wasn’t touched', async () => {
    await open();
    await type('points', '1');
    await save();
    await patched('a1', { code: 'QUIZ_ANSWER_CHANGED' }, 409);
    await read(page({ answers: [answer('a1', 'Ana', 2, { comment: 'Suyo', version: 'other' })] }));
    expect([field('points').value, field('comment').value]).toEqual(['1', 'Suyo']);
  });

  it('keeps the API’s refusal next to the form, with what was typed', async () => {
    await open();
    await type('points', '1');
    await save();
    await patched('a1', { message: 'El estudiante no respondió esta pregunta' }, 409);
    expect(q('[data-testid="score-error"]').textContent).toContain('El estudiante no respondió esta pregunta');
    expect(field('points').value).toBe('1');
  });

  it('asks for the reason when the server says it is now needed', async () => {
    await open(page(), '/quizzes/q9/grade?group=ga&question=p4&student=s-a2');
    await type('points', '2');
    await save();
    await patched('a2', { code: 'QUIZ_REASON_REQUIRED', message: 'Escribe el motivo' }, 400);
    expect(field('reason')).not.toBeNull();
  });

  it('offers to try a failed reading again', async () => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/quizzes/q9/grade', QuizGrade);
    await settle();
    await read({ message: 'Se cayó' }, 500);
    shows('Se cayó');
    await click(button('Reintentar'));
    await read(page());
    expect(student()).toBe('Ana Pérez');
  });

  it('says when nothing was handed in, or there are no written questions', async () => {
    await open(page({ questions: [question('p4', 4, 0, 0)], answers: [], leftToGrade: 0 }));
    shows('Aún no hay respuestas para calificar');
    await TestBed.inject(Router).navigateByUrl('/quizzes/q9/grade?group=ga&question=other');
    await settle();
    await read(page({ questions: [], questionId: null, answers: [], leftToGrade: 0 }));
    shows('Este quiz no tiene preguntas de respuesta escrita');
  });

  it('only says the number and what is left with a single question', async () => {
    await open(page({ questions: [question('p4', 4, 3, 0)] }));
    expect(field('question')).toBeNull();
    shows('Pregunta 4 · Calificada');
  });

  it('reads in English', async () => {
    await open(seenPage(), '/quizzes/q9/grade?group=ga&question=p4&student=s-a2');
    await type('points', '2');
    await speakEnglish();
    await settle();
    shows(
      'Grade answers',
      'Answer 2 of 3',
      'Points (0 to 3)',
      'Full points',
      'Save and continue',
      'Reason for the change',
    );
    expect(text()).not.toMatch(RAW_KEY);
    // What the teacher and the students wrote isn't translated.
    const screen = text().replace(/Lo de \w+|Fracciones|Pregunta p\d|Bien/g, '');
    expect(spanishLeft(screen, differing(quizzesEs, quizzesEn))).toEqual([]);
  });
});
