import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast } from '#/ui';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import Store from '../core/store';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import QuizEditor from './quiz-editor';

@Component({ template: 'lista' })
class Elsewhere {}

const QUIZZES = '/api/v1/quizzes';
const oneCourse = { data: [{ id: 'c1', name: 'Mate 7', studyPlan: { name: '7°' } }], meta: { total: 1 } };
const twoCourses = {
  data: [...oneCourse.data, { id: 'c2', name: 'Mate 7', studyPlan: { name: '8°' } }],
  meta: { total: 2 },
};

type Body = {
  title: string;
  courseId: string;
  details: string;
  questions: {
    id?: string;
    type: string;
    question: string;
    points: number | null;
    options: { id?: string; option: string; isCorrect: boolean }[];
  }[];
};

/** The server's answer to a save: what was sent, with an id on everything. */
const answerTo = (body: Body, id = 'q1') => ({
  id,
  title: body.title,
  details: body.details,
  course: { id: body.courseId, name: 'Mate 7' },
  state: 'DRAFT',
  updatedAt: '2026-12-30T00:00:00Z',
  questions: body.questions.map((q, i) => ({
    ...q,
    id: q.id ?? `p${i}`,
    options: q.options.map((o, j) => ({ ...o, id: o.id ?? `o${i}-${j}` })),
  })),
});

const stored = {
  id: 'q9',
  title: 'Fracciones',
  details: '<p>Repaso</p>',
  course: { id: 'c1', name: 'Mate 7' },
  state: 'DRAFT',
  updatedAt: '2026-12-30T00:00:00Z',
  questions: [
    {
      id: 'p1',
      type: 'SINGLE_CHOICE',
      question: '<p>¿Cuánto es 1/2 + 1/4?</p>',
      points: 2,
      options: [
        { id: 'a', option: '3/4', isCorrect: true },
        { id: 'b', option: '2/6', isCorrect: false },
      ],
    },
  ],
};

/** The app's own route, without what belongs to the signed-in shell (permissions, texts, lazy loading). */
function editorRoute(): Route {
  const route = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find((r) => r.path === 'quizzes/:id') as Route;
  const { canDeactivate, data, path } = route;
  return { path, data, canDeactivate, component: QuizEditor };
}

