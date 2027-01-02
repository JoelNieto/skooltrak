import { quizzesEn } from './i18n/quizzes.en';
import { quizzesEs } from './i18n/quizzes.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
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
import Quizzes from './quizzes';
import { QuizTable } from './quiz-table';

const LIST = '/api/v1/quizzes';
const item = (n: number) => ({
  id: `q${n}`,
  title: `Fracciones ${n}`,
  course: { id: 'c1', name: 'Mate 7' },
  questionCount: 1,
  totalPoints: 2.5,
  state: 'DRAFT',
  updatedAt: '2026-12-30T17:00:00Z',
});
const page = (data: unknown[], total = data.length) => ({
  data,
  meta: { total, page: 1, pageSize: 10, totalPages: Math.ceil(total / 10), hasNextPage: false, hasPreviousPage: false },
});
const courses = {
  data: [
    { id: 'c1', name: 'Mate 7', studyPlan: { name: '7°' } },
    { id: 'c2', name: 'Mate 7', studyPlan: { name: '8°' } },
  ],
  meta: { total: 2 },
};

describe('Quizzes, the list @FR-ACA-004.1', () => {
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
  let manage = true;
  let student = false;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(true));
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
  /** The page's table, which holds what is done to a row. */
  const table = () => harness.routeDebugElement?.query(By.directive(QuizTable)).componentInstance;
  const lists = () => http.match((r) => r.url === LIST).filter((r) => !r.cancelled);
  const answer = async (list: unknown = page([item(1)]), status = 200): Promise<TestRequest> => {
    await settle();
    for (const request of http.match((r) => r.url === '/api/v1/courses')) request.flush(courses);
    const [request] = lists();
    request.flush(list as object, { status, statusText: 'x' });
    await settle();
    return request;
  };
  const open = async (url = '/quizzes') => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, Quizzes);
  };

  beforeEach(() => {
    manage = true;
    student = false;
    confirm.mockClear();
    toast.showSuccess.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([{ path: 'quizzes', component: Quizzes }], withComponentInputBinding()),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: Auth, useValue: { hasPermission: (p: string) => p !== 'MANAGE_QUIZZES' || manage, isStudent: () => student, isAdmin: () => false } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('asks for the school’s quizzes, last saved first, and lists them in Spanish', async () => {
    await open();
    const { request } = await answer();

    expect(request.params.get('schoolId')).toBe('s1');
    expect(request.params.get('orderBy')).toBe('updatedAt');
    expect(request.params.get('orderDirection')).toBe('desc');
    expect(request.params.get('page')).toBe('1');
    shows('Nuevo quiz', 'Fracciones 1', 'Mate 7', '1 pregunta', '2.5 puntos', 'Borrador', 'Último guardado', '1 quiz');
    expect(element().querySelector('a[href="/quizzes/q1"]')).not.toBeNull();
    expect(element().querySelector('[aria-label="Acciones para Fracciones 1"]')).not.toBeNull();
  });

  it('reads in English @FR-LOC-001.7', async () => {
    await speakEnglish();
    await open();
    await answer();

    shows('New quiz', 'Draft', 'Last saved', '1 question', '2.5 points');
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  });

  it('takes its search, course, sort and page from the address', async () => {
    await open('/quizzes?search=fra&courseId=c2&orderBy=title&orderDirection=asc&page=2');
    const { request } = await answer(page([item(1)], 11));

    expect(request.params.get('search')).toBe('fra');
    expect(request.params.get('courseId')).toBe('c2');
    expect(request.params.get('orderBy')).toBe('title');
    expect(request.params.get('page')).toBe('2');
    shows('Curso: Mate 7 · 8°');
  });

  it('writes the sort and the search back to the address', async () => {
    await open();
    await answer();
    const header = [...element().querySelectorAll<HTMLButtonElement>('th button')].find((b) =>
      b.textContent?.includes('Curso'),
    );
    header?.click();
    const sorted = await answer();
    expect(sorted.request.params.get('orderBy')).toBe('course');
    expect(TestBed.inject(Router).url).toContain('orderBy=course');
  });

  it('asks before deleting, then reloads', async () => {
    await open();
    await answer(page([item(1), item(2)]));
    const component = table() as unknown as { remove(q: unknown): Promise<void> };
    void component.remove(item(1));
    await settle();

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Eliminar quiz', message: '¿Eliminar “Fracciones 1”? No se puede deshacer.' }),
    );
    http.expectOne({ url: `${LIST}/q1`, method: 'DELETE' }).flush({ id: 'q1' });
    await answer(page([item(2)]));
    expect(toast.showSuccess).toHaveBeenCalledWith('Quiz eliminado');
    expect(text()).not.toContain('Fracciones 1');
  });

  it('goes back a page when the last row of a later one is deleted', async () => {
    await open('/quizzes?page=2');
    await answer(page([item(11)], 11));
    const component = table() as unknown as { remove(q: unknown): Promise<void> };
    void component.remove(item(11));
    await settle();
    http.expectOne({ url: `${LIST}/q11`, method: 'DELETE' }).flush({ id: 'q11' });
    const { request } = await answer(page([item(1)], 10));

    expect(request.params.get('page')).toBe('1');
  });

  it('has empty, no results and error states', async () => {
    await open();
    await answer(page([]));
    shows('Aún no tienes quizzes', 'Nuevo quiz');
  });

  it('offers to clear a search with no results', async () => {
    await open('/quizzes?search=zzz');
    await answer(page([]));
    shows('Sin resultados', 'Limpiar filtros');
  });

  it('offers to try again after a failure', async () => {
    await open();
    await answer({ message: 'x' }, 500);
    shows('Reintentar');
  });

  it('without the permission to write, and not a student, says there are none and asks for nothing', async () => {
    manage = false;
    await open();
    await settle();

    shows('Aún no tienes quizzes');
    expect(element().querySelector('input, table')).toBeNull();
    expect(text()).not.toContain('Nuevo quiz');
    http.expectNone(() => true);
  });

  it('gives a student their own list, never the teacher’s @FR-ACA-004.8', async () => {
    manage = false;
    student = true;
    await open();
    await settle();

    http.expectNone((r) => r.url === LIST);
    http.expectOne('/api/v1/me/quizzes').flush({ now: '2026-12-31T12:00:00Z', timezone: 'America/Panama', data: [] });
    await settle();
    shows('Aún no tienes quizzes', 'Aquí aparecen los quizzes cuando tu docente los programa.');
    expect(element().querySelector('input, table')).toBeNull();
    expect(text()).not.toContain('Nuevo quiz');
  });

  it('says the same in English', async () => {
    manage = false;
    await speakEnglish();
    await open();
    await settle();
    shows('You don’t have any quizzes yet');
  });

  it('copies a quiz from its row and opens the copy @FR-ACA-004.5', async () => {
    await open();
    await answer();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const component = table() as unknown as {
      onAction(action: string, quiz: unknown): void;
    };
    element().querySelector<HTMLButtonElement>('[aria-label="Acciones para Fracciones 1"]')?.click();
    await settle();
    const entry = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (i) => i.textContent?.trim() === 'Copiar',
    );
    expect(entry).toBeDefined();
    component.onAction('copy', item(1));
    await settle();
    for (const request of http.match((r) => r.url === '/api/v1/courses')) request.flush(courses);
    await settle();

    const dialog = document.querySelector('app-quiz-copy-dialog') as HTMLElement;
    expect(dialog.querySelector<HTMLInputElement>('input[data-field="copy-title"]')?.value).toBe('Copia de Fracciones 1');
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    const post = http.expectOne({ url: `${LIST}/q1/copy`, method: 'POST' });
    expect(post.request.body).toEqual({ title: 'Copia de Fracciones 1', courseId: 'c1' });
    post.flush({ id: 'z1' });
    await settle();

    expect(toast.showSuccess).toHaveBeenCalledWith('Quiz copiado');
    expect(navigate).toHaveBeenCalledWith(['/quizzes', 'z1']);
    document.querySelectorAll('lib-modal').forEach((m) => m.remove());
  });

  it('shows each quiz’s state and filters by it, in the address @FR-ACA-004.6', async () => {
    await open('/quizzes?state=OPEN');
    const { request } = await answer(page([{ ...item(1), state: 'OPEN' }]));

    expect(request.params.get('state')).toBe('OPEN');
    expect(element().querySelector('[data-testid="quiz-row"]')?.textContent).toContain('Abierto');
    shows('Estado: Abiertos');

    element().querySelector<HTMLButtonElement>('ui-filter-chip button')?.click();
    const again = await answer(page([{ ...item(1), state: 'CLOSED' }, { ...item(2), state: 'SCHEDULED' }]));
    expect(again.request.params.has('state')).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/quizzes');
    shows('Cerrado', 'Programado');
  });

  it('ignores a state the address makes up', async () => {
    await open('/quizzes?state=ARCHIVED');
    const { request } = await answer();
    expect(request.params.has('state')).toBe(false);
  });

  it('filters by and names the published state', async () => {
    await open('/quizzes?state=PUBLISHED');
    const { request } = await answer(page([{ ...item(1), state: 'PUBLISHED' }]));
    expect(request.params.get('state')).toBe('PUBLISHED');
    shows('Publicado');
  });

  it('names the states in English @FR-LOC-001.7', async () => {
    await speakEnglish();
    await open('/quizzes?state=SCHEDULED');
    await answer(page([{ ...item(1), state: 'SCHEDULED' }, { ...item(2), state: 'OPEN' }, { ...item(3), state: 'CLOSED' }]));
    shows('Status: Scheduled', 'Scheduled', 'Open', 'Closed');
    expect(spanishLeft(text(), differing(quizzesEs, quizzesEn))).toEqual([]);
  });
});
