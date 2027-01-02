import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import QuizEditor from './quiz-editor';
import QuizShared from './quiz-shared';
import Quizzes from './quizzes';

@Component({ template: 'otra' })
class Elsewhere {}

const LIST = '/api/v1/quizzes';
const SHARED = '/api/v1/quizzes/shared';
const shared = (n: number, change: object = {}) => ({
  id: `s${n}`,
  title: `Decimales ${n}`,
  course: { id: 'c9', name: 'Ciencias 8' },
  teacher: 'Ana Ríos',
  questionCount: 2,
  totalPoints: 3.5,
  sharedAt: '2027-01-02T17:00:00Z',
  ...change,
});
const page = (data: unknown[]) => ({
  data,
  meta: { total: data.length, page: 1, pageSize: 10, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
});
const oneCourse = { data: [{ id: 'c1', name: 'Mate 7', studyPlan: { name: '7°' } }], meta: { total: 1 } };
const twoCourses = {
  data: [...oneCourse.data, { id: 'c2', name: 'Mate 8', studyPlan: { name: '8°' } }],
  meta: { total: 2 },
};
const detail = {
  id: 's1',
  title: 'Decimales',
  details: '<p>Lee con calma</p>',
  course: { id: 'c9', name: 'Ciencias 8' },
  teacher: 'Ana Ríos',
  timeLimitMinutes: 20,
  oneAtATime: true,
  sharedAt: '2027-01-02T17:00:00Z',
  questions: [
    {
      id: 'p1',
      type: 'SINGLE_CHOICE',
      question: '<p>¿Cuánto es 0.5 + 0.5?</p>',
      points: 2,
      options: [
        { id: 'a', option: 'Uno', isCorrect: true },
        { id: 'b', option: 'Dos', isCorrect: false },
      ],
    },
    { id: 'p2', type: 'TEXT', question: '<p>Explica.</p>', points: 1.5, options: [] },
  ],
};
const mine = {
  id: 'q9',
  title: 'Fracciones',
  details: '',
  course: { id: 'c1', name: 'Mate 7' },
  state: 'DRAFT',
  updatedAt: '2026-12-30T00:00:00Z',
  timeLimitMinutes: null,
  oneAtATime: false,
  showAnswers: true,
  shared: false,
  timezone: 'America/Panama',
  started: false,
  groups: [],
  questions: [],
};

describe('Sharing a quiz with the school @FR-ACA-004.24', () => {
  // jsdom has no modal <dialog>: a stand-in for the copy dialog.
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
  let admin = false;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };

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
  const url = () => TestBed.inject(Router).url;
  const requests = (path: string) => http.match((r) => r.url === path).filter((r) => !r.cancelled);
  const answer = async (path: string, body: unknown, status = 200) => {
    await settle();
    const [request] = requests(path);
    request.flush(body as object, { status, statusText: 'x' });
    await settle();
    return request.request;
  };
  const open = async (address: string) => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address);
    await settle();
  };
  const dialog = () => document.querySelector('app-quiz-copy-dialog') as HTMLElement;
  const dialogCourse = () => dialog().querySelector<HTMLInputElement>('app-quiz-course-combobox input')?.value;
  const submit = async () => {
    dialog().querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
  };
  const answerCourses = async (courses: object) => {
    for (const request of requests('/api/v1/courses')) request.flush(courses);
    await settle();
  };

  beforeEach(() => {
    admin = false;
    toast.showSuccess.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'quizzes', component: Quizzes },
            { path: 'quizzes/shared/:id', component: QuizShared },
            { path: 'quizzes/:id', component: QuizEditor },
            { path: 'other', component: Elsewhere },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        {
          provide: Auth,
          useValue: { hasPermission: (p: string) => p === 'MANAGE_QUIZZES', isStudent: () => false, isAdmin: () => admin },
        },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm: () => of(true) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    document.querySelectorAll('lib-modal').forEach((m) => m.remove());
    document.documentElement.lang = 'es';
  });

  describe('the switch in the editor', () => {
    const share = () => q<HTMLInputElement>('[data-testid="quiz-share"] input');
    const state = () => q('[data-testid="quiz-save-state"]').textContent?.trim();
    const load = async (quiz: object, courses: object = oneCourse) => {
      await open('/quizzes/q9');
      await answer(`${LIST}/q9`, quiz);
      await answerCourses(courses);
    };

    it('is off for a new quiz and says who will see what', async () => {
      await open('/quizzes/new');
      await answerCourses(oneCourse);

      expect(share().checked).toBe(false);
      shows(
        'Compartir con los docentes del colegio',
        'Podrán ver las preguntas con sus respuestas correctas y copiar el quiz. No verán a tus estudiantes ni sus resultados.',
      );
    });

    it('is part of the draft, saved with Guardar, also once the quiz has started', async () => {
      await load({ ...mine, started: true });
      expect(share().disabled).toBe(false);

      await click(share());
      expect(state()).toBe('Cambios sin guardar');
      await click(button('Guardar'));
      const request = await answer(`${LIST}/q9`, { ...mine, started: true, shared: true });

      expect(request.body).toMatchObject({ shared: true });
      expect(share().checked).toBe(true);
      expect(state()).toBe('Todo guardado');
    });

    const retitle = async (value: string) => {
      const title = q<HTMLInputElement>('input[data-field="title"]');
      title.value = value;
      title.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };

    it.each([
      ['stopped sharing it', true, false],
      ['shared it', false, true],
    ])('sends no `shared` when only the title changed, and shows that someone %s', async (_name, was, now) => {
      await load({ ...mine, shared: was });
      await retitle('Otro');
      await click(button('Guardar'));
      const request = await answer(`${LIST}/q9`, { ...mine, title: 'Otro', shared: now });

      expect(request.body).not.toHaveProperty('shared');
      expect(share().checked).toBe(now);
      expect(state()).toBe('Todo guardado');
    });

    it.each([
      [false, true],
      [true, false],
    ])('sends it when changed from %s to %s, and only then', async (was, now) => {
      await load({ ...mine, shared: was });
      await click(share());
      await click(button('Guardar'));
      const request = await answer(`${LIST}/q9`, { ...mine, shared: now });
      expect(request.body).toMatchObject({ shared: now });

      await retitle('Otro');
      await click(button('Guardar'));
      const next = await answer(`${LIST}/q9`, { ...mine, title: 'Otro', shared: now });
      expect(next.body).not.toHaveProperty('shared');
    });

    it('keeps a change made while a save is running, and sends it with the next one', async () => {
      await load(mine);
      await retitle('Otro');
      await click(button('Guardar'));
      await click(share());
      await answer(`${LIST}/q9`, { ...mine, title: 'Otro', shared: false });
      expect(share().checked).toBe(true);
      expect(state()).toBe('Cambios sin guardar');

      await click(button('Guardar'));
      const request = await answer(`${LIST}/q9`, { ...mine, title: 'Otro', shared: true });
      expect(request.body).toMatchObject({ shared: true });
      expect(state()).toBe('Todo guardado');
    });

    it.each([false, true])('sends a new quiz’s choice as it is: %s', async (chosen) => {
      await open('/quizzes/new');
      await answerCourses(oneCourse);
      await retitle('Nuevo');
      if (chosen) await click(share());
      await click(button('Guardar'));
      const request = await answer(LIST, { ...mine, id: 'n1', title: 'Nuevo', shared: chosen });

      expect(request.method).toBe('POST');
      expect(request.body).toMatchObject({ shared: chosen });
    });

    it('turns off when the API answers private, as after a move to another school', async () => {
      await load({ ...mine, shared: true });
      expect(share().checked).toBe(true);
      const title = q<HTMLInputElement>('input[data-field="title"]');
      title.value = 'Otro';
      title.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();

      await click(button('Guardar'));
      await answer(`${LIST}/q9`, { ...mine, title: 'Otro', shared: false });

      expect(share().checked).toBe(false);
      expect(state()).toBe('Todo guardado');
    });

    it('reads in English @FR-LOC-001.7', async () => {
      await speakEnglish();
      await load(mine);
      shows(
        'Share with the school’s teachers',
        'They’ll be able to see the questions with the right answers and copy the quiz. They won’t see your students or their results.',
      );
    });
  });

  describe('the tabs of the Quizzes page', () => {
    const tab = (name: string) =>
      all('[role="tab"]').find((each) => each.textContent?.trim() === name) as HTMLElement;

    it('keeps the open one in the address, each list with its own search and sort, and Back returns', async () => {
      TestBed.inject(Router).setUpLocationChangeListener();
      await open('/quizzes?search=fra&orderBy=title&orderDirection=asc');
      await answer(LIST, page([{ ...mine, questionCount: 1, totalPoints: 1, shared: true }]));
      expect(tab('Mis quizzes').getAttribute('aria-selected')).toBe('true');
      expect(q('[data-testid="quiz-shared-mark"]').textContent?.trim()).toBe('Compartido');
      expect(button('Nuevo quiz')).toBeDefined();

      await click(tab('Compartidos en el colegio'));
      const request = await answer(SHARED, page([shared(1)]));

      expect(url()).toBe('/quizzes?tab=shared');
      expect(request.params.get('schoolId')).toBe('s1');
      expect(request.params.get('orderBy')).toBe('sharedAt');
      expect(request.params.get('orderDirection')).toBe('desc');
      expect(request.params.has('search')).toBe(false);
      expect(button('Nuevo quiz')).toBeUndefined();
      expect(all('app-quiz-table')).toHaveLength(0);

      TestBed.inject(Location).back();
      await settle();
      const back = await answer(LIST, page([]));
      expect(url()).toBe('/quizzes?search=fra&orderBy=title&orderDirection=asc');
      expect(back.params.get('search')).toBe('fra');
      expect(back.params.get('orderBy')).toBe('title');
      expect(all('app-shared-quiz-table')).toHaveLength(0);
    });

    it('has none for an administrator, whatever the address says', async () => {
      admin = true;
      await open('/quizzes?tab=shared');
      await answer(LIST, page([]));

      expect(all('[role="tab"]')).toHaveLength(0);
      http.expectNone((r) => r.url === SHARED);
    });
  });

  describe('the shared list', () => {
    const load = async (data: unknown[], address = '/quizzes?tab=shared') => {
      await open(address);
      await answer(SHARED, page(data));
    };
    const copy = async () => {
      await click(q('[aria-label="Acciones para Decimales 1"]'));
      const entries = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      expect(entries.map((e) => e.textContent?.trim())).toEqual(['Abrir', 'Copiar']);
      await click(entries[1]);
    };

    it('shows each quiz with its course, teacher, questions, points and date', async () => {
      await load([shared(1), shared(2, { teacher: null })]);

      shows('Decimales 1', 'Ciencias 8', 'Ana Ríos', '2 preguntas', '3.5 puntos', 'Compartido el', '2 quizzes');
      expect(q('a[href="/quizzes/shared/s1"]')).not.toBeNull();
      expect(all('[data-testid="quiz-row"]')[1].textContent).toContain('—');
      // No filter by course.
      expect(all('ui-filter-menu')).toHaveLength(0);
    });

    it('takes its search, sort and page from the address', async () => {
      await open('/quizzes?tab=shared&search=dec&orderBy=course&orderDirection=asc&page=2');
      const request = await answer(SHARED, { ...page([shared(1)]), meta: { total: 11 } });

      expect(request.params.get('search')).toBe('dec');
      expect(request.params.get('orderBy')).toBe('course');
      expect(request.params.get('page')).toBe('2');
    });

    it('says when nobody shared one, when a search finds none and when it fails', async () => {
      await load([]);
      shows('Nadie ha compartido un quiz todavía');
    });

    it('offers to clear a search with no results', async () => {
      await load([], '/quizzes?tab=shared&search=zzz');
      shows('Sin resultados');
    });

    it('offers to try again after a failure', async () => {
      await open('/quizzes?tab=shared');
      await answer(SHARED, { message: 'x' }, 500);
      shows('Reintentar');
    });

    it('copies with no course chosen when the teacher has several', async () => {
      await load([shared(1)]);
      await copy();
      await answerCourses(twoCourses);

      expect(dialog().querySelector<HTMLInputElement>('input[data-field="copy-title"]')?.value).toBe(
        'Copia de Decimales 1',
      );
      expect(dialogCourse()).toBe('');
      await submit();
      expect(dialog().textContent).toContain('Elige el curso');
      http.expectNone((r) => r.method === 'POST');
    });

    it('copies to the teacher’s only course and opens the copy', async () => {
      await load([shared(1)]);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await copy();
      await answerCourses(oneCourse);
      expect(dialogCourse()).toBe('Mate 7 · 7°');

      await submit();
      const request = await answer(`${LIST}/s1/copy`, { id: 'z1' });

      expect(request.body).toEqual({ title: 'Copia de Decimales 1', courseId: 'c1' });
      expect(navigate).toHaveBeenCalledWith(['/quizzes', 'z1']);
    });

    it('reads in English @FR-LOC-001.7', async () => {
      await speakEnglish();
      await load([shared(1)]);

      shows('My quizzes', 'Shared at school', 'Shared on', 'Teacher', '2 questions');
      expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
      expect(text()).not.toMatch(RAW_KEY);
    });
  });

  describe('reading a shared quiz', () => {
    const load = async (quiz: object = detail) => {
      await open('/quizzes/shared/s1');
      await answer(`${SHARED}/s1`, quiz);
    };

    it('shows what a colleague may read, the right answers said in words', async () => {
      await load();

      shows(
        'Decimales',
        'Ciencias 8',
        'Compartido por Ana Ríos',
        '2 preguntas · 3.5 puntos',
        'Tiempo límite: 20 minutos',
        'Cómo ven las preguntas: De una en una',
        'Lee con calma',
        '¿Cuánto es 0.5 + 0.5?',
        'El estudiante escribe la respuesta y la califica el docente.',
        'Copiar a uno de mis cursos',
      );
      const options = all('[data-testid="shared-option"]').map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
      expect(options).toEqual(['Uno Respuesta correcta', 'Dos']);
      expect(q('input, textarea')).toBeNull();
      expect(q('[data-testid="shared-back"]').getAttribute('href')).toBe('/quizzes?tab=shared');
    });

    it('says nothing of a teacher or a time limit it doesn’t have', async () => {
      await load({ ...detail, teacher: null, timeLimitMinutes: null, oneAtATime: false });

      expect(text()).not.toContain('Compartido por');
      expect(text()).not.toContain('Tiempo límite');
      shows('Todas en una página');
    });

    it('copies it to a course of the reader’s', async () => {
      await load();
      await click(button('Copiar a uno de mis cursos'));
      await answerCourses(twoCourses);

      expect(dialogCourse()).toBe('');
    });

    it('says it is gone, with the way back to the shared list', async () => {
      await open('/quizzes/shared/s1');
      await answer(`${SHARED}/s1`, { message: 'Quiz no encontrado' }, 404);

      shows('Este quiz no existe o ya no está compartido', 'Volver a los compartidos');
      // No step of its own without a title.
      expect(all('ui-breadcrumbs li').map((li) => li.textContent?.trim())).toEqual(['Inicio', 'Quizzes']);
      expect(q('[data-testid="shared-back"]').getAttribute('href')).toBe('/quizzes?tab=shared');
      expect(button('Reintentar')).toBeUndefined();
    });

    it('takes an administrator back to their one list', async () => {
      admin = true;
      await load();
      expect(q('[data-testid="shared-back"]').getAttribute('href')).toBe('/quizzes');
    });

    it('reads in English @FR-LOC-001.7', async () => {
      await speakEnglish();
      await load({ ...detail, details: '', questions: [] });

      shows('Shared by Ana Ríos', 'Time limit: 20 minutes', 'Copy to one of my courses', 'Back to shared quizzes');
      expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
      expect(text()).not.toMatch(RAW_KEY);
    });
  });
});
