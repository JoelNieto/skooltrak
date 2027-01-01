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
import Auth from '../auth/auth';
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
  timeLimitMinutes: null,
  oneAtATime: false,
  showAnswers: true,
  timezone: 'America/Panama',
  started: false,
  groups: [],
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
  timeLimitMinutes: null,
  oneAtATime: false,
  showAnswers: true,
  timezone: 'America/Panama',
  started: false,
  groups: [],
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
  // jsdom has no modal <dialog>: a stand-in for the copy dialog.
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    // Nor layout: the text editor measures where its cursor is when it takes the focus.
    const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    for (const proto of [Text.prototype, Range.prototype] as unknown as Record<string, unknown>[]) {
      proto['getClientRects'] = () => [rect];
      proto['getBoundingClientRect'] = () => rect;
    }
  });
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
  /** The marks of the questions; the *Programación* tab has radios of its own. */
  const marks = () =>
    all<HTMLInputElement>('[data-testid="quiz-question"] :is(input[type="radio"], input[type="checkbox"])');
  const checked = () => marks().map((m) => m.checked);
  const select = async (value: string) => {
    const element = q<HTMLSelectElement>('select');
    element.value = value;
    element.dispatchEvent(new Event('change'));
    await settle();
  };
  const rows = () => all('[data-testid="quiz-question"]');
  /** Opens an actions menu and returns its entries. */
  const menu = async (name: string) => {
    await click(button(name));
    return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  };
  const choose = async (name: string, item: string) =>
    click((await menu(name)).find((i) => i.textContent?.trim() === item) as HTMLElement);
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
        { provide: Auth, useValue: { isAdmin: signal(false), hasPermission: () => false } },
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
    await choose('Acciones para la pregunta 1', 'Eliminar pregunta');
    expect(confirm).not.toHaveBeenCalled();
    expect(rows().filter((r) => r.querySelector('button'))).toHaveLength(0);
    shows('Este quiz aún no tiene preguntas.');

    await click(button('Agregar pregunta'));
    await type(option(1), 'algo');
    confirmed = false;
    await choose('Acciones para la pregunta 1', 'Eliminar pregunta');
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

  /** Three questions, told apart by their points. */
  const threeQuestions = {
    ...stored,
    questions: [1, 2, 3].map((n) => ({
      ...stored.questions[0],
      id: `p${n}`,
      question: `<p>Número ${n}</p>`,
      points: n,
      options: stored.questions[0].options.map((o) => ({ ...o, id: `${o.id}${n}` })),
    })),
  };
  const order = () => rows().map((r) => r.textContent?.match(/(\d) puntos?/)?.[1]);
  const said = () => q('[data-testid="quiz-announcement"]').textContent?.trim();
  const active = () => document.activeElement?.getAttribute('aria-label');
  const attached = async (run: () => Promise<void>) => {
    document.body.appendChild(harness.fixture.nativeElement);
    try {
      await run();
    } finally {
      harness.fixture.nativeElement.remove();
    }
  };

  it('moves a question with its buttons, keeping it open, focused and announced', async () => {
    await open('/quizzes/q9', oneCourse, threeQuestions);
    await attached(async () => {
      await click(header(3));
      expect(button('Bajar la pregunta 3').disabled).toBe(true);
      expect(button('Subir la pregunta 1').disabled).toBe(true);

      button('Subir la pregunta 3').focus();
      await click(button('Subir la pregunta 3'));
      expect(order()).toEqual(['1', '3', '2']);
      expect(header(2).getAttribute('aria-expanded')).toBe('true');
      expect(said()).toBe('Pregunta 3 movida a la posición 2');
      expect(active()).toBe('Subir la pregunta 2');
      expect(option(1).value).toBe('3/4');

      // At the top that button has nothing left to do: the other one takes the focus.
      await click(button('Subir la pregunta 2'));
      expect(order()).toEqual(['3', '1', '2']);
      expect(active()).toBe('Bajar la pregunta 1');
    });
    await save();
    const patch = sent('PATCH', `${QUIZZES}/q9`);
    expect((patch.request.body as Body).questions.map((each) => each.id)).toEqual(['p3', 'p1', 'p2']);
  });

  it('moves a question from its menu, with what does nothing disabled', async () => {
    await open('/quizzes/q9', oneCourse, threeQuestions);
    await attached(async () => {
      const entries = await menu('Acciones para la pregunta 1');
      expect(entries.map((e) => e.textContent?.trim())).toEqual([
        'Subir',
        'Bajar',
        'Mover al inicio',
        'Mover al final',
        'Duplicar',
        'Eliminar pregunta',
      ]);
      expect(entries.map((e) => e.getAttribute('aria-disabled') === 'true')).toEqual([
        true,
        false,
        true,
        false,
        false,
        false,
      ]);
      await click(entries[3]);
      expect(order()).toEqual(['2', '3', '1']);
      expect(said()).toBe('Pregunta 1 movida a la posición 3');
      expect(active()).toBe('Acciones para la pregunta 3');
      await choose('Acciones para la pregunta 3', 'Mover al inicio');
      expect(order()).toEqual(['1', '2', '3']);
    });
    expect(q('[data-testid="quiz-save-state"]').textContent).toContain('Todo guardado');
  });

  it('moves an option with its mark, and what is typed after goes to the right one', async () => {
    await open('/quizzes/q9');
    await attached(async () => {
      await click(header(1));
      expect(button('Subir la opción 1').disabled).toBe(true);
      expect(button('Bajar la opción 2').disabled).toBe(true);

      await click(button('Bajar la opción 1'));
      expect([option(1).value, option(2).value]).toEqual(['2/6', '3/4']);
      expect(checked()).toEqual([false, true]);
      expect(said()).toBe('Opción 1 movida a la posición 2');
      expect(active()).toBe('Subir la opción 2');
      await type(option(2), '6/8');

      // The menu a phone has instead of the buttons.
      await choose('Acciones para la opción 2', 'Subir');
      expect([option(1).value, option(2).value]).toEqual(['6/8', '2/6']);
      expect(checked()).toEqual([true, false]);
      expect(active()).toBe('Acciones para la opción 1');
    });
    await save();
    expect((sent('PATCH', `${QUIZZES}/q9`).request.body as Body).questions[0].options).toEqual([
      { id: 'a', option: '6/8', isCorrect: true },
      { id: 'b', option: '2/6', isCorrect: false },
    ]);
  });

  it('gives true or false no actions on its options', async () => {
    await open('/quizzes/new');
    await select('TRUE_FALSE');
    expect(button('Acciones para la opción 1')).toBeUndefined();
    expect(button('Subir la opción 1')).toBeUndefined();
  });

  it('duplicates a question: next, open, with its text focused, and independent', async () => {
    await open('/quizzes/q9', oneCourse, threeQuestions);
    await attached(async () => {
      await choose('Acciones para la pregunta 1', 'Duplicar');
      expect(order()).toEqual(['1', '1', '2', '3']);
      expect(header(2).getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Texto de la pregunta 2');
      expect(checked()).toEqual([true, false]);
      await type(option(1), 'otra');
      await click(header(1));
      expect(option(1).value).toBe('3/4');
    });
    await save();
    const { questions } = sent('PATCH', `${QUIZZES}/q9`).request.body as Body;
    expect(questions[1]).toMatchObject({ type: 'SINGLE_CHOICE', question: '<p>Número 1</p>', points: 1 });
    expect(questions[1].id).toBeUndefined();
    expect(questions[1].options).toEqual([
      { option: 'otra', isCorrect: true },
      { option: '2/6', isCorrect: false },
    ]);
  });

  it('cannot duplicate at 100 questions', async () => {
    const many = { ...stored, questions: Array.from({ length: 100 }, (_, i) => ({ ...stored.questions[0], id: `p${i}` })) };
    await open('/quizzes/q9', oneCourse, many);
    const duplicate = (await menu('Acciones para la pregunta 1')).find((e) => e.textContent?.trim() === 'Duplicar');
    expect(duplicate?.getAttribute('aria-disabled')).toBe('true');
  });

  const paper = () => all('[data-testid="paper-question"]');
  const goBack = async () => {
    await click(button('Volver a editar'));
    await settle();
  };
  const listenToHistory = () => TestBed.inject(Router).setUpLocationChangeListener();

  it('previews the draft as it is, without the key, keeping and sending nothing @FR-ACA-004.4', async () => {
    await open('/quizzes/q9');
    listenToHistory();
    await attached(async () => {
      await type(title(), 'Sin guardar');
      await click(button('Vista previa'));

      expect(url()).toBe('/quizzes/q9?preview=true');
      expect(confirm).not.toHaveBeenCalled();
      const page = q('app-quiz-preview');
      expect(document.activeElement).toBe(page.querySelector('h1'));
      expect(screenText(page)).toContain('Vista previa: así verán el quiz tus estudiantes.');
      expect(screenText(page)).toContain('Sin guardar');
      expect(screenText(page)).toContain('Mate 7');
      expect(screenText(page)).toContain('Repaso');
      expect(screenText(page)).toContain('1 pregunta · 2 puntos');
      expect(title().closest('[hidden]')).not.toBeNull();
      const radios = () => [...paper()[0].querySelectorAll<HTMLInputElement>('input[type="radio"]')];
      expect(radios().map((r) => r.checked)).toEqual([false, false]);
      await click(radios()[1]);
      expect(radios().map((r) => r.checked)).toEqual([false, true]);

      await goBack();
      expect(url()).toBe('/quizzes/q9');
      expect(q('app-quiz-preview')).toBeNull();
      expect(title().closest('[hidden]')).toBeNull();
      expect(title().value).toBe('Sin guardar');
      expect(document.activeElement).toBe(button('Vista previa'));

      await click(button('Vista previa'));
      expect(radios().map((r) => r.checked)).toEqual([false, false]);
    });
    http.expectNone((r) => r.url.startsWith(QUIZZES));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('shows what is missing in the preview, and says when there are no questions', async () => {
    await open('/quizzes/new');
    await click(button('Vista previa'));
    expect(screenText(paper()[0])).toContain('Sin texto');
    expect(screenText(paper()[0])).toContain('Opción vacía');
    listenToHistory();
    await goBack();
    await choose('Acciones para la pregunta 1', 'Eliminar pregunta');
    await click(button('Vista previa'));
    expect(screenText(q('app-quiz-preview'))).toContain('Este quiz aún no tiene preguntas.');
  });

  it('shows the preview on reloading a saved quiz, and leaves it without history', async () => {
    await open('/quizzes/q9?preview=true');
    expect(paper()).toHaveLength(1);
    await goBack();
    expect(url()).toBe('/quizzes/q9');
    expect(q('app-quiz-preview')).toBeNull();
  });

  it('shows the editor on reloading a new quiz on its preview', async () => {
    await open('/quizzes/new?preview=true');
    expect(url()).toBe('/quizzes/new');
    expect(q('app-quiz-preview')).toBeNull();
    expect(title().closest('[hidden]')).toBeNull();
    await click(button('Vista previa'));
    expect(paper()).toHaveLength(1);
  });

  it('gives the new quiz its address once a preview opened during its first save is closed', async () => {
    const post = await newQuizBeingSaved();
    listenToHistory();
    await click(button('Vista previa'));
    post.flush(answerTo(post.request.body as Body));
    await settle();
    expect(url()).toBe('/quizzes/new?preview=true');
    expect(paper()).toHaveLength(1);

    await goBack();
    await settle();
    expect(url()).toBe('/quizzes/q1');
    expect(option(1).value).toBe('mientras tanto');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('keeps the preview in the bar’s menu on a phone, also before the first save', async () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = (query: string) => ({ ...matchMedia(query), matches: query.includes('max-width') });
    try {
      await open('/quizzes/new');
      expect(button('Vista previa')).toBeUndefined();
      const entries = await menu('Más acciones');
      expect(entries.map((e) => e.textContent?.trim())).toEqual(['Vista previa']);
      await click(entries[0]);
      expect(url()).toBe('/quizzes/new?preview=true');
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  describe('copying @FR-ACA-004.5', () => {
    const dialog = () => document.querySelector('app-quiz-copy-dialog') as HTMLElement;
    const inDialog = <T extends Element = HTMLElement>(selector: string) => dialog().querySelector<T>(selector) as T;
    const submit = () => inDialog<HTMLButtonElement>('button[type="submit"]');
    const COPY = `${QUIZZES}/q9/copy`;
    const copied = { ...stored, id: 'z1', title: 'Copia de Fracciones', course: { id: 'c2', name: 'Mate 7' } };
    const flushDialogCourses = async () => {
      for (const request of http.match((r) => r.url === '/api/v1/courses')) request.flush(twoCourses);
      await settle();
    };
    const openCopy = async () => {
      await choose('Más acciones', 'Copiar');
      await flushDialogCourses();
    };
    const arriveAtCopy = async () => {
      await settle();
      expect(url()).toBe('/quizzes/z1');
      http.expectOne(`${QUIZZES}/z1`).flush(copied);
      await settle();
    };

    afterEach(() => document.querySelectorAll('lib-modal').forEach((m) => m.remove()));

    it('copies a saved quiz and opens the copy with a clean page', async () => {
      await open('/quizzes/q9');
      await click(header(1));
      await openCopy();

      expect(inDialog<HTMLInputElement>('input[data-field="copy-title"]').value).toBe('Copia de Fracciones');
      expect(inDialog<HTMLInputElement>('app-quiz-course-combobox input').value).toContain('Mate 7');
      expect(submit().textContent?.trim()).toBe('Copiar quiz');

      await click(submit());
      await click(submit());
      const post = sent('POST', COPY);
      expect(post.request.body).toEqual({ title: 'Copia de Fracciones', courseId: 'c1' });
      post.flush(copied);
      await arriveAtCopy();

      expect(toast.showSuccess).toHaveBeenCalledWith('Quiz copiado');
      expect(dialog()).toBeNull();
      expect(title().value).toBe('Copia de Fracciones');
      expect(header(1).getAttribute('aria-expanded')).toBe('false');
      expect(q('app-quiz-preview')).toBeNull();
      expect(q<HTMLInputElement>('[data-field="course"] input').value).toContain('Mate 7');
      expect(confirm).not.toHaveBeenCalled();
    });

    it('saves unsaved changes first, and keeps what was typed when either fails', async () => {
      await open('/quizzes/q9');
      await type(title(), 'Otro');
      await openCopy();
      expect(submit().textContent?.trim()).toBe('Guardar y copiar');
      await type(inDialog<HTMLInputElement>('input[data-field="copy-title"]'), 'Mi copia');

      await click(submit());
      http.expectNone(COPY);
      sent('PATCH', `${QUIZZES}/q9`).flush({ message: 'No se guardó' }, { status: 409, statusText: 'x' });
      await settle();
      expect(dialog().textContent).toContain('No se guardó');
      expect(inDialog<HTMLInputElement>('input[data-field="copy-title"]').value).toBe('Mi copia');
      http.expectNone(COPY);

      await click(submit());
      const patch = sent('PATCH', `${QUIZZES}/q9`);
      patch.flush(answerTo(patch.request.body as Body, 'q9'));
      await settle();
      sent('POST', COPY).flush(null, { status: 500, statusText: 'x' });
      await settle();
      expect(dialog().textContent).toContain('No se pudo copiar el quiz');
      expect(submit().textContent?.trim()).toBe('Copiar quiz');

      await click(submit());
      http.expectNone(`${QUIZZES}/q9`);
      sent('POST', COPY).flush(copied);
      await arriveAtCopy();
      expect(confirm).not.toHaveBeenCalled();
    });

    it('does not open over a field that stops the save, and focuses it', async () => {
      await open('/quizzes/q9');
      await attached(async () => {
        await type(title(), '');
        await choose('Más acciones', 'Copiar');
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(title());
      });
      http.expectNone((r) => r.url.startsWith(QUIZZES));
    });

    it('is not offered before the first save', async () => {
      await open('/quizzes/new');
      expect(button('Más acciones')).toBeUndefined();
    });
  });

  describe('correcting the answer key @FR-ACA-004.16', () => {
    const KEY = `${QUIZZES}/q9/questions/p1/key`;
    const started = { ...stored, started: true };
    const effect = { changed: 4, up: 3, down: 1, keptByHand: 2, reasonRequired: false };
    const dialog = () => document.querySelector('app-quiz-key-dialog') as HTMLElement;
    const inDialog = <T extends Element = HTMLInputElement>(selector: string) =>
      dialog().querySelector<T>(selector) as T;
    const radios = () => [...dialog().querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    const submit = async () => {
      inDialog<HTMLFormElement>('form').requestSubmit();
      await settle();
    };
    const said = () => dialog().textContent?.replace(/\s+/g, ' ') ?? '';
    const fix = () => button('Cambiar la respuesta correcta de la pregunta 1');
    const previewed = async (value: object) => {
      const request = http.expectOne({ method: 'POST', url: `${KEY}/preview` });
      request.flush(value);
      await settle();
      return request.request.body;
    };
    const corrected = async (value: object = effect, status = 200) => {
      const request = http.expectOne({ method: 'PUT', url: KEY });
      request.flush(value, { status, statusText: 'x' });
      await settle();
      return request.request.body;
    };

    afterEach(() => document.querySelectorAll('lib-modal').forEach((m) => m.remove()));

    it('is offered only for the closed questions of a quiz that has started', async () => {
      await open('/quizzes/q9');
      expect(fix()).toBeUndefined();
    });

    it('is not offered for a written question', async () => {
      const written = { id: 'p2', type: 'TEXT', question: '<p>Explica</p>', points: 1, options: [] };
      await open('/quizzes/q9', oneCourse, { ...started, questions: [...stored.questions, written] });
      expect(fix()).toBeDefined();
      expect(button('Cambiar la respuesta correcta de la pregunta 2')).toBeUndefined();
    });

    it('says in the same dialog what would change, and keeps the choice on going back', async () => {
      await open('/quizzes/q9', oneCourse, started);
      await click(fix());
      expect(radios().map((r) => r.checked)).toEqual([true, false]);
      await submit();
      expect(said()).toContain('Marca una respuesta distinta de la actual');
      http.expectNone(`${KEY}/preview`);

      await click(radios()[1]);
      await submit();
      expect(await previewed(effect)).toEqual({ correctOptionIds: ['b'] });
      expect(said()).toContain('Cambian los puntos de 4 respuestas: 3 suben y 1 baja');
      expect(said()).toContain('2 respuestas conservan los puntos puestos a mano');
      expect(said()).toContain('Cambiar y volver a calificar');
      expect(document.querySelectorAll('lib-modal')).toHaveLength(1);
      expect(inDialog('[data-field="reason"]')).toBeNull();

      await click([...dialog().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Volver') as HTMLElement);
      expect(radios().map((r) => r.checked)).toEqual([false, true]);
      http.expectNone(KEY);
    });

    it.each([
      [{ changed: 1, up: 1, down: 0, keptByHand: 1 }, 'Cambian los puntos de 1 respuesta: 1 sube', '1 respuesta conserva'],
      [{ changed: 2, up: 0, down: 2, keptByHand: 0 }, 'Cambian los puntos de 2 respuestas: 2 bajan', 'bajan'],
      [{ changed: 0, up: 0, down: 0, keptByHand: 0 }, 'Ningún puntaje cambia', 'Cambiar'],
    ])('counts %j', async (counts, first, second) => {
      await open('/quizzes/q9', oneCourse, started);
      await click(fix());
      await click(radios()[1]);
      await submit();
      await previewed({ ...counts, reasonRequired: false });
      expect(said()).toContain(first);
      expect(said()).toContain(second);
      expect(said().includes('volver a calificar')).toBe(counts.changed > 0);
    });

    it('asks for the reason when a student sees their score, also when that happens meanwhile', async () => {
      await open('/quizzes/q9', oneCourse, started);
      await click(fix());
      await click(radios()[1]);
      await submit();
      await previewed(effect);
      await submit();
      await corrected({ code: 'QUIZ_REASON_REQUIRED', message: 'Escribe el motivo del cambio' }, 400);
      expect(said()).toContain('Escribe el motivo del cambio');
      await submit();
      http.expectNone(KEY);
      await type(inDialog('[data-field="reason"]'), 'Marqué la que no era');
      await submit();
      expect(await corrected()).toEqual({ correctOptionIds: ['b'], reason: 'Marqué la que no era' });
      expect(dialog()).toBeNull();
    });

    it('shows the new key keeping what is unsaved, and a later save sends it', async () => {
      await open('/quizzes/q9', oneCourse, started);
      await type(title(), 'Fracciones 2');
      await click(header(1));
      await click(fix());
      await click(radios()[1]);
      await submit();
      await previewed(effect);
      await submit();
      await corrected();

      expect(toast.showSuccess).toHaveBeenCalledWith('Respuesta correcta cambiada');
      expect(checked()).toEqual([false, true]);
      expect(title().value).toBe('Fracciones 2');
      shows('Cambios sin guardar');

      await save();
      const patch = sent('PATCH', `${QUIZZES}/q9`);
      const body = patch.request.body as Body;
      expect(body.title).toBe('Fracciones 2');
      expect(body.questions[0].options.map((o) => [o.id, o.isCorrect])).toEqual([
        ['a', false],
        ['b', true],
      ]);
      patch.flush({ ...answerTo(body, 'q9'), started: true });
      await settle();
      shows('Todo guardado');
    });

    it('leaves nothing unsaved by itself', async () => {
      await open('/quizzes/q9', oneCourse, started);
      await click(fix());
      await click(radios()[1]);
      await submit();
      await previewed(effect);
      await submit();
      await corrected();
      expect(text()).not.toContain('Cambios sin guardar');
    });

    it('reads in English', async () => {
      await open('/quizzes/q9', oneCourse, started);
      await speakEnglish();
      await settle();
      await click(button('Change the right answer to question 1'));
      await click(radios()[1]);
      await submit();
      await previewed(effect);
      expect(said()).toContain('The points of 4 answers change: 3 go up and 1 goes down');
      expect(said()).toContain('2 answers keep the points set by hand');
      expect(said()).toContain('Change and grade again');
      document.documentElement.lang = 'es';
    });
  });

  describe('asked for from a course, `?course=` @FR-ACA-004.20', () => {
    const COURSE = '/api/v1/courses/c2';
    const asked = (change: object = {}) => ({
      id: 'c2',
      name: 'Mate 7',
      schoolId: 's1',
      viewer: { kind: 'STAFF' },
      ...change,
    });
    const chosen = () => q<HTMLInputElement>('[data-field="course"] input').value;
    const openFor = async (answer: object, status = 200) => {
      await open('/quizzes/new?course=c2', twoCourses);
      http.expectOne(COURSE).flush(answer, { status, statusText: 'x' });
      await settle();
    };

    it('starts with that course chosen, which is not a change of the teacher’s', async () => {
      await openFor(asked());

      expect(chosen()).toBe('Mate 7 · 8°');
      expect(q('[data-testid="quiz-save-state"]').textContent?.trim()).toBe('');
      await TestBed.inject(Router).navigateByUrl('/quizzes');
      expect(confirm).not.toHaveBeenCalled();
    });

    it('saves the quiz in it, and the address drops the question', async () => {
      await openFor(asked());
      await type(title(), 'Fracciones');
      await save();

      const post = sent('POST');
      expect((post.request.body as Body).courseId).toBe('c2');
      post.flush(answerTo(post.request.body as Body));
      await settle();
      expect(TestBed.inject(Router).url).toBe('/quizzes/q1');
    });

    it.each([
      ['an unknown course', { message: 'no' }, 403],
      ['one the person only looks at', asked({ viewer: { kind: 'HOMEROOM' } }), 200],
      ['one of another school', asked({ schoolId: 's2' }), 200],
    ])('ignores %s', async (_, answer, status) => {
      await openFor(answer, status);

      expect(chosen()).toBe('');
      expect(q('[data-testid="quiz-save-state"]').textContent?.trim()).toBe('');
    });
  });
});