describe('Quiz editor @FR-ACA-004.2 @FR-ACA-004.3', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let confirmed = true;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(confirmed));

  const element = () => harness.routeNativeElement as HTMLElement;
  const text = () => screenText(element());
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
  const all = <T extends Element = HTMLElement>(selector: string) => [...element().querySelectorAll<T>(selector)];
  const button = (name: string) =>
    all<HTMLButtonElement>('button').find(
      (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
    ) as HTMLButtonElement;
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  const type = async (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const option = (n: number) => q<HTMLInputElement>(`input[aria-label="Opción ${n}"]`);
  const marks = () => all<HTMLInputElement>('input[type="radio"], input[type="checkbox"]');
  const checked = () => marks().map((m) => m.checked);
  const select = async (value: string) => {
    const element = q<HTMLSelectElement>('select');
    element.value = value;
    element.dispatchEvent(new Event('change'));
    await settle();
  };
  const rows = () => all('[data-testid="quiz-question"]');
  /** Tiptap keeps its editor on the editable element. */
  const editorOf = (element: Element) =>
    (element as unknown as { editor: { commands: { setTextSelection(at: number): void } } }).editor;
  const header = (n: number) => rows()[n - 1].querySelector('button') as HTMLButtonElement;
  const title = () => q<HTMLInputElement>('input[data-field="title"]');
  const save = () => click(button('Guardar'));
  const sent = (method: string, url = QUIZZES): TestRequest => http.expectOne({ method, url });

  const open = async (url: string, courses: object = oneCourse, quiz: object = stored) => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, QuizEditor);
    await settle();
    for (const request of http.match((r) => r.url === `${QUIZZES}/q9`)) request.flush(quiz);
    await settle();
    for (const request of http.match((r) => r.url === '/api/v1/courses')) request.flush(courses);
    await settle();
  };

  beforeEach(() => {
    confirmed = true;
    confirm.mockClear();
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'quizzes', component: Elsewhere },
            editorRoute(),
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('starts with one open question, the only course chosen and nothing unsaved', async () => {
    await open('/quizzes/new');

    expect(rows()).toHaveLength(1);
    expect(header(1).getAttribute('aria-expanded')).toBe('true');
    expect(option(1).value).toBe('');
    expect(option(2)).not.toBeNull();
    expect(q<HTMLInputElement>('[data-field="course"] input').value).toBe('Mate 7 · 7°');
    expect(q('[data-testid="quiz-totals"]').textContent?.trim()).toBe('1 pregunta · 1 punto');
    expect(q('[data-testid="quiz-save-state"]').textContent?.trim()).toBe('');
    // Nothing is said about a question that is being written for the first time.
    expect(q('[data-testid="question-issues"]')).toBeNull();
    expect(button('Más acciones')).toBeUndefined();
    http.expectNone((r) => r.url.startsWith(QUIZZES));
  });

  it('saves an incomplete quiz, moves to its address and then saves with PATCH and the ids', async () => {
    await open('/quizzes/new');
    await type(title(), 'Fracciones');
    await type(option(1), '3/4');
    await click(marks()[0]);
    await click(button('Agregar opción'));
    await type(option(3), '1/8');
    expect(q('[data-testid="quiz-save-state"]').textContent).toContain('Cambios sin guardar');
    const instance = harness.routeDebugElement?.componentInstance;

    await save();
    const post = sent('POST');
    expect(post.request.body).toMatchObject({
      title: 'Fracciones',
      courseId: 'c1',
      questions: [
        {
          type: 'SINGLE_CHOICE',
          points: 1,
          options: [
            { option: '3/4', isCorrect: true },
            { option: '', isCorrect: false },
            { option: '1/8', isCorrect: false },
          ],
        },
      ],
    });
    // A second press while saving does nothing.
    await save();
    http.expectNone(QUIZZES);
    post.flush(answerTo(post.request.body as Body));
    await settle();

    expect(TestBed.inject(Router).url).toBe('/quizzes/q1');
    expect(harness.routeDebugElement?.componentInstance).toBe(instance);
    expect(toast.showSuccess).toHaveBeenCalledWith('Quiz guardado');
    expect(header(1).getAttribute('aria-expanded')).toBe('true');
    // Saved, so it now says what is missing.
    expect(q('[data-testid="question-issues"]').textContent).toContain('Falta el texto de la pregunta');
    expect(q('[data-testid="question-issues"]').textContent).toContain('Hay opciones vacías');
    shows('Faltan datos en 1 pregunta', 'Todo guardado');
    http.expectNone(`${QUIZZES}/q1`);

    await type(title(), 'Fracciones 2');
    await save();
    const patch = sent('PATCH', `${QUIZZES}/q1`);
    expect((patch.request.body as Body).questions[0].id).toBe('p0');
    expect((patch.request.body as Body).questions[0].options.map((o) => o.id)).toEqual(['o0-0', 'o0-1', 'o0-2']);
    patch.flush(answerTo(patch.request.body as Body));
    await settle();
  });

  it('keeps what is typed while saving, and the focus', async () => {
    await open('/quizzes/q9');
    await click(header(1));
    await type(title(), 'Uno');
    await save();
    const patch = sent('PATCH', `${QUIZZES}/q9`);
    await type(option(2), 'mientras tanto');
    document.body.appendChild(harness.fixture.nativeElement);
    option(2).focus();
    const focused = option(2);
    patch.flush(answerTo(patch.request.body as Body, 'q9'));
    await settle();

    expect(option(2)).toBe(focused);
    expect(document.activeElement).toBe(focused);
    expect(focused.value).toBe('mientras tanto');
    expect(header(1).getAttribute('aria-expanded')).toBe('true');
    shows('Cambios sin guardar');
    harness.fixture.nativeElement.remove();
  });

  const newQuizBeingSaved = async () => {
    await open('/quizzes/new');
    await type(title(), 'Fracciones');
    await save();
    const post = sent('POST');
    await type(option(1), 'mientras tanto');
    return post;
  };
  const url = () => TestBed.inject(Router).url;
  const goTo = async (address: string) => {
    await TestBed.inject(Router).navigateByUrl(address);
    await settle();
  };

  it('takes its address after the first save without asking, keeping what was typed meanwhile', async () => {
    const post = await newQuizBeingSaved();
    document.body.appendChild(harness.fixture.nativeElement);
    option(1).focus();
    const focused = option(1);
    confirmed = false;
    post.flush(answerTo(post.request.body as Body));
    await settle();

    expect(confirm).not.toHaveBeenCalled();
    expect(url()).toBe('/quizzes/q1');
    expect(document.activeElement).toBe(focused);
    expect(focused.value).toBe('mientras tanto');
    expect(header(1).getAttribute('aria-expanded')).toBe('true');
    shows('Cambios sin guardar');
    harness.fixture.nativeElement.remove();

    await goTo('/quizzes');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(url()).toBe('/quizzes/q1');
  });

  it('asks when leaving during the first save, and takes its address if the person stays', async () => {
    const post = await newQuizBeingSaved();
    const answer = new Subject<boolean>();
    confirm.mockReturnValueOnce(answer);
    const leaving = TestBed.inject(Router).navigateByUrl('/quizzes');
    await settle();
    post.flush(answerTo(post.request.body as Body));
    await settle();
    expect(url()).toBe('/quizzes/new');

    answer.next(false);
    answer.complete();
    await leaving;
    await settle();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(url()).toBe('/quizzes/q1');
    expect(option(1).value).toBe('mientras tanto');
  });

  it('lets the person leave during the first save, and stays gone', async () => {
    const post = await newQuizBeingSaved();
    const answer = new Subject<boolean>();
    confirm.mockReturnValueOnce(answer);
    const leaving = TestBed.inject(Router).navigateByUrl('/quizzes');
    await settle();
    post.flush(answerTo(post.request.body as Body));
    await settle();
    answer.next(true);
    answer.complete();
    await leaving;
    await settle();
    expect(url()).toBe('/quizzes');
  });

  it.each(['/quizzes/q2', '/quizzes/new'])('asks before going from a changed quiz to %s', async (address) => {
    await open('/quizzes/q9');
    await click(header(1));
    await type(title(), 'Otro');
    confirmed = false;
    await goTo(address);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(url()).toBe('/quizzes/q9');
    expect(title().value).toBe('Otro');
    expect(header(1).getAttribute('aria-expanded')).toBe('true');
    http.expectNone(`${QUIZZES}/q2`);
  });

  it('starts an empty quiz, with the only course, on going from a quiz to a new one', async () => {
    await open('/quizzes/new');
    await type(title(), 'Uno');
    await save();
    const post = sent('POST');
    post.flush(answerTo(post.request.body as Body));
    await settle();
    await goTo('/quizzes/new');

    expect(confirm).not.toHaveBeenCalled();
    expect(title().value).toBe('');
    expect(q<HTMLInputElement>('[data-field="course"] input').value).toBe('Mate 7 · 7°');
    expect(q('[data-testid="quiz-save-state"]').textContent?.trim()).toBe('');
  });

  it('leaves another quiz alone when a save answers after the person went on to it', async () => {
    await open('/quizzes/q9');
    await type(title(), 'Otro');
    await save();
    const patch = sent('PATCH', `${QUIZZES}/q9`);
    await goTo('/quizzes/new');
    patch.flush(answerTo(patch.request.body as Body, 'q9'));
    await settle();
    expect(url()).toBe('/quizzes/new');
    expect(title().value).toBe('');
    expect(button('Más acciones')).toBeUndefined();
  });

  it('does not count a saved question’s formats as a change', async () => {
    const formatted = {
      ...stored,
      details: '<ul><li><p><strong>Lee</strong></p></li></ul>',
      questions: [
        {
          ...stored.questions[0],
          question:
            '<p><strong>Suma</strong></p><table><tbody><tr><th><p>A</p></th></tr><tr><td><p>1</p></td></tr></tbody></table><ul><li><p>uno</p></li></ul>',
        },
      ],
    };
    await open('/quizzes/q9', oneCourse, formatted);
    const unsaved = () => q('[data-testid="quiz-save-state"]').textContent?.trim();
    await click(header(1));
    const editable = q('[contenteditable][aria-label="Texto de la pregunta 1"]');
    expect(editable.querySelector('table')).not.toBeNull();
    // Looking at it: the cursor goes in and moves, and the language changes what the editor is called.
    editable.dispatchEvent(new FocusEvent('focus'));
    editable.dispatchEvent(new FocusEvent('blur'));
    editorOf(editable).commands.setTextSelection(3);
    await settle();
    expect(unsaved()).toBe('Todo guardado');
    await speakEnglish();
    await settle();
    expect(unsaved()).toBe('All changes saved');
    await click(header(1));
    expect(unsaved()).toBe('All changes saved');
  });

  it('opens one question at a time and says what a left one is missing', async () => {
    await open('/quizzes/new');
    await click(button('Agregar pregunta'));

    expect(rows()).toHaveLength(2);
    expect(all('lib-text-editor')).toHaveLength(2);
    expect([header(1), header(2)].map((h) => h.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    expect(header(1).textContent).toContain('Falta el texto de la pregunta');
    expect(header(2).textContent).not.toContain('Falta');
    expect(q('[data-testid="question-issues"]')).toBeNull();
    shows('Faltan datos en 1 pregunta', '2 preguntas · 2 puntos');

    await click(q('[data-testid="quiz-incomplete"]'));
    expect(header(1).getAttribute('aria-expanded')).toBe('true');
  });

  it('changes type keeping the options, with radios or checkboxes', async () => {
    await open('/quizzes/q9');
    await click(header(1));
    expect(checked()).toEqual([true, false]);
    expect(marks().every((m) => m.type === 'radio' && m.name === marks()[0].name && !!m.name)).toBe(true);

    await click(marks()[1]);
    expect(checked()).toEqual([false, true]);

    await select('MULTIPLE_CHOICE');
    expect(marks().every((m) => m.type === 'checkbox')).toBe(true);
    await click(marks()[0]);
    expect(checked()).toEqual([true, true]);

    await select('SINGLE_CHOICE');
    expect(checked()).toEqual([true, false]);

    await select('TRUE_FALSE');
    shows('Verdadero', 'Falso');
    expect(option(1)).toBeNull();
    await click(marks()[1]);

    await select('TEXT');
    shows('El estudiante escribe la respuesta y la calificas tú.');
    expect(marks()).toEqual([]);

    await select('SINGLE_CHOICE');
    expect([option(1).value, option(2).value]).toEqual(['3/4', '2/6']);
    expect(checked()).toEqual([true, false]);

    await select('TRUE_FALSE');
    await save();
    const patch = sent('PATCH', `${QUIZZES}/q9`);
    expect((patch.request.body as Body).questions[0].options).toEqual([
      { option: 'TRUE', isCorrect: false },
      { option: 'FALSE', isCorrect: true },
    ]);
  });

  it('adds an option with Enter in the last one, up to 10', async () => {
    await open('/quizzes/new');
    for (let n = 2; n < 10; n++) {
      option(n).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
      await settle();
    }
    expect(option(10)).not.toBeNull();
    expect(button('Agregar opción')).toBeUndefined();
    shows('Una pregunta admite hasta 10 opciones.');
    await click(button('Quitar la opción 10'));
    expect(option(10)).toBeNull();
  });

  it('deletes an empty question at once and asks about one with content', async () => {
    await open('/quizzes/new');
    await click(button('Eliminar pregunta'));
    expect(confirm).not.toHaveBeenCalled();
    expect(rows().filter((r) => r.querySelector('button'))).toHaveLength(0);
    shows('Este quiz aún no tiene preguntas.');

    await click(button('Agregar pregunta'));
    await type(option(1), 'algo');
    confirmed = false;
    await click(button('Eliminar pregunta'));
    expect(confirm).toHaveBeenCalled();
    expect(option(1).value).toBe('algo');
  });

  it('stops at 100 questions', async () => {
    const many = { ...stored, questions: Array.from({ length: 100 }, (_, i) => ({ ...stored.questions[0], id: `p${i}` })) };
    await open('/quizzes/q9', oneCourse, many);

    expect(button('Agregar pregunta').disabled).toBe(true);
    shows('Un quiz admite hasta 100 preguntas.');
    expect(all('lib-text-editor')).toHaveLength(1);
  });

  it('stops the save on field errors and goes to the field', async () => {
    await open('/quizzes/new', twoCourses);
    document.body.appendChild(harness.fixture.nativeElement);
    await save();
    http.expectNone(QUIZZES);
    shows('Escribe un título', 'Elige el curso');
    expect(document.activeElement).toBe(title());
    expect(title().getAttribute('aria-describedby')).toBeTruthy();
    harness.fixture.nativeElement.remove();
  });

  it.each([
    ['0.4'],
    ['101'],
    ['1.3'],
  ])('refuses %s points, opening the question', async (value) => {
    await open('/quizzes/q9');
    await click(header(1));
    await type(q<HTMLInputElement>('input[type="number"]'), value);
    await click(header(1));
    document.body.appendChild(harness.fixture.nativeElement);
    await save();
    http.expectNone(`${QUIZZES}/q9`);
    shows('Los puntos van de 0.5 a 100, de medio en medio');
    expect(document.activeElement).toBe(q('input[type="number"]'));
    harness.fixture.nativeElement.remove();
  });

  it('refuses a title or an option that is too long', async () => {
    await open('/quizzes/q9');
    await type(title(), 'x'.repeat(201));
    await save();
    http.expectNone(`${QUIZZES}/q9`);
    shows('El título no puede tener más de 200 caracteres');

    await type(title(), 'bien');
    await click(header(1));
    await type(option(1), 'x'.repeat(501));
    await save();
    http.expectNone(`${QUIZZES}/q9`);
    shows('Una opción no puede tener más de 500 caracteres');
  });

  it('saves a question with no points', async () => {
    await open('/quizzes/q9');
    await click(header(1));
    await type(q<HTMLInputElement>('input[type="number"]'), '');
    shows('Sin puntos', 'Faltan los puntos');
    await save();
    expect((sent('PATCH', `${QUIZZES}/q9`).request.body as Body).questions[0].points).toBeNull();
  });

  it('shows the API’s error and keeps the content', async () => {
    await open('/quizzes/q9');
    await type(title(), 'Otro');
    await save();
    sent('PATCH', `${QUIZZES}/q9`).flush({ message: 'No se pudo' }, { status: 409, statusText: 'x' });
    await settle();
    expect(toast.showError).toHaveBeenCalledWith('No se pudo');
    expect(title().value).toBe('Otro');
    shows('Cambios sin guardar');
  });

  it('asks before leaving with unsaved changes, and when closing the tab', async () => {
    await open('/quizzes/q9');
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    await type(title(), 'Otro');
    expect(unload()).toBe(true);

    confirmed = false;
    await TestBed.inject(Router).navigateByUrl('/quizzes');
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambios sin guardar' }));
    expect(TestBed.inject(Router).url).toBe('/quizzes/q9');

    confirmed = true;
    await TestBed.inject(Router).navigateByUrl('/quizzes');
    expect(TestBed.inject(Router).url).toBe('/quizzes');
  });

  it('leaves without asking after saving', async () => {
    await open('/quizzes/q9');
    await type(title(), 'Otro');
    await save();
    const patch = sent('PATCH', `${QUIZZES}/q9`);
    patch.flush(answerTo(patch.request.body as Body, 'q9'));
    await settle();
    await TestBed.inject(Router).navigateByUrl('/quizzes');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('deletes a saved quiz after asking, and leaves without asking again', async () => {
    await open('/quizzes/q9');
    await type(title(), 'sin guardar');
    void (harness.routeDebugElement?.componentInstance as unknown as { remove(): Promise<void> }).remove();
    await settle();
    sent('DELETE', `${QUIZZES}/q9`).flush({ id: 'q9' });
    await settle();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Eliminar quiz' }));
    expect(TestBed.inject(Router).url).toBe('/quizzes');
  });

  const load = async (status: number, message?: string) => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/quizzes/q9', QuizEditor);
    await settle();
    expect(text()).toContain('Cargando el quiz');
    expect(text()).not.toContain('Quiz no encontrado');
    http.expectOne(`${QUIZZES}/q9`).flush(message ? { message } : null, { status, statusText: 'x' });
    await settle();
  };

  it('says a quiz is not found, with the way back', async () => {
    await load(404, 'Quiz no encontrado');
    shows('Quiz no encontrado', 'Volver a los quizzes');
    expect(text()).not.toContain('Reintentar');
  });

  it('offers to try again after another failure', async () => {
    await load(500);
    shows('No se pudo cargar el quiz', 'Reintentar');
    await click(button('Reintentar'));
    http.expectOne(`${QUIZZES}/q9`).flush(stored);
    await settle();
    expect(title().value).toBe('Fracciones');
  });

  it('searches the school’s courses by name, telling equal names apart', async () => {
    await open('/quizzes/new', twoCourses);
    const input = q<HTMLInputElement>('[data-field="course"] input');
    expect(input.value).toBe('');

    await type(input, 'Mate');
    await new Promise((resolve) => setTimeout(resolve, 350));
    await settle();
    const request = http.expectOne((r) => r.url === '/api/v1/courses');
    expect(request.request.params.get('search')).toBe('Mate');
    expect(request.request.params.get('schoolId')).toBe('s1');
    expect(request.request.params.get('orderBy')).toBe('name');
    request.flush({ data: [twoCourses.data[1]], meta: { total: 1 } });
    await settle();
    // One result of a search is not the only course there is.
    expect(input.value).toBe('Mate');
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim())).toEqual(
      expect.arrayContaining(['Mate 7 · 7°', 'Mate 7 · 8°']),
    );
  });

  it('reads in English @FR-LOC-001.7', async () => {
    await speakEnglish();
    await open('/quizzes/new');
    await click(button('Add question'));

    shows('New quiz', 'Draft', 'Save', 'Question 2', 'Single choice', 'Mark the correct', 'Instructions');
    await select('TRUE_FALSE');
    shows('True', 'False');
    expect(q('input[aria-label="Mark option 1 as correct"]')).toBeNull();
    await click(header(1));
    expect(q('input[aria-label="Option 2"]')).not.toBeNull();
    expect(q('input[aria-label="Mark option 2 as correct"]')).not.toBeNull();
    expect(q('[contenteditable][aria-label="Text of question 1"]')).not.toBeNull();
    expect(q('[contenteditable][aria-label="Instructions"]')).not.toBeNull();
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  });
});
