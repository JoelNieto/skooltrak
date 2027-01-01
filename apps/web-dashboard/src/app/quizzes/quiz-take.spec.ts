import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, vi } from 'vitest';
import { Confirmation } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import QuizTake from './quiz-take';

@Component({ template: 'lista' })
class Elsewhere {}

const QUIZ = '/api/v1/me/quizzes/q1';
const ATTEMPT = '/api/v1/me/quiz-attempts/at1';
const answerUrl = (question: string) => `${ATTEMPT}/answers/${question}`;
const NOW = Date.parse('2026-12-31T15:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const questions = [
  {
    id: 'p1',
    type: 'SINGLE_CHOICE',
    text: '<p>Primera</p>',
    points: 1,
    options: [
      { id: 'o1', text: 'Uno' },
      { id: 'o2', text: 'Dos' },
    ],
  },
  { id: 'p2', type: 'TEXT', text: '<p>Segunda</p>', points: 1, options: [] },
];

/** As the API sends it at `minutes` from the start of the test. */
const detail = (status: string, change: object = {}) => ({
  id: 'q1',
  title: 'Fracciones',
  course: { id: 'c1', name: 'Mate 7' },
  opensAt: at(-60),
  closesAt: at(120),
  questionCount: 2,
  totalPoints: 2,
  timeLimitMinutes: 30 as number | null,
  status,
  now: at(0),
  timezone: 'America/Panama',
  details: '<p>Lean con calma</p>',
  ...change,
});
const attempt = (change: object = {}) => ({
  id: 'at1',
  startedAt: at(0),
  deadlineAt: at(30),
  submittedAt: null as string | null,
  autoSubmitted: false,
  answeredCount: 0,
  ...change,
});
const running = (change: object = {}) =>
  detail('IN_PROGRESS', { attempt: attempt(), oneAtATime: false, questions, answers: [], ...change });
const handedIn = (change: object = {}) =>
  detail('HANDED_IN', { attempt: attempt({ submittedAt: at(1), answeredCount: 1, ...change }) });
const saved = (deadlineAt = at(30)) => ({ now: at(0), savedAt: at(0), deadlineAt, answeredCount: 1 });

