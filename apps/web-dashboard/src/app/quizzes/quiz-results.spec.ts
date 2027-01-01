import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import QuizAttempt from './quiz-attempt';
import QuizEditor from './quiz-editor';

@Component({ template: 'lista' })
class Elsewhere {}

const QUIZ = '/api/v1/quizzes/q9';
const RESULTS = `${QUIZ}/results`;
const ATTEMPT = `${QUIZ}/attempts/at1`;
const PUBLISH = `${QUIZ}/schedules/ga/publish`;

const schedule = (state: string, published = false) => ({
  opensAt: '2026-12-01T13:00:00.000Z',
  closesAt: '2026-12-01T14:00:00.000Z',
  state,
  started: true,
  published,
});

const quiz = (change: object = {}) => ({
  id: 'q9',
  title: 'Fracciones',
  details: '',
  course: { id: 'c1', name: 'Mate 7' },
  state: 'CLOSED',
  updatedAt: '2026-12-30T00:00:00Z',
  timeLimitMinutes: null,
  oneAtATime: false,
  showAnswers: true,
  timezone: 'America/Panama',
  started: true,
  groups: [
    { id: 'ga', name: '7° A', inCourse: true, schedule: schedule('CLOSED') },
    { id: 'gb', name: '7° B', inCourse: true, schedule: schedule('OPEN') },
  ],
  questions: [{ id: 'p1', type: 'TEXT', question: '<p>Explica</p>', points: 2, options: [] }],
  ...change,
});

const student = (id: string, firstName: string, status: string, change: object = {}) => ({
  studentId: id,
  firstName,
  fatherName: 'Pérez',
  motherName: null,
  status,
  attemptId: status === 'HANDED_IN' || status === 'IN_PROGRESS' ? 'at1' : null,
  startedAt: null,
  submittedAt: status === 'HANDED_IN' ? '2026-12-01T13:30:00.000Z' : null,
  autoSubmitted: false,
  answeredCount: 1,
  score: null as number | null,
  leftToGrade: 0,
  enrolled: true,
  attemptNumber: status === 'HANDED_IN' || status === 'IN_PROGRESS' ? 1 : 0,
  nextNumber: status === 'HANDED_IN' ? 2 : 1,
  closesAt: status === 'MISSED' ? '2026-12-01T14:00:00.000Z' : '2099-12-01T14:00:00.000Z',
  extension: null as object | null,
  earlier: [] as object[],
  ...change,
});

const results = (change: object = {}, group = 'ga') => ({
  groups: [
    {
      id: 'ga',
      name: '7° A',
      opensAt: '2026-12-01T13:00:00.000Z',
      closesAt: '2026-12-01T14:00:00.000Z',
      state: 'CLOSED',
      published: false,
    },
    {
      id: 'gb',
      name: '7° B',
      opensAt: '2026-12-01T13:00:00.000Z',
      closesAt: '2099-12-01T14:00:00.000Z',
      state: 'OPEN',
      published: false,
    },
  ],
  classGroupId: group,
  hasWritten: true,
  timeLimitMinutes: null as number | null,
  timezone: 'America/Panama',
  rightAnswersOut: false,
  totalPoints: 10,
  totals: { students: 4, handedIn: 2, inProgress: 0, notStarted: 2, leftToGrade: 0 },
  average: 7.5,
  students: [
    student('s1', 'Ana', 'HANDED_IN', { score: 8.5, autoSubmitted: true }),
    student('s2', 'Beto', 'HANDED_IN', { leftToGrade: 1 }),
    student('s3', 'Carla', 'MISSED'),
    student('s4', 'Dani', 'IN_PROGRESS'),
  ],
  questions: [
    { id: 'p1', number: 1, type: 'SINGLE_CHOICE', text: '<p>Primera</p>', points: 2, correctShare: 0.75, answered: 1 },
    { id: 'p2', number: 2, type: 'TEXT', text: '<p>Segunda</p>', points: 4, correctShare: 0.5, answered: 2 },
    { id: 'p3', number: 3, type: 'TEXT', text: '', points: 4, correctShare: null, answered: 0 },
  ],
  publish: { published: false, publishedAt: null, publishedBy: null, canPublish: true, reasons: [] as string[] },
  ...change,
});

const published = {
  published: true,
  publishedAt: '2026-12-02T13:00:00.000Z',
  publishedBy: 'Ana Ríos',
  canPublish: false,
  reasons: [],
};

function routeOf(path: string, component: unknown): Route {
  const route = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find((r) => r.path === path) as Route;
  const { canDeactivate, data } = route;
  return { path, data, canDeactivate, component: component as Route['component'] };
}

