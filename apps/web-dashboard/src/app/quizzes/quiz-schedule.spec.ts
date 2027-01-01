import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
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
import { wallClockIn } from '../core/formatting';
import { missingItems, nextWindow } from './quiz-schedule-state';

@Component({ template: 'lista' })
class Elsewhere {}

const QUIZ = '/api/v1/quizzes/q9';
const SCHEDULES = `${QUIZ}/schedules`;
const courses = { data: [{ id: 'c1', name: 'Mate 7', studyPlan: { name: '7°' } }], meta: { total: 1 } };

type Schedule = { opensAt: string; closesAt: string; state: string; started: boolean };
const group = (id: string, name: string, schedule: Partial<Schedule> | null = null, inCourse = true) => ({
  id,
  name,
  inCourse,
  schedule: schedule && {
    opensAt: '2099-01-12T13:00:00.000Z',
    closesAt: '2099-01-12T14:00:00.000Z',
    state: 'SCHEDULED',
    started: false,
    ...schedule,
  },
});

const question = {
  id: 'p1',
  type: 'SINGLE_CHOICE',
  question: '<p>¿Cuánto es 1/2 + 1/4?</p>',
  points: 2 as number | null,
  options: [
    { id: 'a', option: '3/4', isCorrect: true },
    { id: 'b', option: '2/6', isCorrect: false },
  ],
};

const quiz = (change: object = {}) => ({
  id: 'q9',
  title: 'Fracciones',
  details: '<p>Repaso</p>',
  course: { id: 'c1', name: 'Mate 7' },
  state: 'DRAFT',
  updatedAt: '2026-12-30T00:00:00Z',
  timeLimitMinutes: null as number | null,
  oneAtATime: false,
  showAnswers: true,
  timezone: 'America/Panama',
  started: false,
  groups: [group('ga', '7° A'), group('gb', '7° B')],
  questions: [question],
  ...change,
});

function editorRoute(): Route {
  const route = DASHBOARD_ROUTES.flatMap((r) => r.children ?? []).find((r) => r.path === 'quizzes/:id') as Route;
  const { canDeactivate, data, path } = route;
  return { path, data, canDeactivate, component: QuizEditor };
}

describe('the school’s clock in the page @BR-ACA-004.4', () => {
  it('writes an instant as the school reads it', () => {
    expect(wallClockIn(new Date('2099-01-12T13:00:00Z'), 'America/Panama')).toBe('2099-01-12T08:00');
    expect(wallClockIn(new Date('2099-01-12T00:30:00Z'), 'Asia/Tokyo')).toBe('2099-01-12T09:30');
  });

  it('offers the next full hour, for an hour', () => {
    expect(nextWindow(new Date('2099-01-12T04:20:00Z'), 'America/Panama')).toEqual({
      opensAt: '2099-01-12T00:00',
      closesAt: '2099-01-12T01:00',
    });
    expect(nextWindow(new Date('2099-12-31T22:59:00Z'), 'UTC')).toEqual({
      opensAt: '2099-12-31T23:00',
      closesAt: '2100-01-01T00:00',
    });
  });

  it('groups what is missing by question', () => {
    const bare = {
      key: 'k',
      id: '',
      type: 'TEXT' as const,
      question: '',
      points: null,
      options: [],
      stash: { choice: [], trueFalse: [] },
    };
    expect(
      missingItems({
        title: ' ',
        courseId: '',
        details: '',
        timeLimitMinutes: null,
        oneAtATime: false,
        showAnswers: true,
        questions: [bare],
      }),
    ).toEqual([
      { key: null, number: 0, codes: ['NO_TITLE'] },
      { key: 'k', number: 1, codes: ['NO_TEXT', 'NO_POINTS'] },
    ]);
  });
});