describe('Taking a quiz @FR-ACA-004.9 @FR-ACA-004.10 @FR-ACA-004.11 @FR-ACA-004.12', () => {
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
  const confirm = vi.fn(() => of(false));

  const element = () => harness.routeNativeElement as HTMLElement;
  const text = () => screenText(element());
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };
  /** The clock of the test is its own: nothing waits for real. */
  const wait = async (ms = 0) => {
    for (let i = 0; i < 3; i++) {
      harness.detectChanges();
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(i ? 0 : ms);
    }
    harness.detectChanges();
  };
  const button = (name: string, root: ParentNode = element()) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === name,
    ) as HTMLButtonElement;
  const click = async (target: HTMLElement) => {
    target.click();
    await wait();
  };
  const dialog = () => document.querySelector('app-quiz-submit-dialog') as HTMLElement;
  const radio = (n: number) => element().querySelectorAll<HTMLInputElement>('input[type="radio"]')[n];
  const field = () => element().querySelector('textarea') as HTMLTextAreaElement;
  const write = async (value: string) => {
    field().value = value;
    field().dispatchEvent(new Event('input'));
    await wait();
  };
  const clock = () => element().querySelector('[data-testid="take-clock"]')?.textContent?.replace(/\s+/g, ' ').trim();
  const saveState = () => element().querySelector('[data-testid="take-save-state"]')?.textContent?.trim();
  const announced = () => element().querySelector('[data-testid="take-time-announcement"]')?.textContent?.trim();
  const put = (question: string) => http.expectOne({ method: 'PUT', url: answerUrl(question) });
  const offline = (request: TestRequest) => request.error(new ProgressEvent('error'));
  const conflict = (request: TestRequest) =>
    request.flush({ message: 'Se acabó el tiempo' }, { status: 409, statusText: 'Conflict' });

  const open = async (value: object, status = 200) => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/quizzes/q1/take', QuizTake);
    await wait();
    http.expectOne(QUIZ).flush(value, { status, statusText: 'x' });
    await wait();
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    confirm.mockClear();
    const route = DASHBOARD_ROUTES.find((r) => r.path === 'quizzes/:id/take');
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'quizzes', component: Elsewhere },
            { path: 'quizzes/:id/take', canDeactivate: route?.canDeactivate, component: QuizTake },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { themePreference: signal(undefined), user: signal({ id: 'u1' }) } },
        { provide: Store, useValue: { currentSchool: signal({ id: 's1' }) } },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    document.querySelectorAll('lib-modal').forEach((m) => m.remove());
    document.documentElement.lang = 'es';
    vi.useRealTimers();
  });

  describe('before starting', () => {
    it('says what there is to know, with no question, and starts', async () => {
      await open(detail('OPEN'));
      shows(
        'Fracciones',
        'Mate 7',
        'Lean con calma',
        '2 preguntas',
        '2 puntos',
        'Tiempo límite: 30 minutos',
        'Cierra',
        'Solo tienes un intento.',
        'El tiempo empieza cuando presionas Comenzar.',
        'Volver a los quizzes',
      );
      expect(text()).not.toContain('Primera');
      expect(text()).not.toContain('Tendrás solo');

      await click(button('Comenzar'));
      http.expectOne({ method: 'POST', url: `${QUIZ}/attempt` }).flush(running());
      await wait();
      shows('Primera', 'Segunda');
      expect(clock()).toContain('30:00');
      expect(document.activeElement).toBe(element().querySelector('h1'));
    });

    it('says how many minutes there are when it closes before the limit ends', async () => {
      await open(detail('OPEN', { closesAt: at(20) }));
      shows('Tendrás solo 20 minutos, porque el quiz cierra antes.');
    });

    it('waits for the opening, and offers to start then by itself', async () => {
      await open(detail('UPCOMING', { opensAt: at(0.5), details: undefined }));
      shows('Abre', 'Podrás comenzar cuando abra.');
      expect(button('Comenzar')).toBeUndefined();

      await wait(31_000);
      http.expectOne(QUIZ).flush(detail('OPEN', { now: at(0.5) }));
      await wait();
      expect(button('Comenzar')).toBeDefined();
    });

    it('says a closed one was not taken', async () => {
      await open(detail('MISSED'));
      shows('No presentado');
      expect(button('Comenzar')).toBeUndefined();
    });

    it('shows why it can’t be started, and reads it again', async () => {
      await open(detail('OPEN'));
      await click(button('Comenzar'));
      http
        .expectOne(`${QUIZ}/attempt`)
        .flush({ message: 'Este quiz ya cerró' }, { status: 409, statusText: 'Conflict' });
      await wait();
      http.expectOne(QUIZ).flush(detail('MISSED'));
      await wait();
      shows('Este quiz ya cerró', 'No presentado');
    });

    it('says a quiz that isn’t theirs doesn’t exist', async () => {
      await open({ message: 'Quiz no encontrado' }, 404);
      shows('Quiz no encontrado', 'Volver a los quizzes');
      expect(button('Reintentar')).toBeUndefined();
    });
  });

  describe('another chance or more time @FR-ACA-004.22', () => {
    it('says the new attempt counts instead, with the score until then', async () => {
      await open(detail('OPEN', { newChance: true, extended: true, previousScore: 1.5 }));
      shows(
        'Tienes otra oportunidad. Este intento cuenta en lugar del anterior desde que lo comiences',
        'Puntaje anterior: 1.5',
      );
      expect(text()).not.toContain('Solo tienes un intento.');
      expect(text()).not.toContain('Tu docente te dio más tiempo.');
    });

    it('says nothing of a score that can’t be seen', async () => {
      await open(detail('OPEN', { newChance: true, previousScore: null }));
      expect(text()).not.toContain('Puntaje anterior');
    });

    it('says the teacher gave more time, next to their own facts', async () => {
      await open(detail('OPEN', { extended: true, timeLimitMinutes: 40 }));
      shows('Tu docente te dio más tiempo.', 'Tiempo límite: 40 minutos', 'Solo tienes un intento.');
    });

    it('reads in English', async () => {
      await speakEnglish();
      await open(detail('OPEN', { newChance: true, previousScore: 1 }));
      shows('You have another chance.', 'Previous score: 1 / 2');
    });

    it('goes on with the extra minutes given as the clock reaches zero', async () => {
      await open(running({ attempt: attempt({ deadlineAt: at(1) }) }));
      await click(radio(0));
      put('p1').flush(saved(at(1)));
      await wait(60_500);
      http
        .expectOne(QUIZ)
        .flush(running({ now: at(1.01), timeLimitMinutes: 40, attempt: attempt({ deadlineAt: at(11) }) }));
      await wait();
      expect(clock()).toContain('10:0');
      expect(field().closest('fieldset')?.disabled).toBe(false);
      http.expectNone(`${ATTEMPT}/submit`);
    });

    it('warns again when the time grew after the warning', async () => {
      await open(running({ attempt: attempt({ deadlineAt: at(5.5) }) }));
      await wait(31_000);
      expect(announced()).toBe('Quedan menos de 5 minutos');
      await click(radio(0));
      put('p1').flush(saved(at(15)));
      await wait();
      expect(announced()).toBe('');
      expect(text()).not.toContain('Quedan menos de 5 minutos');
      await wait(10 * 60_000);
      expect(announced()).toBe('Quedan menos de 5 minutos');
    });

    it('moves the closing it shows when there is no limit', async () => {
      await open(running({ timeLimitMinutes: null, attempt: attempt({ deadlineAt: at(120) }) }));
      const closing = () => element().querySelector('[data-testid="take-bar"]')?.textContent ?? '';
      const before = closing();
      await click(radio(0));
      put('p1').flush(saved(at(24 * 60)));
      await wait();
      expect(closing()).not.toBe(before);
      expect(closing()).toContain('Cierra');
    });

    it.each(['returning to the page', 'the time running out'])(
      'leaves a replaced attempt for the new one, neither reading nor saving over it (%s)',
      async (how) => {
        await open(running({ attempt: attempt({ deadlineAt: at(1) }) }));
        const next = running({
          newChance: true,
          attempt: attempt({ id: 'at2', deadlineAt: at(40) }),
          answers: [],
        });
        if (how === 'returning to the page') {
          await click(radio(0));
          put('p1').flush(saved(at(1)));
          document.dispatchEvent(new Event('visibilitychange'));
          await wait();
        } else await wait(60_500);
        http.expectOne(QUIZ).flush(next);
        await wait();
        // A page of the new attempt: empty, and saving to it.
        expect(radio(0).checked).toBe(false);
        expect(clock()).toContain('40:00');
        http.expectNone(`${ATTEMPT}/submit`);
        await click(radio(1));
        http.expectOne({ method: 'PUT', url: '/api/v1/me/quiz-attempts/at2/answers/p1' }).flush(saved(at(40)));
      },
    );
  });

  describe('answering', () => {
    it('saves a choice at once and writing after a pause or on leaving the field', async () => {
      await open(running());
      await click(radio(1));
      const first = put('p1');
      expect(first.request.body).toEqual({ optionIds: ['o2'], text: '' });
      expect(saveState()).toBe('Guardando…');
      first.flush(saved());
      await wait();
      expect(saveState()).toBe('Guardado');

      await write('Ho');
      http.expectNone(answerUrl('p2'));
      await wait(900);
      put('p2').flush(saved());
      await write('Hola');
      field().dispatchEvent(new Event('blur'));
      await wait();
      expect(put('p2').request.body).toEqual({ optionIds: [], text: 'Hola' });
    });

    it('shows the saved answers on coming back', async () => {
      await open(running({ answers: [{ questionId: 'p1', optionIds: ['o1'], text: null }] }));
      expect(radio(0).checked).toBe(true);
      expect(saveState()).toBe('Guardado');
    });

    it('keeps the answers without a connection, warns on closing the tab, and saves when it is back', async () => {
      await open(running());
      await click(radio(0));
      offline(put('p1'));
      await wait();
      expect(saveState()).toBe('Sin conexión. Tus respuestas se guardarán cuando vuelva.');
      const closing = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(closing);
      expect(closing.defaultPrevented).toBe(true);

      window.dispatchEvent(new Event('online'));
      await wait();
      put('p1').flush(saved());
      await wait();
      expect(saveState()).toBe('Guardado');
      const after = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(false);
    });

    it('keeps the answer and offers to sign in when the session ended', async () => {
      await open(running());
      await click(radio(0));
      put('p1').flush({ message: 'x' }, { status: 401, statusText: 'Unauthorized' });
      await wait();
      shows('Tu sesión terminó.');
      expect(element().querySelector('a[href="/login"]')?.getAttribute('target')).toBe('_blank');
      expect(radio(0).checked).toBe(true);

      await wait(1_000);
      put('p1').flush(saved());
      await wait();
      expect(saveState()).toBe('Guardado');
    });

    it('shows next to the question what the server won’t take', async () => {
      await open(running());
      await write('x');
      await wait(900);
      put('p2').flush({ message: ['La respuesta es muy larga'] }, { status: 400, statusText: 'Bad Request' });
      await wait();
      const [, second] = element().querySelectorAll('[data-testid="paper-question"]');
      expect(second.textContent).toContain('La respuesta es muy larga');
    });

    it('sends what waits before leaving, and asks when it can’t', async () => {
      await open(running());
      await write('pendiente');
      let left: boolean | undefined;
      void TestBed.inject(Router)
        .navigateByUrl('/quizzes')
        .then((ok) => (left = ok));
      await wait();
      offline(put('p2'));
      await wait();
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Respuestas sin guardar' }));
      expect(left).toBe(false);
    });

    it('brings on returning what another device saved', async () => {
      await open(running());
      document.dispatchEvent(new Event('visibilitychange'));
      await wait();
      http.expectOne(QUIZ).flush(running({ answers: [{ questionId: 'p2', optionIds: [], text: 'desde el móvil' }] }));
      await wait();
      expect(field().value).toBe('desde el móvil');
    });

    it('goes to the handed-in page when it was handed in elsewhere, saying what wasn’t saved', async () => {
      await open(running());
      await click(radio(0));
      conflict(put('p1'));
      await wait();
      http.expectOne(QUIZ).flush(handedIn());
      await wait();
      shows('Quiz entregado', 'Este quiz ya se había entregado; tus últimos cambios no se guardaron.');
    });
  });

  describe('the clock', () => {
    it('counts on the server’s time and warns at five minutes and one, once each', async () => {
      await open(running({ attempt: attempt({ deadlineAt: at(5.5) }) }));
      expect(clock()).toContain('5:30');
      expect(announced()).toBe('');

      await wait(31_000);
      expect(announced()).toBe('Quedan menos de 5 minutos');
      expect(element().querySelector('[data-testid="take-clock"] ui-icon')).not.toBeNull();
      shows('Quedan menos de 5 minutos');
      await wait(240_000);
      expect(announced()).toBe('Queda menos de 1 minuto');
    });

    it('without a limit shows the closing, and the time left only in the last hour', async () => {
      await open(running({ timeLimitMinutes: null, attempt: attempt({ deadlineAt: at(61) }), closesAt: at(61) }));
      shows('Cierra');
      expect(clock()).toBeUndefined();
      await wait(61_000);
      expect(clock()).toContain('59:5');
    });

    it('follows the deadline each save brings', async () => {
      await open(running());
      await click(radio(0));
      put('p1').flush(saved(at(10)));
      await wait();
      expect(clock()).toContain('10:00');
    });

    it('at zero reads it again, hands it in and says the time ran out', async () => {
      await open(running({ attempt: attempt({ deadlineAt: at(1) }) }));
      // Written so close to the end that the pause after typing hasn't passed.
      await wait(59_500);
      await write('a medias');
      await wait(600);
      put('p2').flush(saved(at(1)));
      await wait();
      expect(field().closest('fieldset')?.disabled).toBe(true);
      http.expectOne(QUIZ).flush(running({ now: at(1.01), attempt: attempt({ deadlineAt: at(1) }) }));
      await wait();
      http.expectOne(`${ATTEMPT}/submit`).flush(handedIn({ autoSubmitted: true }));
      await wait();
      shows('Quiz entregado', 'Se acabó el tiempo: se entregó lo que tenías guardado.');
      expect(element().querySelector('[data-testid="take-lost"]')).toBeNull();
    });

    it('goes on when the closing moved later', async () => {
      await open(running({ attempt: attempt({ deadlineAt: at(1) }) }));
      await wait(60_500);
      http.expectOne(QUIZ).flush(running({ now: at(1.01), attempt: attempt({ deadlineAt: at(11) }) }));
      await wait();
      expect(field().closest('fieldset')?.disabled).toBe(false);
      expect(clock()).toContain('10:0');
      http.expectNone(`${ATTEMPT}/submit`);
    });

    it('keeps trying at zero without a connection, and says so', async () => {
      await open(running({ attempt: attempt({ deadlineAt: at(1) }) }));
      await wait(60_500);
      offline(http.expectOne(QUIZ));
      await wait();
      shows('Se acabó el tiempo y no hay conexión.');
      await wait(3_000);
      http.expectOne(QUIZ).flush(handedIn({ autoSubmitted: true }));
      await wait();
      shows('Quiz entregado');
    });
  });

  describe('handing in', () => {
    it('lists what has no answer, and goes to it', async () => {
      await open(running({ oneAtATime: true }));
      await click(radio(0));
      put('p1').flush(saved());
      await click(button('Entregar'));

      expect(dialog().textContent?.replace(/\s+/g, ' ')).toContain('Respondiste 1 de 2 preguntas');
      expect(dialog().textContent).toContain('No podrás cambiar tus respuestas.');
      await click(button('Pregunta 2', dialog()));
      expect(element().querySelector('[data-testid="paper-question"]')?.textContent).toContain('Pregunta 2 de 2');
      expect(element().querySelector('[data-testid="paper-unanswered"]')).not.toBeNull();
    });

    it('sends what waits before handing in', async () => {
      await open(running());
      await write('al final');
      await click(button('Entregar'));
      await click(button('Entregar', dialog()));
      http.expectNone(`${ATTEMPT}/submit`);
      put('p2').flush(saved());
      await wait();
      http.expectOne(`${ATTEMPT}/submit`).flush(handedIn());
      await wait();
      shows('Quiz entregado', 'Entregado', 'Respondiste 1 de 2 preguntas', 'Tu docente verá tus respuestas.');
      expect(element().querySelector('a[href="/quizzes"]')).not.toBeNull();
    });

    it('does not hand in what couldn’t be saved', async () => {
      await open(running());
      await write('al final');
      await click(button('Entregar'));
      await click(button('Entregar', dialog()));
      offline(put('p2'));
      await wait();
      http.expectNone(`${ATTEMPT}/submit`);
      shows('No se pudo entregar. Revisa tu conexión e inténtalo de nuevo.');
      expect(field().value).toBe('al final');
    });

    it('reads in English @FR-LOC-001.7', async () => {
      await speakEnglish();
      await open(running());
      await click(button('Hand in'));
      const screen = `${text()} | ${screenText(document.querySelector('lib-modal') as Element)}`;
      for (const each of ['Hand in the quiz?', 'You answered 0 of 2 questions', 'Keep answering', 'Time left']) {
        expect(screen).toContain(each);
      }
      expect(
        spanishLeft(
          screen.replace(/Fracciones|Primera|Segunda|Uno|Dos|Lean con calma|Mate 7/g, ''),
          differing(quizzesEs, quizzesEn),
        ),
      ).toEqual([]);
      expect(screen).not.toMatch(RAW_KEY);
    });
  });

  describe('the result @FR-ACA-004.17', () => {
    const review = [
      {
        id: 'p1',
        type: 'SINGLE_CHOICE',
        text: '<p>Primera</p>',
        points: 1,
        earned: 1,
        optionIds: ['o1'],
        answerText: null,
        options: [
          { id: 'o1', text: 'Uno', isCorrect: true },
          { id: 'o2', text: 'Dos', isCorrect: false },
        ],
      },
      {
        id: 'p2',
        type: 'TEXT',
        text: '<p>Segunda</p>',
        points: 1,
        earned: 0,
        optionIds: [],
        answerText: null,
        options: [],
      },
    ];
    const done = (result: object, change: object = {}) => ({ ...handedIn(), result, ...change });
    const score = () => element().querySelector('[data-testid="take-score"]')?.textContent?.replace(/\s+/g, ' ').trim();
    const questions_ = () => element().querySelectorAll('app-quiz-graded-question');

    it('shows the score at once, and says when the right answers come', async () => {
      await open(done({ status: 'SCORED', score: 1.5, answers: 'LATER' }));
      expect(score()?.replace(/\u00a0/g, ' ')).toBe('Tu puntaje1.5 / 275%');
      shows('Verás las respuestas correctas cuando el quiz cierre para todos');
      shows('Tu docente verá tus respuestas.');
      expect(questions_()).toHaveLength(0);
    });

    it('takes it from the answer to handing in', async () => {
      await open(running());
      await click(button('Entregar'));
      await click(button('Entregar', dialog()));
      http
        .expectOne({ method: 'POST', url: `${ATTEMPT}/submit` })
        .flush(done({ status: 'SCORED', score: 1, answers: 'LATER' }));
      await wait();
      expect(score()).toContain('1 / 2');
      http.verify();
    });

    it('says nothing of the answers when they are never shown', async () => {
      await open(done({ status: 'SCORED', score: 1, answers: 'NEVER' }));
      expect(text()).not.toContain('respuestas correctas');
      expect(questions_()).toHaveLength(0);
    });

    it('has no score while it waits for the teacher', async () => {
      await open(done({ status: 'WAITING', answers: 'LATER' }));
      shows('Tu docente publicará los resultados');
      expect(score()).toBeUndefined();
      expect(text()).not.toContain('Verás las respuestas correctas');
    });

    it('goes through each question once the right answers may be read', async () => {
      await open(done({ status: 'SCORED', score: 1, answers: 'SHOWN' }, { review }));
      expect(questions_()).toHaveLength(2);
      shows('Correcta', 'Tu respuesta', 'Respuesta correcta', 'Puntos: 1 / 1', 'Sin responder', 'Puntos: 0 / 1');
      expect(text()).not.toContain('Verás las respuestas correctas');
      expect(text()).not.toContain('Tu docente verá tus respuestas.');
    });

    const written = [
      {
        id: 'p2',
        number: 4,
        text: '<p>Segunda</p>',
        points: 2,
        answerText: 'Porque sí',
        earned: 1.5,
        comment: 'Te faltó un paso',
      },
    ];

    it('shows the teacher’s comment under the answer in the review @FR-ACA-004.14', async () => {
      const commented = review.map((question, i) => ({ ...question, comment: i ? 'Repasa esto' : null }));
      await open(done({ status: 'SCORED', score: 1, answers: 'SHOWN' }, { review: commented }));
      shows('Comentario de tu docente', 'Repasa esto');
      expect(element().querySelectorAll('[data-testid="graded-comment"]')).toHaveLength(1);
    });

    it('gives the written answers back when the right ones are off @FR-ACA-004.14', async () => {
      await open(done({ status: 'SCORED', score: 1, answers: 'NEVER' }, { written }));
      shows(
        'Tus respuestas escritas',
        'Pregunta 4',
        'Segunda',
        'Porque sí',
        'Puntos: 1.5 / 2',
        'Comentario de tu docente',
        'Te faltó un paso',
      );
      expect(text()).not.toContain('Tu docente verá tus respuestas.');
      expect(text()).not.toContain('Respuesta correcta');
    });

    it('gives them back in English', async () => {
      await speakEnglish();
      await open(done({ status: 'SCORED', score: 1, answers: 'NEVER' }, { written }));
      shows('Your written answers', 'Your teacher’s comment', 'Your answer', 'Points: 1.5 / 2');
      expect(text()).not.toMatch(RAW_KEY);
    });

    it('reads in English', async () => {
      await speakEnglish();
      await open(done({ status: 'SCORED', score: 1, answers: 'SHOWN' }, { review }));
      shows('Your score', '50%', 'Your answer', 'Right answer', 'Not answered');
      expect(text()).not.toMatch(RAW_KEY);
    });
  });
});