describe('A quiz’s results @FR-ACA-004.15 @FR-ACA-004.17', () => {
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    for (const proto of [Text.prototype, Range.prototype] as unknown as Record<string, unknown>[]) {
      proto['getClientRects'] = () => [rect];
      proto['getBoundingClientRect'] = () => rect;
    }
  });

  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(true));
  const isAdmin = signal(false);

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
  const all = <T extends Element = HTMLElement>(selector: string) => [...element().querySelectorAll<T>(selector)];
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  const button = (name: string) =>
    all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === name) as HTMLButtonElement;
  const tab = (name: string) =>
    all<HTMLButtonElement>('[role="tab"]').find((t) => t.textContent?.trim() === name) as HTMLButtonElement;
  const url = () => TestBed.inject(Router).url;
  const rows = () => all('[data-testid="results-student"]');
  const asked = () => http.match((r) => r.url === RESULTS);
  const publishing = () => all('[data-testid="results-publishing"]')[0]?.textContent?.replace(/\s+/g, ' ') ?? '';

  const open = async (value: object = quiz(), address = '/quizzes/q9') => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address, QuizEditor);
    await settle();
    for (const request of http.match(QUIZ)) request.flush(value);
    await settle();
  };
  const answer = async (value: object, status = 200) => {
    const [request, ...others] = asked();
    expect(others).toHaveLength(0);
    request.flush(value, { status, statusText: 'x' });
    await settle();
    return request.request;
  };

  beforeEach(() => {
    confirm.mockClear();
    confirm.mockReturnValue(of(true));
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    isAdmin.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'quizzes', component: Elsewhere },
            routeOf('quizzes/:id', QuizEditor),
            routeOf('quizzes/:id/attempts/:attemptId', QuizAttempt),
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { isAdmin, hasPermission: () => false } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    document.querySelectorAll('lib-modal').forEach((m) => m.remove());
    document.documentElement.lang = 'es';
  });

  describe('the tab', () => {
    it.each(['CLOSED', 'PUBLISHED'])('is where a %s quiz opens, and Preguntas stays reachable', async (state) => {
      await open(quiz({ state }));
      expect(tab('Resultados').getAttribute('aria-selected')).toBe('true');
      await answer(results());
      await click(tab('Preguntas'));
      expect(tab('Preguntas').getAttribute('aria-selected')).toBe('true');
      expect(url()).toBe('/quizzes/q9?tab=questions');
    });

    it.each(['DRAFT', 'SCHEDULED', 'OPEN'])('leaves a %s quiz on Preguntas', async (state) => {
      await open(quiz({ state }));
      expect(tab('Preguntas').getAttribute('aria-selected')).toBe('true');
      expect(asked()).toHaveLength(0);
    });

    it('leads to Programación when no group is scheduled', async () => {
      await open(quiz({ state: 'DRAFT', groups: [] }), '/quizzes/q9?tab=results');
      shows('Aún no hay resultados');
      expect(asked()).toHaveLength(0);
      await click(button('Ir a Programación'));
      expect(url()).toBe('/quizzes/q9?tab=schedule');
    });

    it('shows loading, then the error with a way to try again', async () => {
      await open();
      shows('Cargando los resultados');
      await answer({ message: 'Algo falló' }, 500);
      shows('Algo falló');
      await click(button('Reintentar'));
      await answer(results());
      shows('7° A', 'Entregaron');
    });

    it('reads again when the tab or the browser’s tab is back', async () => {
      await open();
      await answer(results());
      await click(tab('Programación'));
      await click(tab('Resultados'));
      await answer(results());
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
      await answer(results());
    });
  });

  describe('a group', () => {
    it('is chosen among several, with its state, and kept in the address', async () => {
      await open();
      await answer(results());
      const groups = all('[role="group"] button');
      expect(groups.map((g) => g.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['7° A Cerrado', '7° B Abierto']);
      expect(groups[0].getAttribute('aria-pressed')).toBe('true');
      expect(button('Actualizar')).toBeUndefined();

      await click(groups[1]);
      expect(url()).toBe('/quizzes/q9?group=gb');
      const request = await answer(results({}, 'gb'));
      expect(request.params.get('classGroupId')).toBe('gb');
      await click(button('Actualizar'));
      await answer(results({}, 'gb'));
      expect(element().querySelector('[data-testid="results-announcement"]')?.textContent).toBe(
        'Resultados actualizados',
      );
    });

    it('takes the one of the address, and only says its name when it is the only one', async () => {
      await open(quiz(), '/quizzes/q9?tab=results&group=gb');
      const request = await answer(results({ groups: results().groups.slice(1) }, 'gb'));
      expect(request.params.get('classGroupId')).toBe('gb');
      expect(all('[role="group"]')).toHaveLength(0);
      expect(all('h2').map((h) => h.textContent?.trim())).toContain('7° B');
    });

    it('sums it up and lists the students, opening only what was handed in', async () => {
      await open();
      await answer(results());
      shows('Entregaron', '2 de 4', 'Respondiendo', 'No presentado', 'Promedio', '7.5 / 10 · 75%');
      expect(rows().map((r) => !!r.querySelector('a'))).toEqual([true, true, false, false]);
      expect(rows()[0].textContent).toContain('Ana Pérez');
      expect(rows()[0].textContent).toContain('8.5 / 10 · 85%');
      expect(rows()[0].textContent).toContain('Se acabó el tiempo');
      expect(rows()[1].textContent).toContain('1 respuesta escrita por calificar');
      expect(rows()[2].className).toBe('');
      expect(rows()[3].textContent).toContain('Respondiendo');
      await click(rows()[2]);
      expect(url()).toBe('/quizzes/q9');
      await click(rows()[0].querySelector('td:last-child') as HTMLElement);
      expect(url()).toBe('/quizzes/q9/attempts/at1');
    });

    it('says how each question went, in words next to the bar', async () => {
      await open();
      await answer(results());
      const questions = all('[data-testid="results-question"]').map((q) => q.textContent?.replace(/\s+/g, ' '));
      expect(questions[0]).toContain('75% correctas');
      expect(questions[0]).toContain('1 respuesta');
      expect(questions[1]).toContain('Promedio: 2 / 4');
      expect(questions[1]).toContain('2 respuestas');
      expect(questions[2]).toContain('Por calificar');
      expect(questions[2]).toContain('Sin texto');
      expect(all('progress').map((p) => p.getAttribute('aria-label'))).toEqual([
        'Pregunta 1: 75% de respuestas correctas',
        'Pregunta 2: promedio de puntos 2 / 4',
      ]);
    });

    const average = () => all('[data-testid="results-summary"] dl > div')[3].textContent?.replace(/\s+/g, ' ').trim();

    it.each([
      [1, '1 de 3 calificado'],
      [2, '2 de 3 calificados'],
    ])('says how many the average counts while some have no score (%i)', async (scored, note) => {
      const students = [1, 2, 3].map((n) =>
        student(`s${n}`, `Ana ${n}`, 'HANDED_IN', { score: n <= scored ? 7.5 : null }),
      );
      await open();
      await answer(results({ students, totals: { ...results().totals, handedIn: 3 } }));
      expect(average()).toBe(`Promedio7.5 / 10 · 75%${note}`);
    });

    it('says nothing under an average that counts them all', async () => {
      await open();
      await answer(
        results({
          students: [student('s1', 'Ana', 'HANDED_IN', { score: 7.5 })],
          totals: { ...results().totals, handedIn: 1 },
        }),
      );
      expect(element().querySelector('[data-testid="results-graded"]')).toBeNull();
    });

    it('waits for an average while nothing handed in has a score', async () => {
      await open();
      await answer(results({ average: null }));
      expect(average()).toBe('PromedioPor calificar');
    });

    it('has no data without attempts', async () => {
      await open();
      await answer(
        results({
          average: null,
          students: [],
          totals: { students: 0, handedIn: 0, inProgress: 0, notStarted: 0, leftToGrade: 0 },
          questions: [{ ...results().questions[2] }],
        }),
      );
      shows('Sin datos', 'Este grupo no tiene estudiantes en el curso.');
      expect(average()).toBe('PromedioSin datos');
      expect(all('progress')).toHaveLength(0);
    });
  });

  describe('grading', () => {
    const link = () => element().querySelector<HTMLAnchorElement>('[data-testid="results-grade"]');
    const totals = (leftToGrade: number) => ({ students: 4, handedIn: 2, inProgress: 0, notStarted: 2, leftToGrade });

    const follows = (first: Element | null, then: Element | null) =>
      !!first && !!then && !!(first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('is the main action while answers wait, before publishing', async () => {
      await open();
      const publish = { ...results().publish, canPublish: false, reasons: ['LEFT_TO_GRADE'] };
      await answer(results({ totals: totals(2), publish }));
      expect(link()?.textContent?.trim()).toBe('Calificar respuestas');
      expect(link()?.getAttribute('href')).toBe('/quizzes/q9/grade?group=ga');
      expect(link()?.classList).toContain('btn-primary');
      expect(button('Publicar resultados').classList).toContain('btn-primary');
      expect(button('Publicar resultados').disabled).toBe(true);
      expect(follows(element().querySelector('#results-publish-why'), link())).toBe(true);
      expect(follows(link(), button('Publicar resultados'))).toBe(true);
    });

    it('is a normal button to review them once none waits', async () => {
      await open();
      await answer(results());
      expect(link()?.textContent?.trim()).toBe('Revisar respuestas escritas');
      expect(link()?.classList).not.toContain('btn-primary');
      expect(button('Publicar resultados').classList).toContain('btn-primary');
      expect(follows(button('Publicar resultados'), link())).toBe(true);
    });

    it('can still review them once published', async () => {
      await open();
      await answer(results({ publish: published }));
      expect(link()?.textContent?.trim()).toBe('Revisar respuestas escritas');
    });

    it('isn’t offered without written answers', async () => {
      await open();
      await answer(results({ hasWritten: false, questions: [] }));
      expect(link()).toBeNull();
    });
  });

  describe('publishing', () => {
    it('explains each reason and keeps the button off', async () => {
      await open(quiz({ state: 'OPEN' }), '/quizzes/q9?tab=results');
      await answer(
        results({
          totals: { students: 4, handedIn: 2, inProgress: 2, notStarted: 0, leftToGrade: 1 },
          publish: {
            ...results().publish,
            answering: 2,
            canPublish: false,
            reasons: ['NOT_CLOSED', 'IN_PROGRESS', 'LEFT_TO_GRADE'],
          },
        }),
      );
      expect(publishing()).toContain('El grupo aún no ha cerrado: cierra');
      expect(publishing()).toContain('2 estudiantes todavía están respondiendo');
      expect(publishing()).toContain('Falta 1 respuesta escrita por calificar');
      expect(button('Publicar resultados').disabled).toBe(true);
    });

    it('asks first, publishes and reads the quiz again', async () => {
      await open();
      await answer(results());
      expect(publishing()).toContain('los estudiantes de 7° A verán su puntaje');
      expect(publishing()).toContain('Verán las respuestas correctas');
      expect(publishing()).toContain('un administrador sí puede');

      confirm.mockReturnValueOnce(of(false));
      await click(button('Publicar resultados'));
      http.expectNone(PUBLISH);

      await click(button('Publicar resultados'));
      const request = http.expectOne({ method: 'POST', url: PUBLISH });
      request.flush(results({ publish: published }));
      await settle();
      http.expectOne({ method: 'GET', url: QUIZ }).flush(quiz({ state: 'PUBLISHED' }));
      await settle();
      expect(toast.showSuccess).toHaveBeenCalledWith('Resultados publicados');
      expect(publishing()).toContain('Publicados');
      expect(publishing()).toContain('por Ana Ríos');
      // A teacher can't take them back.
      expect(button('Retirar resultados')).toBeUndefined();
    });

    it('shows the API’s refusal and reads the results again', async () => {
      await open();
      await answer(results());
      await click(button('Publicar resultados'));
      http
        .expectOne(PUBLISH)
        .flush({ message: 'Faltan respuestas por calificar' }, { status: 409, statusText: 'Conflict' });
      await settle();
      expect(toast.showError).toHaveBeenCalledWith('Faltan respuestas por calificar');
      await answer(results());
    });

    it('lets an administrator take them back, after asking', async () => {
      isAdmin.set(true);
      await open();
      await answer(results({ publish: published }));
      await click(button('Retirar resultados'));
      expect(confirm).toHaveBeenCalledTimes(1);
      http.expectOne({ method: 'DELETE', url: PUBLISH }).flush(results());
      await settle();
      http.expectOne({ method: 'GET', url: QUIZ }).flush(quiz());
      await settle();
      expect(button('Publicar resultados')).toBeDefined();
    });

    it.each([
      [true, 'Las respuestas correctas se muestran cuando el quiz cierra para todos.'],
      [false, 'Las respuestas correctas no se muestran.'],
    ])('has no step without written answers (answers shown: %s)', async (showAnswers, sentence) => {
      await open(quiz({ showAnswers }));
      await answer(results({ hasWritten: false }));
      expect(publishing()).toContain('cada estudiante ve su puntaje al entregar');
      expect(publishing()).toContain(sentence);
      expect(button('Publicar resultados')).toBeUndefined();
    });
  });

  describe('another chance or more time @FR-ACA-004.22', () => {
    const CLOSED_AT = '2026-12-01T14:00:00.000Z';
    const AHEAD = '2099-12-01T14:00:00.000Z';
    const EXTENSIONS = `${QUIZ}/extensions`;
    const extension = (change: object = {}) => ({
      id: 'x1',
      number: 1,
      closesAt: AHEAD,
      extraMinutes: 0,
      reason: 'Estaba enferma',
      author: 'Ana Ríos',
      updatedAt: '2026-12-02T15:00:00.000Z',
      used: false,
      ...change,
    });
    const group = (closesAt: string, students: object[], change: object = {}) => {
      const [ga, gb] = results().groups;
      return results({ groups: [{ ...ga, closesAt }, gb], students, ...change });
    };
    const row = (n: number) => rows()[n];
    const text_ = (node: Element) => node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const actions = (n: number) => [...row(n).querySelectorAll<HTMLButtonElement>('[data-extend]')];
    const dialog = () => document.querySelector('app-quiz-extension-dialog') as HTMLElement;
    const modal = () => text_(document.querySelector('lib-modal') as Element);
    const field = (name: string) => dialog().querySelector(`[data-field="${name}"]`) as HTMLInputElement;
    const type = async (name: string, value: string) => {
      field(name).value = value;
      field(name).dispatchEvent(new Event('input'));
      await settle();
    };
    const inDialog = (name: string) =>
      [...dialog().querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === name,
      ) as HTMLButtonElement;
    const submit = async () => {
      (dialog().querySelector('form') as HTMLFormElement).requestSubmit();
      await settle();
    };
    const post = () => http.expectOne({ method: 'POST', url: EXTENSIONS });
    const show = async (value: object) => {
      await open();
      await answer(value);
    };

    it('offers each student one action by how they are, and none to who left', async () => {
      await show(
        group(AHEAD, [
          student('s1', 'Ana', 'NOT_STARTED'),
          student('s2', 'Beto', 'IN_PROGRESS'),
          student('s3', 'Carla', 'HANDED_IN'),
          student('s4', 'Dani', 'MISSED'),
          student('s5', 'Eli', 'HANDED_IN', { enrolled: false }),
          student('s6', 'Fer', 'IN_PROGRESS', { enrolled: false }),
          student('s7', 'Gil', 'NOT_STARTED', { extension: extension({ extraMinutes: 5 }) }),
        ]),
      );
      // Once in its column and once under the status, one of them on screen.
      expect(rows().map((_, n) => [...new Set(actions(n).map(text_))])).toEqual([
        ['Dar más tiempo'],
        ['Dar más tiempo'],
        ['Dar otra oportunidad'],
        ['Dar otra oportunidad'],
        [],
        ['Dar más tiempo'],
        ['Cambiar'],
      ]);
      expect(actions(2)[0].getAttribute('aria-label')).toBe('Dar otra oportunidad a Carla Pérez');
      expect(actions(6)[0].getAttribute('aria-label')).toBe('Cambiar el tiempo de Gil Pérez');
    });

    it('says under the status what was given, the attempt and the earlier ones', async () => {
      await show(
        group(CLOSED_AT, [
          student('s1', 'Ana', 'IN_PROGRESS', {
            extension: extension({ used: true, extraMinutes: 10 }),
          }),
          student('s2', 'Beto', 'HANDED_IN', { extension: extension({ number: 2, extraMinutes: 1 }) }),
          student('s3', 'Carla', 'MISSED', { extension: extension({ closesAt: '2026-12-03T14:00:00.000Z' }) }),
          student('s4', 'Dani', 'HANDED_IN', {
            attemptNumber: 3,
            nextNumber: 4,
            earlier: [
              { attemptId: 'b2', number: 2, submittedAt: CLOSED_AT, score: 7.5 },
              { attemptId: 'b1', number: 1, submittedAt: CLOSED_AT, score: null },
            ],
          }),
        ]),
      );
      const notes = (n: number) =>
        [...row(n).querySelectorAll('td:nth-child(2) [data-testid="results-note"]')].map(text_);
      expect(notes(0)).toEqual([expect.stringContaining('Más tiempo: hasta'), '+10 minutos']);
      expect(notes(1)).toEqual([expect.stringContaining('Otra oportunidad hasta'), '+1 minuto']);
      expect(notes(2)).toEqual(['No usó la otra oportunidad']);
      expect(notes(3)).toEqual(['Intento 3']);
      const links = [...row(3).querySelectorAll('td:nth-child(2) a')];
      expect(links.map(text_)).toEqual(['Intento 2: 7.5 / 10', 'Intento 1: sin puntaje']);
      expect(links[0].getAttribute('href')).toBe('/quizzes/q9/attempts/b2');
    });

    it('counts as missed only who has no chance ahead, once the group has closed', async () => {
      await show(
        group(CLOSED_AT, [
          student('s1', 'Ana', 'MISSED'),
          student('s2', 'Beto', 'NOT_STARTED', { extension: extension() }),
        ]),
      );
      expect(text_(all('[data-testid="results-summary"] dl > div')[2])).toBe('No presentado1');
    });

    it('doesn’t open the attempt when the button is pressed', async () => {
      await show(group(AHEAD, [student('s1', 'Ana', 'HANDED_IN')]));
      await click(actions(0)[0]);
      expect(url()).toBe('/quizzes/q9');
      expect(dialog()).not.toBeNull();
    });

    it('asks for the closing once the group has closed, and for a reason', async () => {
      await show(group(CLOSED_AT, [student('s1', 'Ana', 'MISSED')]));
      await click(actions(0)[0]);
      expect(modal()).toContain('Dar otra oportunidad a Ana Pérez');
      expect(modal()).toContain('El grupo cerró');
      expect(modal()).toContain('Solo lo ve el personal del colegio, no el estudiante.');
      expect(field('minutes')).toBeNull();
      await submit();
      expect(modal()).toContain('Escribe cuándo cierra para este estudiante');
      expect(modal()).toContain('Escribe el motivo, entre 3 y 300 caracteres');
      await type('closes', '2026-01-01T10:00');
      expect(modal()).toContain('El cierre debe ser en el futuro');
      http.expectNone(EXTENSIONS);

      await type('closes', '2099-12-02T10:00');
      await type('reason', '  Estaba enferma ');
      await submit();
      const request = post();
      expect(request.request.body).toEqual({
        classGroupId: 'ga',
        studentId: 's1',
        number: 1,
        closesAt: '2099-12-02T10:00',
        extraMinutes: 0,
        reason: 'Estaba enferma',
      });
      request.flush(group(CLOSED_AT, [student('s1', 'Ana', 'NOT_STARTED', { extension: extension() })]));
      await settle();
      expect(dialog()).toBeNull();
      expect(toast.showSuccess).toHaveBeenCalledWith('Otra oportunidad guardada');
      expect(element().querySelector('[data-testid="results-announcement"]')?.textContent).toBe(
        'Otra oportunidad guardada',
      );
      expect(text_(actions(0)[0])).toBe('Cambiar');
      expect(document.activeElement).toBe(actions(0)[0]);
    });

    it('won’t give more time that gives nothing, and says the student’s own limit', async () => {
      await show(group(AHEAD, [student('s1', 'Ana', 'NOT_STARTED')], { timeLimitMinutes: 20 }));
      await click(actions(0)[0]);
      expect(modal()).toContain('Déjalo vacío para que cierre con su grupo.');
      expect(modal()).toContain('El límite es de 20 minutos; tendrá 20.');
      await type('reason', 'Lee despacio');
      await submit();
      expect(modal()).toContain('Elige un cierre o minutos extra');
      http.expectNone(EXTENSIONS);

      await type('closes', '2099-11-01T10:00');
      expect(modal()).toContain('El cierre no puede ser antes que el del grupo');
      await type('closes', '');
      for (const wrong of ['601', '2.5', '-1']) {
        await type('minutes', wrong);
        await submit();
        expect(modal()).toContain('De 0 a 600 minutos, sin decimales');
      }
      await type('minutes', '10');
      expect(modal()).toContain('El límite es de 20 minutos; tendrá 30.');
      expect(modal()).not.toContain('Elige un cierre o minutos extra');
      await submit();
      const request = post();
      expect(request.request.body).toMatchObject({ closesAt: null, extraMinutes: 10 });
      request.flush(group(AHEAD, [student('s1', 'Ana', 'NOT_STARTED')], { timeLimitMinutes: 20 }));
      await settle();
      expect(toast.showSuccess).toHaveBeenCalledWith('Más tiempo guardado');
    });

    it.each([
      [false, true, 'Nadie verá las respuestas correctas hasta que pase este cierre.'],
      [true, true, 'Los estudiantes ya pudieron ver las respuestas correctas de este quiz.'],
      [false, false, ''],
    ])('warns of a new attempt and of the right answers (out: %s, shown: %s)', async (out, shown, warning) => {
      await open(quiz({ showAnswers: shown }));
      await answer(group(CLOSED_AT, [student('s1', 'Ana', 'HANDED_IN')], { rightAnswersOut: out }));
      await click(actions(0)[0]);
      expect(modal()).toContain('El intento nuevo cuenta en lugar del anterior desde que lo comience');
      expect(modal()).toContain('Empieza sin respuestas.');
      const said = dialog().querySelector('[data-testid="extension-answers"]');
      expect(said ? text_(said) : '').toBe(warning);
    });

    it('is filled with what was given, says by whom, and takes it back after asking', async () => {
      await show(
        group(CLOSED_AT, [student('s1', 'Ana', 'NOT_STARTED', { extension: extension({ extraMinutes: 5 }) })], {
          timeLimitMinutes: 20,
        }),
      );
      await click(actions(0)[0]);
      expect(field('closes').value).toBe('2099-12-01T09:00');
      expect(field('minutes').value).toBe('5');
      expect(field('reason').value).toBe('Estaba enferma');
      expect(modal()).toContain('Lo dio Ana Ríos el');
      expect(modal()).toContain('Cambiar la oportunidad de Ana Pérez');

      await click(inDialog('Quitar'));
      expect(modal()).toContain('¿Quitar esta oportunidad? El estudiante ya no podrá usarla.');
      expect(inDialog('Guardar')).toBeUndefined();
      await click(inDialog('No quitar'));
      expect(inDialog('Guardar')).toBeDefined();
      await click(inDialog('Quitar'));
      await click(inDialog('Quitar'));
      http
        .expectOne({ method: 'DELETE', url: `${EXTENSIONS}/x1` })
        .flush(group(CLOSED_AT, [student('s1', 'Ana', 'MISSED')]));
      await settle();
      expect(dialog()).toBeNull();
      expect(toast.showSuccess).toHaveBeenCalledWith('Oportunidad quitada');
      expect(text_(actions(0)[0])).toBe('Dar otra oportunidad');
    });

    it('can’t take back what was started', async () => {
      await show(group(AHEAD, [student('s1', 'Ana', 'IN_PROGRESS', { extension: extension({ used: true }) })]));
      await click(actions(0)[0]);
      expect(inDialog('Quitar')).toBeUndefined();
    });

    it('goes on with how the student is when they started or handed in meanwhile, keeping the reason', async () => {
      await show(group(AHEAD, [student('s1', 'Ana', 'IN_PROGRESS')], { timeLimitMinutes: 20 }));
      await click(actions(0)[0]);
      expect(modal()).toContain('Dar más tiempo a Ana Pérez');
      await type('minutes', '10');
      await type('reason', 'Se fue la luz');
      await submit();
      post().flush(
        { code: 'QUIZ_EXTENSION_CHANGED', message: 'El estudiante ya entregó' },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();
      const request = await answer(group(AHEAD, [student('s1', 'Ana', 'HANDED_IN')]));
      expect(request.params.get('classGroupId')).toBe('ga');
      expect(modal()).toContain('El estudiante ya entregó');
      expect(modal()).toContain('Dar otra oportunidad a Ana Pérez');
      expect(modal()).toContain('El intento nuevo cuenta');
      expect(field('minutes')).toBeNull();
      expect(field('reason').value).toBe('Se fue la luz');
      await type('closes', '2099-12-02T10:00');
      await submit();
      expect(post().request.body).toMatchObject({ number: 2, extraMinutes: 0, reason: 'Se fue la luz' });
    });

    it('shows any other refusal in the dialog', async () => {
      await show(group(CLOSED_AT, [student('s1', 'Ana', 'MISSED')]));
      await click(actions(0)[0]);
      await type('closes', '2099-12-02T10:00');
      await type('reason', 'Enferma');
      await submit();
      post().flush({ message: 'Este estudiante no está en este grupo' }, { status: 404, statusText: 'x' });
      await settle();
      expect(modal()).toContain('Este estudiante no está en este grupo');
      expect(asked()).toHaveLength(0);
    });

    it('writes a refusal again in our words after a language switch, with what was typed kept', async () => {
      await show(group(CLOSED_AT, [student('s1', 'Ana', 'MISSED')]));
      await click(actions(0)[0]);
      await type('closes', '2099-12-02T10:00');
      await type('reason', 'Enferma');
      await submit();
      post().flush({ message: 'Este estudiante no está en este grupo' }, { status: 404, statusText: 'x' });
      await settle();
      await speakEnglish();
      await settle();
      expect(modal()).toContain('Couldn’t save');
      expect(modal()).not.toContain('Este estudiante no está en este grupo');
      expect(field('reason').value).toBe('Enferma');
      expect(field('closes').value).toBe('2099-12-02T10:00');
    });

    it('reads in English', async () => {
      await speakEnglish();
      await show(
        group(
          CLOSED_AT,
          [student('s1', 'Ana', 'HANDED_IN', { attemptNumber: 2, nextNumber: 3, extension: extension({ number: 3 }) })],
          { timeLimitMinutes: 20 },
        ),
      );
      expect(text_(row(0))).toContain('Another chance until');
      await click(actions(0)[0]);
      expect(modal()).toContain('Change the chance for Ana Pérez');
      expect(modal()).toContain('Extra minutes');
      expect(modal()).toContain('The limit is 20 minutes; they’ll have 20.');
      const screen = `${text_(row(0))} | ${screenText(dialog())}`.replace(/Estaba enferma|Ana Pérez|Ana Ríos/g, '');
      expect(screen).not.toMatch(RAW_KEY);
      expect(spanishLeft(screen, differing(quizzesEs.extension, quizzesEn.extension))).toEqual([]);
    });
  });

  describe('one attempt', () => {
    const question = (id: string, number: number, change: object) => ({
      id,
      number,
      type: 'SINGLE_CHOICE',
      text: `<p>${id}</p>`,
      points: 2,
      earned: 0 as number | null,
      answered: true,
      optionIds: [] as string[],
      answerText: null as string | null,
      options: [
        { id: `${id}-a`, option: 'Primera', isCorrect: true },
        { id: `${id}-b`, option: 'Segunda', isCorrect: false },
      ],
      answerId: `an-${id}` as string | null,
      version: `v-${id}` as string | null,
      comment: null as string | null,
      gradedByHand: false,
      gradedAt: null as string | null,
      gradedBy: null as string | null,
      history: [] as object[],
      ...change,
    });
    const attempt = (change: object = {}) => ({
      id: 'at1',
      student: { id: 's1', firstName: 'Ana', fatherName: 'Pérez', motherName: null },
      classGroup: { id: 'ga', name: '7° A' },
      startedAt: '2026-12-01T13:00:00.000Z',
      submittedAt: '2026-12-01T13:30:00.000Z',
      autoSubmitted: true,
      score: null,
      totalPoints: 10,
      leftToGrade: 1,
      reasonRequired: false,
      questions: [
        question('uno', 1, { earned: 2, optionIds: ['uno-a'] }),
        question('dos', 2, { optionIds: ['dos-b'] }),
        question('tres', 3, { type: 'MULTIPLE_CHOICE', earned: 1, optionIds: ['tres-a'] }),
        question('cuatro', 4, { answered: false, answerId: null, version: null }),
        question('cinco', 5, { type: 'TEXT', earned: null, answerText: 'Línea uno\nLínea dos', options: [] }),
      ],
      ...change,
    });

    const openAttempt = async (value: object, status = 200) => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/quizzes/q9/attempts/at1', QuizAttempt);
      await settle();
      http.expectOne(QUIZ).flush(quiz());
      http.expectOne(ATTEMPT).flush(value, { status, statusText: 'x' });
      await settle();
    };
    const verdicts = () =>
      all('app-quiz-graded-question').map(
        (q) => q.querySelector('[data-testid="graded-verdict"]')?.textContent?.trim() ?? '',
      );

    it('reads who, when, and each question with the answer, the right one and the points', async () => {
      await openAttempt(attempt());
      shows('Ana Pérez', '7° A', 'Entregado', '1 respuesta escrita por calificar', 'Se entregó al acabarse el tiempo.');
      expect(verdicts()).toEqual(['Correcta', 'Incorrecta', 'Parcialmente correcta', 'Sin responder', 'Por calificar']);
      const second = all('app-quiz-graded-question')[1];
      const options = [...second.querySelectorAll('[data-testid="graded-option"]')].map((o) =>
        o.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(options).toEqual(['Primera Respuesta correcta', 'Segunda Respuesta del estudiante']);
      expect(second.textContent).toContain('Puntos: 0 / 2');
      const written = element().querySelector('[data-testid="graded-written"]') as HTMLElement;
      expect(written.textContent).toBe('Línea uno\nLínea dos');
      expect(written.classList).toContain('whitespace-pre-wrap');
    });

    it('shows the score, and goes back to the results of its group', async () => {
      await openAttempt(attempt({ score: 8.5, leftToGrade: 0 }));
      shows('Puntaje: 8.5 / 10 · 85%');
      const back = element().querySelector('[data-testid="attempt-back"]') as HTMLAnchorElement;
      expect(back.getAttribute('href')).toBe('/quizzes/q9?tab=results&group=ga');
    });

    const byHand = {
      earned: 1.5,
      optionIds: ['uno-a'],
      comment: 'Casi\ntodo',
      gradedByHand: true,
      gradedAt: '2026-12-30T14:27:00.000Z',
      gradedBy: 'Tina Cronos',
      history: [
        {
          previous: 2,
          points: 1.5,
          reason: 'Faltó un paso',
          author: 'Tina Cronos',
          createdAt: '2026-12-30T14:27:00.000Z',
        },
        { previous: null, points: 2, reason: null, author: null, createdAt: '2026-12-29T14:00:00.000Z' },
      ],
    };
    const graded = (n: number) => all('app-quiz-graded-question')[n];
    const changer = (n: number) => graded(n).querySelector<HTMLButtonElement>('[data-change]') as HTMLButtonElement;
    const dialog = () => document.querySelector('app-quiz-score-dialog') as HTMLElement;
    const field = (name: string) => dialog()?.querySelector(`[data-field="${name}"]`) as HTMLInputElement;
    const type = async (name: string, value: string) => {
      field(name).value = value;
      field(name).dispatchEvent(new Event('input'));
      await settle();
    };
    const submit = async () => {
      (dialog().querySelector('form') as HTMLFormElement).requestSubmit();
      await settle();
    };
    const patch = () => http.expectOne({ method: 'PATCH', url: '/api/v1/quiz-answers/an-uno' });

    it('shows who set points by hand, the comment and the history', async () => {
      await openAttempt(attempt({ questions: [question('uno', 1, byHand)] }));
      shows(
        'Puntos puestos por Tina Cronos',
        '9:27',
        'Historial de cambios',
        '2 → 1.5 puntos',
        'Por calificar → 2 puntos',
      );
      shows('Motivo: Faltó un paso', 'Comentario para el estudiante', 'Casi');
      expect(graded(0).querySelector('details')?.open).toBe(false);
    });

    it('offers to change what was answered, and to grade a written answer that waits', async () => {
      await openAttempt(attempt());
      expect(changer(0).textContent?.trim()).toBe('Cambiar puntos');
      expect(changer(4).textContent?.trim()).toBe('Calificar');
      expect(changer(4).getAttribute('aria-label')).toBe('Calificar la pregunta 5');
      expect(graded(3).querySelector('[data-change]')).toBeNull();
    });

    it('changes the points in a dialog, with a reason, and reads the attempt again', async () => {
      await openAttempt(attempt({ reasonRequired: true, questions: [question('uno', 1, { earned: 2 })] }));
      await click(changer(0));
      expect(document.querySelector('lib-modal')?.textContent).toContain('Puntos de la pregunta 1');
      expect(field('points').value).toBe('2');
      await type('points', '1,5');
      await submit();
      http.expectNone((r) => r.method === 'PATCH');
      await type('reason', 'Faltó un paso');
      await submit();
      const request = patch();
      expect(request.request.body).toEqual({ points: 1.5, comment: '', version: 'v-uno', reason: 'Faltó un paso' });
      request.flush({ id: 'an-uno', points: 1.5, comment: null, version: 'w', leftToGrade: { question: 0, group: 0 } });
      await settle();
      const before = graded(0);
      http.expectOne(ATTEMPT).flush(attempt({ score: 7, leftToGrade: 0, questions: [question('uno', 1, byHand)] }));
      await settle();
      expect(dialog()).toBeNull();
      expect(toast.showSuccess).toHaveBeenCalledWith('Calificación guardada');
      shows('Puntaje: 7 / 10', 'Puntos: 1.5 / 2', 'Historial de cambios');
      // In place: the same question, not a page drawn again.
      expect(graded(0)).toBe(before);
    });

    it.each([
      [true, 'El estudiante lo lee cuando se publican los resultados'],
      [false, 'El estudiante no lo verá: las respuestas correctas están desactivadas.'],
    ])('says whether a comment on a closed question is read (answers shown: %s)', async (showAnswers, hint) => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/quizzes/q9/attempts/at1', QuizAttempt);
      await settle();
      http.expectOne(QUIZ).flush(quiz({ showAnswers }));
      http.expectOne(ATTEMPT).flush(attempt());
      await settle();
      await click(changer(0));
      expect(dialog().textContent).toContain(hint);
    });

    it('shows what someone else saved in the dialog, reading the attempt again', async () => {
      await openAttempt(attempt({ questions: [question('uno', 1, { earned: 2 })] }));
      await click(changer(0));
      await type('points', '1');
      await submit();
      patch().flush({ code: 'QUIZ_ANSWER_CHANGED' }, { status: 409, statusText: 'x' });
      await settle();
      http.expectOne(ATTEMPT).flush(attempt({ questions: [question('uno', 1, { earned: 0, version: 'other' })] }));
      await settle();
      expect(dialog().textContent).toContain('Otra persona cambió esta respuesta: ahora tiene 0 puntos');
      expect(field('points').value).toBe('1');
      await submit();
      expect(patch().request.body.version).toBe('other');
    });

    it.each([
      [404, 'Quiz no encontrado', false],
      [409, 'El estudiante todavía está respondiendo', true],
    ])('says a %s readably', async (status, message, retry) => {
      await openAttempt({ message }, status);
      shows(message, 'Volver a los resultados');
      expect(!!button('Reintentar')).toBe(retry);
    });

    it.each([
      [1, false],
      [2, true],
    ])('says which attempt it is from the second on (%i) @FR-ACA-004.22', async (number, said) => {
      await openAttempt(attempt({ number, superseded: false }));
      expect(text().includes(`Intento ${number}`)).toBe(said);
    });

    it('can be read but not graded once a later one replaced it @FR-ACA-004.22', async () => {
      await openAttempt(attempt({ number: 1, superseded: true, leftToGrade: 0, score: null }));
      shows(
        'Intento 1',
        'Este intento ya no cuenta: el estudiante comenzó otro después. Se conserva para consulta.',
        'Sin puntaje',
      );
      expect(text()).not.toContain('Por calificar');
      expect(element().querySelector('[data-change]')).toBeNull();
    });

    it('reads in English', async () => {
      await speakEnglish();
      await openAttempt(attempt());
      shows('Back to results', 'Partly correct', 'Not answered', 'Student’s answer', 'Right answer', 'Points: 0 / 2');
      expect(text()).not.toMatch(RAW_KEY);
      expect(spanishLeft(text(), differing(quizzesEs.graded, quizzesEn.graded))).toEqual([]);
    });
  });

  it('reads in English', async () => {
    await speakEnglish();
    await open();
    await answer(results());
    shows('Results', 'Handed in', '2 of 4', 'Average', '1 written answer to grade', '75% correct', 'Publish results');
    expect(text()).not.toMatch(RAW_KEY);
    for (const area of ['results', 'publish', 'progress'] as const) {
      expect(
        spanishLeft(
          element().querySelector('app-quiz-results-tab')?.textContent ?? '',
          differing(quizzesEs[area], quizzesEn[area]),
        ),
      ).toEqual([]);
    }
  });
});