describe('Scheduling a quiz @FR-ACA-004.6 @FR-ACA-004.7', () => {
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

  const element = () => harness.routeNativeElement as HTMLElement;
  const text = () => screenText(element());
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const q = <T extends Element = HTMLElement>(selector: string) => element().querySelector<T>(selector) as T;
  const all = <T extends Element = HTMLElement>(selector: string) => [...element().querySelectorAll<T>(selector)];
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  const type = async (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const button = (name: string, root: ParentNode = element()) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
    ) as HTMLButtonElement;
  const tab = (name: string) =>
    all<HTMLButtonElement>('[role="tab"]').find((t) => t.textContent?.trim() === name) as HTMLButtonElement;
  const url = () => TestBed.inject(Router).url;
  const card = (name: string) =>
    all('[data-testid="quiz-group"]').find((c) => c.textContent?.includes(name)) as HTMLElement;
  const dialog = () => document.querySelector('app-quiz-schedule-dialog') as HTMLElement;
  const field = (name: string) =>
    dialog().querySelector<HTMLInputElement>(`input[data-field="${name}"]`) as HTMLInputElement;
  const boxes = () => [...dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const submit = () => click(dialog().querySelector<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement);
  const timeLimit = () => q<HTMLInputElement>('input[data-field="time-limit"]');

  const open = async (value: object = quiz(), address = '/quizzes/q9?tab=schedule') => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address, QuizEditor);
    await settle();
    for (const request of http.match(QUIZ)) request.flush(value);
    await settle();
    for (const request of http.match((r) => r.url === '/api/v1/courses')) request.flush(courses);
    await settle();
  };

  beforeEach(() => {
    confirm.mockClear();
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([{ path: 'quizzes', component: Elsewhere }, editorRoute()], withComponentInputBinding()),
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

  afterEach(() => {
    document.querySelectorAll('lib-modal').forEach((m) => m.remove());
    document.documentElement.lang = 'es';
  });

  it('keeps the tab in the address, and the draft and open question across it, asking nothing', async () => {
    await open(quiz(), '/quizzes/q9');
    expect(tab('Preguntas').getAttribute('aria-selected')).toBe('true');
    await click(all('[data-testid="quiz-question"] button')[0]);
    await type(q<HTMLInputElement>('input[data-field="title"]'), 'Cambiado');

    await click(tab('Programación'));
    expect(url()).toBe('/quizzes/q9?tab=schedule');
    expect(tab('Programación').getAttribute('aria-selected')).toBe('true');

    TestBed.inject(Router).navigateByUrl('/quizzes/q9');
    await settle();
    expect(tab('Preguntas').getAttribute('aria-selected')).toBe('true');
    expect(q<HTMLInputElement>('input[data-field="title"]').value).toBe('Cambiado');
    expect(all('app-quiz-question-form')).toHaveLength(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks to save a new quiz first', async () => {
    await open(quiz(), '/quizzes/new?tab=schedule');
    expect(text()).toContain('Guarda el quiz para programarlo.');
    expect(all('[data-testid="quiz-group"]')).toEqual([]);
  });

  it('lists the groups with their times in the school’s timezone, and the state', async () => {
    await open(quiz({ state: 'OPEN', groups: [group('ga', '7° A', { state: 'OPEN' }), group('gb', '7° B')] }));
    expect(card('7° A').textContent).toContain('Abierto');
    expect(card('7° A').textContent).toMatch(/Abre .*12 ene, 8:00.a\..m\. · Cierra .*12 ene, 9:00/);
    expect(card('7° B').textContent).toContain('Sin programar');
    expect(q('h1').parentElement?.textContent).toContain('Abierto');
  });

  it('schedules the groups without a schedule, keeping what is being typed out of the answer’s way', async () => {
    await open();
    await click(q('[data-schedule="all"]'));
    expect(boxes().map((b) => b.checked)).toEqual([true, true]);
    expect(field('opens').value).toMatch(/T\d\d:00$/);
    await type(field('opens'), '2099-01-12T08:00');
    await type(field('closes'), '2099-01-12T09:00');
    expect(dialog().querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Programar');
    await submit();

    const put = http.expectOne({ method: 'PUT', url: SCHEDULES });
    expect(put.request.body).toEqual({
      classGroupIds: ['ga', 'gb'],
      opensAt: '2099-01-12T08:00',
      closesAt: '2099-01-12T09:00',
    });
    put.flush(quiz({ state: 'SCHEDULED', groups: [group('ga', '7° A', {}), group('gb', '7° B', {})] }));
    await settle();

    expect(toast.showSuccess).toHaveBeenCalledWith('Quiz programado');
    expect(dialog()).toBeNull();
    expect(card('7° B').textContent).toContain('Programado');
    expect(document.activeElement).toBe(q('[data-schedule="all"]'));
  });

  it('changes one group from its row, with its times', async () => {
    await open(quiz({ groups: [group('ga', '7° A', {}), group('gb', '7° B', {})] }));
    await click(button('Cambiar horario de 7° B'));
    expect(boxes().map((b) => [b.checked, b.disabled])).toEqual([[true, true]]);
    expect([field('opens').value, field('closes').value]).toEqual(['2099-01-12T08:00', '2099-01-12T09:00']);
  });

  it('shows a scheduled group’s times in the main dialog, and says which it replaces', async () => {
    await open(
      quiz({ state: 'SCHEDULED', groups: [group('ga', '7° A', {}), group('gb', '7° B', {}), group('gc', '7° C')] }),
    );
    await click(q('[data-schedule="all"]'));
    const labelled = (box: HTMLInputElement) => box.closest('label')?.textContent?.replace(/\s+/g, ' ').trim();
    const replaces = () => dialog().querySelector('[data-testid="schedule-replaces"]')?.textContent?.trim();

    expect(boxes().map((b) => b.checked)).toEqual([false, false, true]);
    expect(labelled(boxes()[0])).toMatch(/7° A +Programado +Abre .*8:00.a\..m\. · Cierra .*9:00/);
    expect(labelled(boxes()[2])).toBe('7° C');
    expect(replaces()).toBe('');

    await click(boxes()[0]);
    expect(replaces()).toBe('Se reemplazará el horario de 7° A.');
    await click(boxes()[1]);
    expect(replaces()).toBe('Se reemplazará el horario de 7° A y 7° B.');
  });

  it('says the school’s timezone in the dialog when the computer’s differs', async () => {
    await open();
    await click(q('[data-schedule="all"]'));
    const differs = new Intl.DateTimeFormat().resolvedOptions().timeZone !== 'America/Panama';
    expect(screenText(dialog()).includes('Las horas son las de la escuela (America/Panama).')).toBe(differs);
  });

  it('cannot tick a started group from the main button, and says why', async () => {
    await open(quiz({ started: true, groups: [group('ga', '7° A', { started: true }), group('gb', '7° B')] }));
    await click(q('[data-schedule="all"]'));
    expect(boxes().map((b) => [b.checked, b.disabled])).toEqual([
      [false, true],
      [true, false],
    ]);
    expect(screenText(dialog())).toContain('Un estudiante ya comenzó: cambia su horario desde su fila.');
  });

  it('keeps the badge’s icon the size of its text', async () => {
    await open(quiz({ state: 'OPEN', groups: [group('ga', '7° A', { state: 'OPEN' })] }));
    expect(q('h1').parentElement?.querySelector('app-quiz-state-badge ui-icon')?.classList).toContain('text-sm');
    expect(card('7° A').querySelector('app-quiz-state-badge ui-icon')?.classList).toContain('text-xs');
  });

  it('says next to the fields what is wrong, sending nothing', async () => {
    await open();
    await click(q('[data-schedule="all"]'));
    for (const box of boxes()) await click(box);
    await type(field('opens'), '2099-01-12T09:00');
    await type(field('closes'), '2099-01-12T08:00');
    await submit();
    expect(screenText(dialog())).toContain('Elige al menos un grupo');
    expect(screenText(dialog())).toContain('El cierre debe ser después de la apertura');
    await type(field('opens'), '2001-01-12T08:00');
    await type(field('closes'), '2001-01-12T09:00');
    expect(screenText(dialog())).toContain('El cierre debe ser en el futuro');
    http.expectNone(SCHEDULES);
  });

  it('saves first what is unsaved, and shows the API’s refusal in the dialog', async () => {
    await open();
    await click(tab('Preguntas'));
    await type(q<HTMLInputElement>('input[data-field="title"]'), 'Cambiado');
    await click(tab('Programación'));
    await click(q('[data-schedule="all"]'));
    expect(dialog().querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Guardar y programar');
    await submit();

    const patch = http.expectOne({ method: 'PATCH', url: QUIZ });
    expect(patch.request.body.title).toBe('Cambiado');
    patch.flush(quiz({ title: 'Cambiado' }));
    await settle();
    http
      .expectOne({ method: 'PUT', url: SCHEDULES })
      .flush({ message: 'Un grupo elegido no es de este curso' }, { status: 400, statusText: 'Bad Request' });
    await settle();
    expect(screenText(dialog())).toContain('Un grupo elegido no es de este curso');
  });

  it('removes a schedule after asking', async () => {
    await open(quiz({ state: 'SCHEDULED', groups: [group('ga', '7° A', {}), group('gb', '7° B')] }));
    await click(button('Quitar el horario de 7° A'));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Quitar horario' }));
    http.expectOne({ method: 'DELETE', url: `${SCHEDULES}/ga` }).flush(quiz());
    await settle();
    expect(card('7° A').textContent).toContain('Sin programar');
    expect(toast.showSuccess).toHaveBeenCalledWith('Horario quitado');
    expect(document.activeElement).toBe(q('[data-schedule="ga"]'));
  });

  it('lists what an incomplete quiz needs, and takes the person to the question', async () => {
    await open(quiz({ questions: [{ ...question, points: null }] }));
    expect(q('[data-schedule="all"]')).toBeNull();
    expect(button('Programar 7° A')).toBeUndefined();
    const missing = q('[data-testid="schedule-missing"]');
    expect(screenText(missing)).toContain('Faltan datos en 1 pregunta');

    await click(button('Pregunta 1: Faltan los puntos', missing));
    expect(url()).toBe('/quizzes/q9');
    expect(all('app-quiz-question-form')).toHaveLength(1);
    expect(text()).toContain('Faltan los puntos');
  });

  it('keeps the course of a scheduled quiz', async () => {
    await open(quiz({ groups: [group('ga', '7° A', {})] }), '/quizzes/q9');
    const course = q<HTMLInputElement>('input[data-field="course"]');
    expect([course.readOnly, course.value]).toEqual([true, 'Mate 7']);
    expect(q('app-quiz-course-combobox')).toBeNull();
    expect(text()).toContain('Para cambiar el curso, quita antes los horarios.');
  });

  it('saves the time limit with the draft, and refuses one out of range', async () => {
    await open();
    await type(timeLimit(), '700');
    await click(button('Guardar'));
    http.expectNone({ method: 'PATCH', url: QUIZ });
    expect(text()).toContain('El tiempo límite va de 1 a 600 minutos, sin decimales');

    await type(timeLimit(), '45');
    expect(text()).toContain('Cambios sin guardar');
    await click(button('Guardar'));
    const patch = http.expectOne({ method: 'PATCH', url: QUIZ });
    expect(patch.request.body.timeLimitMinutes).toBe(45);
    patch.flush(quiz({ timeLimitMinutes: 45 }));
    await settle();
    await type(timeLimit(), '');
    await click(button('Guardar'));
    expect(http.expectOne({ method: 'PATCH', url: QUIZ }).request.body.timeLimitMinutes).toBeNull();
  });

  it('locks what a started student depends on', async () => {
    await open(
      quiz({
        started: true,
        timeLimitMinutes: 30,
        groups: [group('ga', '7° A', { started: true, state: 'OPEN' }), group('gb', '7° B', {})],
      }),
    );
    expect(timeLimit().disabled).toBe(true);
    expect(text()).toContain('el tiempo límite no se puede cambiar');
    expect(q<HTMLFieldSetElement>('[data-testid="quiz-layout"]').disabled).toBe(true);
    expect(text()).toContain('cómo ven las preguntas no se puede cambiar');
    expect(button('Quitar el horario de 7° A')).toBeUndefined();
    expect(button('Quitar el horario de 7° B')).toBeDefined();
    await click(button('Cambiar horario de 7° A'));
    expect(field('opens').readOnly).toBe(true);
    expect(field('closes').readOnly).toBe(false);
  });

  it('chooses how students see the questions, saved with the draft and previewed unsaved @FR-ACA-004.23', async () => {
    await open();
    const layout = () => [...q('[data-testid="quiz-layout"]').querySelectorAll<HTMLInputElement>('input')];
    expect(q('[data-testid="quiz-layout"]').textContent).toContain('Cómo ven las preguntas');
    expect(layout().map((r) => r.labels?.[0].textContent?.trim())).toEqual(['Todas en una página', 'De una en una']);
    expect(layout().map((r) => r.checked)).toEqual([true, false]);

    await click(layout()[1]);
    expect(layout().map((r) => r.checked)).toEqual([false, true]);
    expect(text()).toContain('Cambios sin guardar');
    await click(button('Vista previa'));
    expect(q('app-quiz-preview').textContent).toContain('Pregunta 1 de 1');
    expect(q('app-quiz-preview [data-testid="paper-strip"]')).not.toBeNull();
    await click(button('Volver a editar'));

    await click(button('Guardar'));
    const patch = http.expectOne({ method: 'PATCH', url: QUIZ });
    expect(patch.request.body.oneAtATime).toBe(true);
  });

  it('previews all the questions on one page unless chosen otherwise @FR-ACA-004.23', async () => {
    await open(quiz(), '/quizzes/q9?preview=true');
    expect(q('app-quiz-preview [data-testid="paper-strip"]')).toBeNull();
    expect(q('app-quiz-preview').textContent).not.toContain(' de 1');
  });

  it('offers only to remove a group that left the course, and explains a course with none', async () => {
    await open(quiz({ groups: [group('gx', '9° X', {}, false)] }));
    expect(button('Cambiar horario de 9° X')).toBeUndefined();
    expect(button('Quitar el horario de 9° X')).toBeDefined();
  });

  it('explains a course with no groups', async () => {
    await open(quiz({ groups: [] }));
    expect(text()).toContain('Este curso no tiene grupos');
  });

  it('reads in English @FR-LOC-001.7', async () => {
    await speakEnglish();
    await open(quiz({ state: 'SCHEDULED', groups: [group('ga', '7° A', {}), group('gb', '7° B')] }));
    await click(q('[data-schedule="all"]'));
    const screen = `${text()} | ${screenText(dialog())}`;
    for (const each of ['Schedule', 'Time limit', 'Not scheduled', 'Change times', 'Remove', 'Opens', 'Closes']) {
      expect(screen).toContain(each);
    }
    expect(spanishLeft(screen.replace(/Repaso|Fracciones|¿Cuánto[^|]*/g, ''), differing(quizzesEs, quizzesEn))).toEqual(
      [],
    );
    expect(screen).not.toMatch(RAW_KEY);
  });

  describe('showing the right answers (BR .14)', () => {
    const box = () => q<HTMLInputElement>('[data-testid="quiz-show-answers"] input');

    it('is on, says when they show, and saves like the rest, also once started', async () => {
      await open(quiz({ started: true }));
      expect(box().checked).toBe(true);
      expect(box().disabled).toBe(false);
      expect(text()).toContain('Los estudiantes las ven cuando el quiz cierra para todos los grupos.');
      await click(box());
      await click(button('Guardar'));
      const request = http.expectOne({ method: 'PATCH', url: QUIZ });
      expect(request.request.body).toMatchObject({ showAnswers: false, oneAtATime: false });
    });

    it('also waits for publishing with written answers', async () => {
      await open(quiz({ questions: [{ ...question, type: 'TEXT', options: [] }] }));
      expect(text()).toContain('cuando se publican sus resultados y el quiz cierra para todos los grupos');
    });
  });

  describe('a group with published results', () => {
    const published = group('ga', '7° A', {
      opensAt: '2026-12-01T13:00:00.000Z',
      closesAt: '2026-12-01T14:00:00.000Z',
      state: 'PUBLISHED',
      published: true,
    } as Partial<Schedule>);
    const written = [{ ...question, type: 'TEXT', options: [] }];

    it('keeps its times with written answers, and says who can take them back', async () => {
      await open(quiz({ questions: written, groups: [published, group('gb', '7° B')] }));
      expect(card('7° A').textContent).toContain('Un administrador puede retirarlos en Resultados.');
      expect(card('7° A').querySelectorAll('button')).toHaveLength(0);
      await click(button('Programar'));
      expect(boxes()[0].disabled).toBe(true);
      expect(dialog().textContent).toContain('el horario no se puede cambiar');
    });

    it('can still change without written answers', async () => {
      await open(quiz({ groups: [published] }));
      expect(card('7° A').textContent).not.toContain('retirarlos');
      expect(card('7° A').querySelectorAll('button')).toHaveLength(2);
    });
  });

  describe('opening again a quiz that had closed for everyone', () => {
    const closed = group('ga', '7° A', {
      opensAt: '2026-12-01T13:00:00.000Z',
      closesAt: '2026-12-01T14:00:00.000Z',
      state: 'CLOSED',
    });
    const reopen = async (value: object) => {
      await open(value);
      await click(button('Programar'));
      await submit();
    };
    const schedules = () => http.match({ method: 'PUT', url: SCHEDULES });
    const again = async (value: object) => {
      http.expectOne({ method: 'GET', url: QUIZ }).flush(value);
      await settle();
    };
    const value = (change: object = {}) =>
      quiz({ started: true, state: 'CLOSED', groups: [closed, group('gb', '7° B')], ...change });

    it('warns that the right answers may have been seen, and saves only when confirmed', async () => {
      await reopen(value());
      await again(value());
      expect(dialog().querySelector('[data-testid="schedule-reopens"]')?.textContent).toContain(
        'Respuestas ya visibles',
      );
      expect(schedules()).toHaveLength(0);
      expect(button('Programar de todos modos', dialog())).toBeDefined();
      await submit();
      expect(schedules()).toHaveLength(1);
    });

    const warning = () => dialog().querySelector('[data-testid="schedule-reopens"]');

    it.each([
      ['nobody started', { started: false }],
      ['written results not published', { questions: [{ ...question, type: 'TEXT', options: [] }] }],
    ])('says nothing when %s', async (_, change) => {
      await reopen(value(change));
      await again(value(change));
      expect(schedules()).toHaveLength(1);
    });

    it('says nothing when the right answers are not shown', async () => {
      await reopen(value({ showAnswers: false }));
      expect(warning()).toBeNull();
      expect(schedules()).toHaveLength(1);
    });
  });
});
