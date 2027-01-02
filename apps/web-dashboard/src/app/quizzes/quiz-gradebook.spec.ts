import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Modal, Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import GradebookPage from '../gradebook/gradebook-page';
import Grade from '../grades/grade';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import QuizEditor from './quiz-editor';
import QuizGradebookPage from './quiz-gradebook';

@Component({ template: 'otra página' })
class Elsewhere {}

const QUIZ = '/api/v1/quizzes/q9';
const GRADEBOOK = `${QUIZ}/gradebook`;
const RESULTS = `${QUIZ}/results`;

const schedule = (closesAt = '2026-12-01T14:00:00.000Z') => ({
  opensAt: '2026-12-01T13:00:00.000Z',
  closesAt,
  state: 'CLOSED',
  started: true,
  published: false,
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
  groups: [{ id: 'ga', name: '7° A', inCourse: true, schedule: schedule() }],
  questions: [{ id: 'p1', type: 'TEXT', question: '<p>Explica</p>', points: 20, options: [] }],
  ...change,
});

const periods = [
  { id: 'p1', name: 'Primer trimestre', writable: false },
  { id: 'p2', name: 'Segundo trimestre', writable: true },
];

const cell = (id: string, firstName: string, change: object = {}) => ({
  studentId: id,
  firstName,
  fatherName: 'Pérez',
  motherName: null,
  classGroupId: 'ga',
  points: 14,
  grade: 3.8,
  current: null,
  version: null,
  change: 'NEW',
  ...change,
});

const replacing = (id: string, firstName: string, change: object = {}) =>
  cell(id, firstName, { change: 'REPLACES', current: { score: 3, excused: false }, version: `v-${id}`, ...change });

const column = (published = false) => ({
  id: 'g1',
  title: 'Fracciones en el libro',
  published,
  bucket: { id: 'b1', name: 'Pruebas' },
  period: { id: 'p2', name: 'Segundo trimestre' },
});

const book = (change: object = {}) => ({
  counts: true,
  bucketId: 'b1',
  periodId: 'p2',
  buckets: [
    { id: 'b1', name: 'Pruebas' },
    { id: 'b2', name: 'Tareas' },
  ],
  periods,
  proposedPeriodId: 'p2',
  column: null,
  scale: { minimum: 1, maximum: 5 },
  totalPoints: 20,
  groups: [
    { id: 'ga', name: '7° A', published: true },
    { id: 'gb', name: '7° B', published: false },
  ],
  canSend: true,
  reasons: [] as string[],
  reasonRequired: false,
  cells: [cell('s1', 'Ana'), cell('s2', 'Beto', { points: 10, grade: 3 })],
  notTaken: 1,
  notEnrolled: 0,
  ...change,
});

const notCounting = (change: object = {}) =>
  book({ counts: false, bucketId: null, periodId: null, canSend: false, reasons: ['NOT_COUNTING'], ...change });

const results = (change: object = {}) => ({
  groups: [
    {
      id: 'ga',
      name: '7° A',
      opensAt: '2026-12-01T13:00:00.000Z',
      closesAt: '2026-12-01T14:00:00.000Z',
      state: 'CLOSED',
      published: false,
    },
  ],
  classGroupId: 'ga',
  hasWritten: true,
  totalPoints: 20,
  totals: { students: 2, handedIn: 2, inProgress: 0, notStarted: 0, leftToGrade: 0 },
  average: 12,
  students: [],
  questions: [],
  publish: { published: false, publishedAt: null, publishedBy: null, canPublish: false, reasons: [] as string[] },
  ...change,
});

function routeOf(path: string, component: unknown): Route {
  const route = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find((r) => r.path === path) as Route;
  const { canDeactivate, data } = route;
  return { path, data, canDeactivate, component: component as Route['component'] };
}

const permissions = signal<string[]>([]);
const auth = {
  isAdmin: computed(() => false),
  hasPermission: (permission: string) => permissions().includes(permission),
};

