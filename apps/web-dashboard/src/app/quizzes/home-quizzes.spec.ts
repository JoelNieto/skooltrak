import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, vi } from 'vitest';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { HomeQuizzes } from './home-quizzes';
import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';

const SOON = '/api/v1/me/quizzes?soon=true';
const NOW = Date.parse('2026-12-31T15:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const item = (id: string, status: string, change: object = {}) => ({
  id,
  title: `Quiz ${id}`,
  course: { id: 'c1', name: 'Mate 7' },
  opensAt: at(-60),
  closesAt: at(120),
  questionCount: 2,
  totalPoints: 2,
  timeLimitMinutes: null as number | null,
  status,
  ...change,
});
const answer = (data: unknown[]) => ({ now: at(0), timezone: 'America/Panama', data });
const everything = [
  item('open', 'OPEN'),
  item('doing', 'IN_PROGRESS', {
    timeLimitMinutes: 30,
    attempt: { id: 'a', startedAt: at(-5), deadlineAt: at(12), submittedAt: null, answeredCount: 1 },
  }),
  item('next', 'UPCOMING', { opensAt: at(3 * 24 * 60) }),
];

describe('The quizzes on a student’s home @FR-ACA-004.21', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<HomeQuizzes>>;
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
  const create = () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HomeQuizzes);
  };
  const open = async (data: unknown[], status = 200) => {
    create();
    await settle();
    http.expectOne(SOON).flush(answer(data), { status, statusText: 'x' });
    await settle();
  };
  const rows = () => [...element().querySelectorAll<HTMLElement>('li')];
  const links = (root: ParentNode) => [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));

  afterEach(() => (document.documentElement.lang = 'es'));

  it('lists what is open and what comes, in a named section', async () => {
    await open(everything);

    const section = element().querySelector('section');
    const heading = element().querySelector('h2');
    expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(heading?.textContent?.trim()).toBe('Quizzes');
    expect(element().querySelector('ul')?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(links(element())).toContain('/quizzes');

    const [opened, doing, next] = rows();
    expect(opened.textContent).toContain('Mate 7 · Cierra');
    expect(links(opened)).toEqual(['/quizzes/open/take', '/quizzes/open/take']);
    expect(opened.querySelector('a[uiButton]')?.getAttribute('aria-label')).toBe('Comenzar Quiz open');
    expect(doing.querySelector('a[uiButton]')?.textContent?.trim()).toBe('Continuar');
    expect(doing.textContent).toContain('Te quedan 12 min');
    expect(next.textContent).toContain('Abre');
    expect(next.querySelector('a[uiButton]')).toBeNull();
  });

  it('is nothing while loading, and nothing when there is none', async () => {
    create();
    await settle();
    expect(element().innerHTML.replace(/<!--.*?-->/g, '')).toBe('');

    http.expectOne(SOON).flush(answer([]));
    await settle();
    expect(element().querySelector('section')).toBeNull();
    expect(text().trim()).toBe('');
  });

  it('says that it failed, and tries again', async () => {
    await open([], 500);
    expect(element().querySelector('[role="alert"]')?.textContent).toContain('No se pudieron cargar tus quizzes');

    element().querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    await settle();
    http.expectOne(SOON).flush(answer(everything));
    await settle();
    expect(rows()).toHaveLength(3);
    expect(element().querySelector('[role="alert"]')).toBeNull();
  });

  it('reads in English @FR-LOC-001.7', async () => {
    await open(everything);
    await speakEnglish();
    await settle();

    for (const each of ['View all', 'Closes', 'Opens', 'Start', 'Continue']) expect(text()).toContain(each);
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  });

  it('reads again when a quiz opens, without waiting for the minute', async () => {
    vi.useFakeTimers();
    try {
      create();
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(SOON).flush(answer([item('next', 'UPCOMING', { opensAt: at(0.5) })]));
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(31_000);
      TestBed.tick();
      http.expectOne(SOON);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says on the home which can be taken again or has more time @FR-ACA-004.22', async () => {
    await open([
      item('again', 'OPEN', { newChance: true, previousScore: 1 }),
      item('more', 'OPEN', { extended: true }),
    ]);
    const [again, more] = rows();
    expect(again.textContent).toContain('Otra oportunidad');
    expect(again.textContent).toContain('Puntaje anterior: 1 / 2');
    expect(more.textContent).toContain('Tienes más tiempo');
  });
});
