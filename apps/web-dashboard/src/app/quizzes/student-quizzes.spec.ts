import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, vi } from 'vitest';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { StudentQuizzes } from './student-quizzes';

const MINE = '/api/v1/me/quizzes';
const NOW = Date.parse('2026-12-31T15:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const item = (id: string, status: string, change: object = {}) => ({
  id,
  title: `Quiz ${id}`,
  course: { id: 'c1', name: 'Mate 7' },
  opensAt: at(-60),
  closesAt: at(120),
  questionCount: 2,
  totalPoints: 2.5,
  timeLimitMinutes: null as number | null,
  status,
  ...change,
});
const attempt = (change: object = {}) => ({
  id: 'at1',
  startedAt: at(-5),
  deadlineAt: at(12),
  submittedAt: null as string | null,
  autoSubmitted: false,
  answeredCount: 1,
  ...change,
});

describe('A student’s quizzes @FR-ACA-004.8', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<StudentQuizzes>>;
  let http: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => screenText(element());
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const open = async (data: unknown[], status = 200) => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentQuizzes);
    await settle();
    http.expectOne(MINE).flush({ now: at(0), timezone: 'America/Panama', data }, { status, statusText: 'x' });
    await settle();
  };
  const section = (id: string) => element().querySelector<HTMLElement>(`[data-testid="student-quizzes-${id}"]`);
  const card = (id: string) =>
    [...element().querySelectorAll<HTMLElement>('[data-testid="student-quiz"]')].find((c) =>
      c.textContent?.includes(`Quiz ${id}`),
    ) as HTMLElement;

  const everything = [
    item('open', 'OPEN'),
    item('doing', 'IN_PROGRESS', { timeLimitMinutes: 30, attempt: attempt() }),
    item('next', 'UPCOMING', { opensAt: at(30) }),
    item('done', 'HANDED_IN', { attempt: attempt({ submittedAt: at(-30) }) }),
    item('late', 'HANDED_IN', { attempt: attempt({ submittedAt: at(-30), autoSubmitted: true }) }),
    item('gone', 'MISSED'),
  ];

  afterEach(() => (document.documentElement.lang = 'es'));

  it('lists what is open, what comes and what is past, each with what can be done', async () => {
    await open(everything);

    expect(section('open')?.textContent).toContain('Abiertos ahora');
    expect(section('open')?.querySelectorAll('li')).toHaveLength(2);
    expect(section('upcoming')?.textContent).toContain('Próximos');
    expect(section('past')?.querySelectorAll('li')).toHaveLength(3);

    const openCard = card('open').textContent?.replace(/\s+/g, ' ');
    expect(openCard).toContain('Mate 7');
    expect(openCard).toContain('2 preguntas · 2.5 puntos · Sin límite de tiempo');
    expect(openCard).toContain('Cierra');
    const start = card('open').querySelector('a[uiButton]') as HTMLAnchorElement;
    expect(start.textContent?.trim()).toBe('Comenzar');
    expect(start.getAttribute('aria-label')).toBe('Comenzar Quiz open');
    expect(start.getAttribute('href')).toBe('/quizzes/open/take');

    expect(card('doing').querySelector('a[uiButton]')?.textContent?.trim()).toBe('Continuar');
    expect(card('doing').textContent).toContain('30 minutos');
    expect(card('doing').textContent).toContain('Te quedan 12 min');
    expect(card('next').textContent).toContain('Abre');
    expect(card('next').querySelector('a[uiButton]')).toBeNull();
    expect(card('done').textContent).toContain('Entregado');
    expect(card('done').textContent).not.toContain('por tiempo');
    expect(card('late').textContent).toContain('por tiempo');
    expect(card('gone').textContent).toContain('No presentado');
  });

  it('hides an empty section, and with none says when they appear', async () => {
    await open([item('next', 'UPCOMING')]);
    expect(section('open')).toBeNull();
    expect(section('past')).toBeNull();
  });

  it('says there is nothing', async () => {
    await open([]);
    expect(text()).toContain('Aún no tienes quizzes');
    expect(text()).toContain('Aquí aparecen los quizzes cuando tu docente los programa.');
  });

  it('offers to try again after a failure', async () => {
    await open([], 500);
    expect(text()).toContain('No se pudieron cargar tus quizzes');
    element().querySelector('button')?.click();
    await settle();
    http.expectOne(MINE);
  });

  it('reads in English @FR-LOC-001.7', async () => {
    TestBed.resetTestingModule();
    await open(everything);
    await speakEnglish();
    await settle();

    for (const each of ['Open now', 'Upcoming', 'Past', 'Start', 'Continue', 'time ran out', 'Not taken']) {
      expect(text()).toContain(each);
    }
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  });

  it('reads again when a quiz opens, without waiting for the minute', async () => {
    vi.useFakeTimers();
    try {
      TestBed.configureTestingModule({
        providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(StudentQuizzes);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      http
        .expectOne(MINE)
        .flush({ now: at(0), timezone: 'America/Panama', data: [item('next', 'UPCOMING', { opensAt: at(0.5) })] });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(31_000);
      TestBed.tick();
      http.expectOne(MINE);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the score of what was handed in, or that it waits for the teacher @FR-ACA-004.17', async () => {
    const handed = attempt({ submittedAt: at(-30) });
    await open([
      item('scored', 'HANDED_IN', { attempt: handed, result: { status: 'SCORED', score: 1.5, answers: 'LATER' } }),
      item('waiting', 'HANDED_IN', { attempt: handed, result: { status: 'WAITING', answers: 'LATER' } }),
      item('gone', 'MISSED'),
    ]);
    const result = (id: string) =>
      card(id).querySelector('[data-testid="student-quiz-result"]')?.textContent?.trim();
    expect(result('scored')).toBe('Puntaje: 1.5 / 2.5');
    expect(result('waiting')).toBe('Tu docente publicará los resultados');
    expect(result('gone')).toBeUndefined();
    expect(card('gone').textContent).toContain('No presentado');
  });

  const own = (id: string) => card(id).querySelector('app-student-quiz-own')?.textContent?.replace(/\s+/g, ' ').trim();

  it('says which can be taken again, with the score until then, or has more time @FR-ACA-004.22', async () => {
    await open([
      item('again', 'OPEN', { newChance: true, extended: true, previousScore: 1.5 }),
      item('hidden', 'OPEN', { newChance: true, previousScore: null }),
      item('more', 'UPCOMING', { extended: true }),
      item('done', 'HANDED_IN', { extended: true, attempt: attempt({ submittedAt: at(-30) }) }),
      item('plain', 'OPEN'),
    ]);
    expect(own('again')).toBe('Otra oportunidad Puntaje anterior: 1.5 / 2.5');
    expect(own('hidden')).toBe('Otra oportunidad');
    expect(own('more')).toBe('Tienes más tiempo');
    expect(own('done')).toBe('');
    expect(own('plain')).toBe('');
    expect(card('again').querySelector('app-student-quiz-own ui-icon')).not.toBeNull();

    await speakEnglish();
    await settle();
    expect(own('again')).toBe('Another chance Previous score: 1.5 / 2.5');
    expect(own('more')).toBe('You have more time');
  });
});