describe('A quiz’s scores to the gradebook @FR-ACA-004.18 @FR-ACA-004.19', () => {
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
  const confirm = vi.fn<(options: { title: string }) => Observable<boolean>>(() => of(true));

  const element = () => harness.routeNativeElement as HTMLElement;
  const text = () => screenText(element()).replace(/\u00a0/g, ' ');
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      harness.detectChanges();
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const q = <T extends Element = HTMLElement>(selector: string) => element().querySelector<T>(selector) as T;
  const all = <T extends Element = HTMLElement>(selector: string) => [...element().querySelectorAll<T>(selector)];
  const named = <T extends HTMLElement>(selector: string, name: string) =>
    all<T>(selector).find((b) => b.textContent?.trim() === name) as T;
  const button = (name: string) => named<HTMLButtonElement>('button', name);
  const link = (name: string) => named<HTMLAnchorElement>('a', name);
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  const url = () => TestBed.inject(Router).url;
  const field = <T extends HTMLElement = HTMLSelectElement>(name: string) => q<T>(`[data-field="${name}"]`);
  const select = async (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('change'));
    await settle();
  };
  const chosenOption = (name: string) => field(name).selectedOptions[0]?.textContent?.trim();

  const flush = async (method: string, address: string, value: object, status = 200) => {
    const [request, ...others] = http.match((r) => r.method === method && r.url === address);
    expect(others).toHaveLength(0);
    expect(request, `${method} ${address}`).toBeTruthy();
    request.flush(value, { status, statusText: 'x' });
    await settle();
    return request.request;
  };

  beforeEach(() => {
    permissions.set(['MANAGE_QUIZZES', 'MANAGE_GRADES']);
    confirm.mockClear();
    confirm.mockReturnValue(of(true));
    toast.showSuccess.mockReset();
    const gradebookRoute = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find(
      (r) => r.path === 'quizzes/:id/gradebook',
    ) as Route;
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'quizzes', component: Elsewhere },
            routeOf('quizzes/:id', QuizEditor),
            { path: gradebookRoute.path, data: gradebookRoute.data, component: QuizGradebookPage },
            { path: 'teacher/gradebook', component: GradebookPage },
            { path: 'grades/:id', component: Grade },
            { path: 'courses/:id', component: Elsewhere },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: auth },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        { provide: Modal, useValue: { open: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const editor = async (address: string, value: object = quiz()) => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address, QuizEditor);
    await settle();
    await flush('GET', QUIZ, value);
    for (const request of http.match((r) => r.url === '/api/v1/courses')) request.flush({ data: [], total: 0 });
    await settle();
  };

  describe('the guard of the page', () => {
    it('asks for both permissions', () => {
      const route = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find(
        (r) => r.path === 'quizzes/:id/gradebook',
      ) as Route;
      expect(route.canActivate).toHaveLength(2);
    });
  });

  describe('the card of Programación', () => {
    const open = async (value: object = notCounting(), saved: object = quiz()) => {
      await editor('/quizzes/q9?tab=schedule', saved);
      await flush('GET', GRADEBOOK, value);
    };
    const check = () => click(field<HTMLInputElement>('counts'));

    it('is not there without the permission for grades, nor asked for before the tab shows', async () => {
      permissions.set(['MANAGE_QUIZZES']);
      await editor('/quizzes/q9?tab=schedule');
      expect(q('[data-testid="quiz-grade-settings"]')).toBeNull();
      http.expectNone(GRADEBOOK);
    });

    it('waits for the tab, and for a new quiz to be saved', async () => {
      await editor('/quizzes/q9?tab=questions');
      http.expectNone(GRADEBOOK);
    });

    it('preselects the proposed period and saves by itself, not with the quiz', async () => {
      await open();
      shows('Nota', 'Cuenta para la nota', 'cuando los resultados estén publicados');
      expect(field('category')).toBeNull();
      await check();
      expect(chosenOption('period')).toBe('Segundo trimestre');
      expect(chosenOption('category')).toBe('Elige la categoría');
      expect(field('period').textContent).toContain('Primer trimestre · No admite cambios');

      await click(button('Guardar configuración'));
      shows('Elige la categoría');
      expect(document.activeElement).toBe(field('category'));
      http.expectNone((r) => r.method === 'PATCH');

      await select('category', 'b2');
      await click(button('Guardar configuración'));
      const request = await flush('PATCH', GRADEBOOK, book({ bucketId: 'b2' }));
      expect(request.body).toEqual({ counts: true, bucketId: 'b2', periodId: 'p2' });
      expect(toast.showSuccess).toHaveBeenCalledWith('Configuración de la nota guardada');
      expect(chosenOption('category')).toBe('Tareas');
      await TestBed.inject(Router).navigateByUrl('/quizzes');
      expect(confirm).not.toHaveBeenCalled();
    });

    it('chooses the only category, and no period that takes no more grades', async () => {
      await open(notCounting({ buckets: [{ id: 'b1', name: 'Pruebas' }], proposedPeriodId: 'p1' }));
      await check();
      expect(chosenOption('category')).toBe('Pruebas');
      expect(chosenOption('period')).toBe('Elige el periodo');
    });

    it('asks before leaving with an unsaved choice, which the quiz’s Guardar leaves alone', async () => {
      await open();
      await check();
      confirm.mockReturnValue(of(false));
      await TestBed.inject(Router).navigateByUrl('/quizzes');
      expect(url()).toContain('/quizzes/q9');
      const unload = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(true);
      shows('Todo guardado');
      // Unchecked again, there is nothing to lose.
      await check();
      confirm.mockClear();
      await TestBed.inject(Router).navigateByUrl('/quizzes');
      expect(confirm).not.toHaveBeenCalled();
      expect(url()).toBe('/quizzes');
    });

    it('says when the course has no categories, with the way to them', async () => {
      await open(notCounting({ buckets: [] }));
      await check();
      shows('Este curso no tiene categorías de calificación.');
      expect(link('Agregarlas en el curso').getAttribute('href')).toBe('/courses/c1?section=weights');
      expect(button('Guardar configuración')).toBeUndefined();
    });

    it('only says where the column is once there is one', async () => {
      await open(book({ column: column() }));
      shows('Columna en el libro de calificaciones:', '«Fracciones en el libro» · Pruebas · Segundo trimestre');
      shows('se cambian allí');
      expect(field('counts')).toBeNull();
      expect(link('Ver en el libro de calificaciones').getAttribute('href')).toBe(
        '/teacher/gradebook?course=c1&period=p2',
      );
    });

    it('keeps the choice when the save is refused, with the server’s words', async () => {
      await open();
      await check();
      await select('category', 'b1');
      await click(button('Guardar configuración'));
      await flush('PATCH', GRADEBOOK, { message: 'Esa categoría no es del curso' }, 400);
      expect(q('[data-testid="quiz-grade-error"]').textContent).toContain('Esa categoría no es del curso');
      expect(chosenOption('category')).toBe('Pruebas');
    });

    it('says a server failure on saving in our own words', async () => {
      await open();
      await check();
      await select('category', 'b1');
      await click(button('Guardar configuración'));
      await flush('PATCH', GRADEBOOK, { message: 'Internal server error' }, 500);
      expect(q('[data-testid="quiz-grade-error"]').textContent).toContain(
        'No se pudo guardar la configuración de la nota',
      );
      expect(text()).not.toContain('Internal server error');
    });

    it('offers to try a failed reading again, and reads in English', async () => {
      await editor('/quizzes/q9?tab=schedule');
      await flush('GET', GRADEBOOK, { message: 'Se cayó' }, 500);
      shows('Se cayó');
      await click(button('Reintentar'));
      await flush('GET', GRADEBOOK, notCounting());
      await check();
      await speakEnglish();
      await settle();
      for (const request of http.match(() => true)) request.flush(notCounting());
      await settle();
      shows('Grade', 'Counts toward the grade', 'Category', 'Period', '· No changes allowed', 'Save settings');
    });
  });

  describe('the card of Resultados', () => {
    const open = async (value: object, shown: object = results()) => {
      await editor('/quizzes/q9?tab=results');
      await flush('GET', RESULTS, shown);
      await flush('GET', GRADEBOOK, value);
    };
    const card = () => q('[data-testid="results-gradebook"]').textContent?.replace(/\s+/g, ' ') ?? '';

    it('is not there without the permission', async () => {
      permissions.set(['MANAGE_QUIZZES']);
      await editor('/quizzes/q9?tab=results');
      await flush('GET', RESULTS, results());
      expect(q('[data-testid="results-gradebook"]')).toBeNull();
      http.expectNone(GRADEBOOK);
    });

    it('is one line while the quiz doesn’t count, with the way to Programación', async () => {
      await open(notCounting());
      expect(card()).toContain('Este quiz no cuenta para la nota.');
      await click(button('Marcarlo en Programación'));
      expect(url()).toBe('/quizzes/q9?tab=schedule');
    });

    it('lists why they can’t be sent, with no button', async () => {
      await open(book({ canSend: false, reasons: ['NOTHING_PUBLISHED', 'PERIOD_CLOSED'], cells: [] }));
      expect(card()).toContain('Ningún grupo tiene sus resultados publicados');
      expect(card()).toContain('El periodo está cerrado');
      expect(link('Enviar al libro de calificaciones')).toBeUndefined();
    });

    it('says how many would be sent and which groups are missing, and leads to the page', async () => {
      await open(book());
      expect(card()).toContain('Se enviarían 2 notas.');
      expect(card()).toContain('Faltan por publicar sus resultados: 7° B.');
      const send = link('Enviar al libro de calificaciones');
      expect(send.classList).toContain('btn-primary');
      await click(send);
      expect(url()).toBe('/quizzes/q9/gradebook');
    });

    it('steps back while grading is what comes first', async () => {
      await open(
        book(),
        results({ totals: { students: 2, handedIn: 2, inProgress: 0, notStarted: 0, leftToGrade: 1 } }),
      );
      expect(link('Enviar al libro de calificaciones').classList).not.toContain('btn-primary');
    });

    it('names the column, and what sending again would do', async () => {
      await open(book({ column: column(true), cells: [cell('s1', 'Ana'), replacing('s2', 'Beto')] }));
      expect(card()).toContain('Fracciones en el libro Publicada');
      expect(card()).toContain('1 nota nueva · 1 cambiaría');
      expect(link('Enviar de nuevo')).toBeTruthy();
      expect(link('Ver en el libro de calificaciones').getAttribute('href')).toBe(
        '/teacher/gradebook?course=c1&period=p2',
      );
    });

    it('says the grades are up to date', async () => {
      await open(book({ column: column(), cells: [cell('s1', 'Ana', { change: 'SAME' })] }));
      expect(card()).toContain('Borrador');
      expect(card()).toContain('Las notas están al día');
      expect(link('Enviar de nuevo')).toBeUndefined();
    });

    it('reads again after publishing, and in English', async () => {
      const publish = { published: false, publishedAt: null, publishedBy: null, canPublish: true, reasons: [] };
      await open(book({ canSend: false, reasons: ['NOTHING_PUBLISHED'], cells: [] }), results({ publish }));
      await click(button('Publicar resultados'));
      const post = http.expectOne({ method: 'POST', url: `${QUIZ}/schedules/ga/publish` });
      post.flush(results({ publish: { ...publish, published: true, canPublish: false } }));
      await settle();
      await flush('GET', QUIZ, quiz());
      await flush('GET', GRADEBOOK, book());
      expect(card()).toContain('Se enviarían 2 notas.');
      await speakEnglish();
      await settle();
      for (const request of http.match(() => true)) {
        request.flush(request.request.url === GRADEBOOK ? book() : results());
      }
      await settle();
      shows('Gradebook', '2 grades would be sent.', 'Results still to be published: 7° B.', 'Send to the gradebook');
    });
  });

  describe('the page', () => {
    const open = async (value: object = book()) => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/quizzes/q9/gradebook', QuizGradebookPage);
      await settle();
      await flush('GET', QUIZ, quiz());
      await flush('GET', GRADEBOOK, value);
    };
    const boxes = (list: string) => all<HTMLInputElement>(`[data-testid="${list}"] li input`);
    const allBox = (list: string) => q<HTMLInputElement>(`[data-testid="${list}"] [data-field="all"]`);
    const sendButton = () => q<HTMLButtonElement>('form button[type="submit"]');
    const reason = async (value: string) => {
      field<HTMLInputElement>('reason').value = value;
      field<HTMLInputElement>('reason').dispatchEvent(new Event('input'));
      await settle();
    };
    const published = () =>
      book({
        column: column(true),
        reasonRequired: true,
        cells: [
          cell('s1', 'Ana'),
          replacing('s2', 'Beto'),
          replacing('s3', 'Carla', { current: { score: null, excused: true } }),
          cell('s4', 'Dani', { change: 'SAME' }),
        ],
        notTaken: 2,
        notEnrolled: 1,
      });

    it('says where the grades go, with the new ones chosen', async () => {
      await open();
      shows('Enviar al libro de calificaciones', 'Nueva columna en borrador: «Fracciones»', 'Pruebas');
      shows('Segundo trimestre', 'Escala de 1.0 a 5.0', 'Total del quiz: 20 puntos', 'Notas nuevas');
      shows('Ana Pérez', '7° A', '14 / 20', 'Sin nota → 3.8', 'Ahora: Sin nota. Pasa a: 3.8', '3.0');
      shows('1 estudiante no lo presentó: no se envía nada para esa persona.');
      expect(boxes('gradebook-new').map((b) => b.checked)).toEqual([true, true]);
      expect(q('[data-testid="gradebook-replacing"]')).toBeNull();
      expect(field('reason')).toBeNull();
      expect(sendButton().textContent?.trim()).toBe('Enviar 2 notas');
    });

    it('chooses one by one or all, and nothing to send says why', async () => {
      await open();
      await click(boxes('gradebook-new')[0]);
      expect(allBox('gradebook-new').indeterminate).toBe(true);
      expect(sendButton().textContent?.trim()).toBe('Enviar 1 nota');
      await click(allBox('gradebook-new'));
      expect(boxes('gradebook-new').map((b) => b.checked)).toEqual([true, true]);
      await click(allBox('gradebook-new'));
      expect(sendButton().disabled).toBe(true);
      expect(sendButton().getAttribute('aria-describedby')).toBe('gradebook-choose-some');
      shows('Elige al menos una nota para enviar.');
    });

    it('leaves replacements unchosen, shows both grades and asks why once published', async () => {
      await open(published());
      shows('Enviar de nuevo', '«Fracciones en el libro» · Publicada', 'Reemplazan lo que hay en el libro');
      shows('Solo se cambian las que marques.', 'Ahora: 3.0. Pasa a: 3.8', 'Exento → 3.8');
      shows('1 nota es igual y no se envía.', '2 estudiantes no lo presentaron: no se envía nada para ellos.');
      shows('1 estudiante ya no está en el curso.', 'las familias ya pueden ver las notas');
      expect(boxes('gradebook-replacing').map((b) => b.checked)).toEqual([false, false]);

      await click(boxes('gradebook-replacing')[0]);
      await click(sendButton());
      shows('Escribe el motivo del cambio, entre 3 y 300 caracteres');
      expect(document.activeElement).toBe(field('reason'));
      http.expectNone((r) => r.method === 'POST');

      await reason('  Sumé mal ');
      await click(sendButton());
      const request = await flush('POST', GRADEBOOK, book());
      expect(request.body).toEqual({
        cells: [
          { studentId: 's1', grade: 3.8, version: null },
          { studentId: 's2', grade: 3.8, version: 'v-s2' },
        ],
        reason: 'Sumé mal',
      });
      expect(toast.showSuccess).toHaveBeenCalledWith('Notas enviadas al libro de calificaciones');
      expect(url()).toBe('/quizzes/q9?tab=results');
    });

    it('reads the list again after a conflict, keeping the choices of unchanged rows and the reason', async () => {
      await open(published());
      await click(boxes('gradebook-replacing')[0]);
      await click(boxes('gradebook-replacing')[1]);
      await click(boxes('gradebook-new')[0]);
      await reason('Sumé mal');
      await click(sendButton());
      await flush('POST', GRADEBOOK, { code: 'QUIZ_GRADES_CHANGED', message: 'Cambiaron' }, 409);
      await flush(
        'GET',
        GRADEBOOK,
        book({
          column: column(true),
          reasonRequired: true,
          // Beto as he was; Carla's cell was saved again.
          cells: [
            cell('s1', 'Ana'),
            replacing('s2', 'Beto'),
            replacing('s3', 'Carla', { version: 'other' }),
          ],
        }),
      );
      const warning = q('[data-testid="gradebook-changed"]');
      expect(warning.textContent).toContain('Las notas cambiaron mientras decidías. Revísalas antes de enviar.');
      expect(document.activeElement).toBe(warning);
      expect(boxes('gradebook-new').map((b) => b.checked)).toEqual([false]);
      expect(boxes('gradebook-replacing').map((b) => b.checked)).toEqual([true, false]);
      expect(field<HTMLInputElement>('reason').value).toBe('Sumé mal');
    });

    it('keeps everything on another refusal, with the server’s words', async () => {
      await open();
      await click(boxes('gradebook-new')[1]);
      await click(sendButton());
      await flush('POST', GRADEBOOK, { message: 'El periodo está cerrado' }, 409);
      await flush('GET', GRADEBOOK, book());
      expect(q('[data-testid="gradebook-error"]').textContent).toContain('El periodo está cerrado');
      expect(q('[data-testid="gradebook-changed"]')).toBeNull();
      expect(boxes('gradebook-new').map((b) => b.checked)).toEqual([true, false]);

      await click(sendButton());
      await flush('POST', GRADEBOOK, {}, 500);
      http.expectNone((r) => r.method === 'GET');
      shows('No se pudieron enviar las notas');
    });

    it('says why nothing can be sent, and the way back', async () => {
      await open(notCounting());
      shows('El quiz no cuenta para la nota', 'Volver a los resultados');
      expect(q('form')).toBeNull();
    });

    it('says when there is nothing new', async () => {
      await open(book({ column: column(), cells: [cell('s1', 'Ana', { change: 'SAME' })] }));
      shows('Las notas están al día');
      expect(q('form')).toBeNull();
    });

    it('offers to try a failed reading again', async () => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/quizzes/q9/gradebook', QuizGradebookPage);
      await settle();
      await flush('GET', QUIZ, quiz());
      await flush('GET', GRADEBOOK, { message: 'Se cayó' }, 500);
      shows('Se cayó', 'Volver a los resultados');
      await click(button('Reintentar'));
      await flush('GET', QUIZ, quiz());
      await flush('GET', GRADEBOOK, book());
      shows('Notas nuevas');
    });

    it('keeps the skeleton until the quiz is read too, so the column never lacks its title', async () => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/quizzes/q9/gradebook', QuizGradebookPage);
      await settle();
      await flush('GET', GRADEBOOK, book());
      expect(q('[data-testid="gradebook-destination"]')).toBeNull();
      expect(q('[role="status"]')).toBeTruthy();
      await flush('GET', QUIZ, quiz());
      shows('Nueva columna en borrador: «Fracciones»');
    });

    it('fails as a page when the quiz can’t be read, and retry reads both', async () => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/quizzes/q9/gradebook', QuizGradebookPage);
      await settle();
      await flush('GET', GRADEBOOK, book());
      await flush('GET', QUIZ, { message: 'Se cayó el quiz' }, 500);
      shows('Se cayó el quiz');
      expect(q('[data-testid="gradebook-destination"]')).toBeNull();
      await click(button('Reintentar'));
      await flush('GET', GRADEBOOK, book());
      await flush('GET', QUIZ, quiz());
      shows('Nueva columna en borrador: «Fracciones»');
    });

    it('reads in English', async () => {
      await open(published());
      await click(boxes('gradebook-replacing')[0]);
      await speakEnglish();
      await settle();
      for (const request of http.match(() => true)) request.flush(quiz());
      await settle();
      shows('Send again', 'New grades', 'These replace what’s in the gradebook', 'Scale from 1.0 to 5.0');
      shows('Excused → 3.8', 'Reason for the change', 'Send 2 grades', 'Back to results', 'Cancel');
      expect(text()).not.toMatch(RAW_KEY);
      const typed = text().replace(/Fracciones( en el libro)?|Pruebas|Segundo trimestre|\w+ Pérez/g, '');
      expect(spanishLeft(typed, differing(quizzesEs, quizzesEn))).toEqual([]);
    });
  });

  describe('the gradebook', () => {
    const gradebook = (periodId: string, quizColumn = true) => ({
      course: { id: 'c1', name: 'Mate 7' },
      metric: null,
      periods: ['p1', 'p2'].map((id) => ({
        id,
        name: id,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        state: 'OPEN',
        gradeDeadline: '2026-12-31',
        closedAt: null,
      })),
      periodId,
      canEdit: false,
      classGroups: [],
      classGroupId: null,
      buckets: [
        {
          id: 'b1',
          name: 'Pruebas',
          weight: 100,
          columns: [
            {
              id: 'g1',
              title: 'Columna',
              date: '2026-12-01',
              published: false,
              publishedAt: null,
              assignment: null,
              quiz: quizColumn ? { id: 'q9', title: 'Fracciones' } : null,
            },
          ],
        },
      ],
      rows: [],
      footer: { columns: [], average: null },
      includesDrafts: false,
    });
    const courses = {
      courses: [
        { id: 'c1', name: 'Mate 7', lastGradedAt: null },
        { id: 'c2', name: 'Mate 8', lastGradedAt: null },
      ],
    };
    const grids = (course: string) => http.match((r) => r.url === `/api/v1/gradebook/${course}`);
    const open = async (address: string) => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(address, GradebookPage);
      await settle();
      http.expectOne((r) => r.url === '/api/v1/gradebook/courses').flush(courses);
      await settle();
    };

    it('opens the period of the address, and drops it with the course', async () => {
      await open('/teacher/gradebook?course=c1&period=p2');
      const [first] = grids('c1');
      expect(first.request.params.get('periodId')).toBe('p2');
      first.flush(gradebook('p2'));
      await settle();
      const quizLink = q<HTMLAnchorElement>('a[aria-label="Ver el quiz Fracciones"]');
      expect(quizLink.getAttribute('href')).toBe('/quizzes/q9?tab=results');

      await TestBed.inject(Router).navigateByUrl('/teacher/gradebook?course=c2');
      await settle();
      expect(grids('c2').at(-1)?.request.params.get('periodId')).toBeNull();
    });

    it('falls back to the default period for one the school doesn’t have', async () => {
      await open('/teacher/gradebook?course=c1&period=nope');
      grids('c1')[0].flush({ message: 'Periodo inválido' }, { status: 400, statusText: 'x' });
      await settle();
      const [again] = grids('c1');
      expect(again.request.params.get('periodId')).toBeNull();
      again.flush(gradebook('p1', false));
      await settle();
      shows('Columna');
      expect(q('a[aria-label^="Ver el quiz"]')).toBeNull();
    });

    it.each([400, 500])('draws the error row after a %s, and its retry reads again', async (status) => {
      await open('/teacher/gradebook?course=c1');
      grids('c1')[0].flush({ message: 'Algo falló' }, { status, statusText: 'x' });
      await settle();
      shows('No se pudo cargar el libro de calificaciones', 'Revisa tu conexión e inténtalo de nuevo.');
      await click(button('Reintentar'));
      grids('c1')[0].flush(gradebook('p1'));
      await settle();
      shows('Columna');
    });

    it('says on a column’s page that its grades come from a quiz', async () => {
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/grades/g1', Grade);
      await settle();
      http
        .expectOne('/api/v1/grades/g1/with-course')
        .flush({ id: 'g1', title: 'Columna', quizId: 'q9', studentGrades: [] });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await settle();
      shows('Las notas vienen de un quiz.');
      expect(link('Ver el quiz').getAttribute('href')).toBe('/quizzes/q9?tab=results');
    });
  });
});
