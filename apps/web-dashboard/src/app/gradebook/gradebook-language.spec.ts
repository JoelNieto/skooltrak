import { Confirmation, Modal, Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom, Observable, of } from 'rxjs';
import { vi } from 'vitest';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import Grade from '../grades/grade';
import GradesForm from '../grades/grades-form';
import StudentGradeForm from '../grades/student-grade-form';
import { RAW_KEY } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import GradebookGrid from './gradebook-grid';
import GradebookPage from './gradebook-page';
import { gradebookEn } from './i18n/gradebook.en';
import { gradebookEs } from './i18n/gradebook.es';
import { GRADEBOOK_TEXTS } from './i18n/gradebook.texts';
import PublishDialog from './publish-dialog';
import ReasonDialog from './reason-dialog';
import { UnsavedChanges, unsavedChangesGuard } from './unsaved-changes';

const COURSES = '/api/v1/gradebook/courses';
const BOOK = '/api/v1/gradebook/c1';
const CELLS = '/api/v1/gradebook/c1/cells';
const PUBLISH = '/api/v1/gradebook/c1/publish';
const HISTORY = '/api/v1/gradebook/cells/sg1/history';
const GRADE = '/api/v1/grades/g1/with-course';
const BUCKETS = '/api/v1/grade-buckets/by-course/c1';
const ASSIGNMENTS = '/api/v1/gradebook/c1/assignments';
const SPANISH = differing(gradebookEs, gradebookEn);

const cell = (gradeId: string, score: number | null, over: object = {}) => ({
  gradeId,
  studentGradeId: score === null ? null : 'sg1',
  score,
  excused: false,
  comment: null,
  updatedAt: score === null ? null : '2026-12-01T00:00:00.000Z',
  ...over,
});
const column = (id: string, title: string, published: boolean) => ({
  id,
  title,
  date: '2026-12-10T12:00:00.000Z',
  published,
  publishedAt: null,
  assignment: id === 'g1' ? { id: 'a1', title: 'Essay' } : null,
  quiz: id === 'g2' ? { id: 'q1', title: 'Check' } : null,
});
const student = (id: string, name: string) => ({
  id,
  firstName: name,
  name,
  documentId: `8-${id}`,
  initials: name[0],
  color: null,
});
const period = (state: string, over: object = {}) => ({
  id: 'p1',
  name: 'T-1',
  startDate: '2026-09-01T00:00:00.000Z',
  endDate: '2026-12-20T00:00:00.000Z',
  state,
  gradeDeadline: '2026-12-25',
  closedAt: state === 'CLOSED' ? '2026-12-26T12:00:00.000Z' : null,
  ...over,
});
const book = (over: Record<string, unknown> = {}) => ({
  course: { id: 'c1', name: 'Math 7' },
  metric: { minimum: 1, maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
  periods: [period('OPEN')],
  periodId: 'p1',
  canEdit: true,
  classGroups: [
    { id: 'gr1', name: '7A', studentCount: 3 },
    { id: null, name: 'Sin grupo', studentCount: 1 },
  ],
  classGroupId: 'gr1',
  buckets: [{ id: 'b1', name: 'Work', weight: 100, columns: [column('g1', 'Lab', true), column('g2', 'Test', false)] }],
  rows: [
    { student: student('s1', 'Ana'), cells: [cell('g1', 4.8), cell('g2', null, { excused: true })], average: 4.8, status: 'ON_TRACK' },
    { student: student('s2', 'Beto'), cells: [cell('g1', 2), cell('g2', null)], average: 2, status: 'AT_RISK' },
    { student: student('s3', 'Carla'), cells: [cell('g1', 3.1), cell('g2', 3.1)], average: 3.1, status: 'WATCH' },
    { student: student('s4', 'Dani'), cells: [cell('g1', null), cell('g2', null)], average: null, status: null },
  ],
  footer: { columns: [], average: 3.3 },
  includesDrafts: true,
  ...over,
});
const history = {
  revisions: [
    { id: 'r1', previousScore: null, score: null, excused: true, reason: 'Doctor', changedBy: null, createdAt: '2026-12-01T15:00:00.000Z' },
  ],
};

describe('The gradebook and a grade in Spanish and English (LOC-001-S15)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn((_options: unknown) => of(false));
  let dialogAnswer: unknown = false;
  const open = vi.fn((_component: unknown, _options: Record<string, unknown>) => ({ closed: of(dialogAnswer) }));

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/gradebook.en')]);
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        { provide: Modal, useValue: { open } },
        { provide: Auth, useValue: { hasPermission: () => true } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(GRADEBOOK_TEXTS);
    localStorage.clear();
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    confirm.mockClear();
    open.mockClear();
    dialogAnswer = false;
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === label,
    ) as HTMLButtonElement;
  const inputs = () => [...element().querySelectorAll<HTMLInputElement>('input.gradebook-cell')];
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const settle = (answers: Record<string, unknown> = {}) => serve(fixture, answers);
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
  };
  async function render(component: Type<unknown>, answers: Record<string, unknown>, props: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(props)) fixture.componentRef.setInput(name, value);
    await settle(answers);
  }
  const grid = (over: Record<string, unknown> = {}) => render(GradebookGrid, { [BOOK]: book(over) }, { courseId: 'c1' });

  describe('the grid', () => {
    it.each([
      [
        'es',
        [
          'Periodo', 'T-1 · Abierto', 'Puedes calificar hasta el 25 de diciembre', 'Grupo', 'Sin grupo (1)',
          'Buscar estudiante por nombre o cédula', 'Exportar CSV', 'Nueva calificación',
          'Escala 1–5 · nota mínima 3 · escribe EX para exentar · Tab pasa al siguiente estudiante',
          'Descartar', 'Guardar borrador', 'Publicar calificaciones', 'Estudiante', 'Promedio', 'Incluye borradores',
          'Estado', 'Ver la asignación Essay', 'Asignación: Essay', 'Ver el quiz Check', 'Borrador', 'Al día',
          'En riesgo', 'Atención', 'Sin notas', 'Promedio del grupo',
        ],
      ],
      [
        'en',
        [
          'Period', 'T-1 · Open', 'You can grade until December 25', 'Group', 'No group (1)',
          'Search students by name or ID number', 'Export CSV', 'New grade',
          'Scale 1–5 · passing grade 3 · type EX to excuse · Tab moves to the next student',
          'Discard', 'Save draft', 'Publish grades', 'Student', 'Average', 'Includes drafts', 'Status',
          'See the assignment Essay', 'Assignment: Essay', 'See the quiz Check', 'Draft', 'On track', 'At risk',
          'Watch', 'No grades', 'Group average',
        ],
      ],
    ] as const)('reads the gradebook (%s)', async (language, texts) => {
      await switchTo(language);
      await grid();
      shows(...texts, 'Ana', 'Lab', 'Work');
      if (language === 'en') inEnglish();
    });

    it.each([
      [{ periods: [period('IN_REVIEW')], canEdit: false }, 'Periodo en revisión: solo la administración puede modificar calificaciones', 'Period in review: only the administration can change grades'],
      [{ periods: [period('CLOSED')], canEdit: false }, 'Periodo cerrado el 26 de diciembre', 'Period closed on December 26'],
      [{ metric: null }, 'Escala de notas no configurada. Las notas no se pueden editar', 'The grading scale isn’t set up. Grades can’t be edited'],
      [{ rows: [], buckets: [] }, 'No hay estudiantes en este curso', 'There are no students in this course'],
      [{ rows: [], buckets: [], periods: [], periodId: null }, 'No hay periodos en el año escolar', 'There are no periods in the school year'],
      [{ buckets: [], rows: [{ student: student('s1', 'Ana'), cells: [], average: null, status: null }] }, 'Aún no hay calificaciones en este periodo', 'No grades in this period yet'],
    ])('reads each state in both languages (%#)', async (over, es, en) => {
      await grid(over);
      shows(es);
      await switchTo('en');
      await settle();
      shows(en);
      inEnglish();
    });

    it('keeps the typed values, the focus and the draft across a switch, and only reads once', async () => {
      await grid();
      document.body.appendChild(element());
      const [, , beto] = inputs();
      beto.focus();
      type(beto, '4,5');
      type(inputs()[3], '9');
      await settle();
      shows('1 valor inválido', 'Entre 1 y 5');

      await switchTo('en');
      await settle();

      expect(inputs()[2]).toBe(beto);
      expect(beto.value).toBe('4,5');
      expect(inputs()[3].value).toBe('9');
      expect(document.activeElement).toBe(beto);
      shows('1 invalid value', 'Between 1 and 5');
      inEnglish();
      http.expectNone((r) => r.url.startsWith('/api/v1/gradebook'));
      element().remove();
    });

    it('counts one and many', async () => {
      await switchTo('en');
      await grid();
      type(inputs()[2], '4');
      await settle();
      shows('1 unsaved change');
      type(inputs()[3], 'abc');
      type(inputs()[5], '2.25');
      await settle();
      shows('2 invalid values', 'Enter a number', 'One decimal at most');
      type(inputs()[3], '3');
      type(inputs()[5], '3.5');
      await settle();
      shows('3 unsaved changes');
      inEnglish();
    });

    it('saves once on a double click', async () => {
      await grid();
      type(inputs()[3], '4');
      await settle();

      button('Guardar borrador').click();
      button('Guardar borrador').click();

      expect(http.match(CELLS)).toHaveLength(1);
    });

    it('publishes once on a double click', async () => {
      await grid();
      dialogAnswer = ['g2'];
      button('Publicar calificaciones').click();
      button('Publicar calificaciones').click();
      await new Promise((resolve) => setTimeout(resolve));

      expect(http.match(PUBLISH)).toHaveLength(1);
    });

    const saveRefused = async (status: number, body: object | null) => {
      await grid();
      type(inputs()[3], '4');
      await settle();
      button('Guardar borrador').click();
      await settle({ [CELLS]: new Failure(status, body), [BOOK]: book() });
    };

    it('says another person changed the grades on a 409 with cells', async () => {
      await saveRefused(409, { message: 'x', cells: [{ gradeId: 'g2', studentId: 's2', updatedAt: null }] });
      shows('Otra persona cambió estas notas');
      expect(element().querySelector('.gradebook-cell-conflict')).not.toBeNull();
      await switchTo('en');
      await settle();
      shows('Someone else changed these grades');
      inEnglish();
      expect(inputs()[3].value).toBe('4');
    });

    it.each([
      ['es', 'El periodo T-1 está cerrado. Tus cambios siguen aquí.', 'Guardar borrador'],
      ['en', 'The period T-1 is closed. Your changes are still here.', 'Save draft'],
    ] as const)('gives a 409 without cells its own reason and keeps the values (%s)', async (language, line, label) => {
      await switchTo(language);
      await grid();
      type(inputs()[3], '4');
      await settle();
      button(label).click();
      const message = language === 'es' ? 'El periodo T-1 está cerrado' : 'The period T-1 is closed';
      await settle({ [CELLS]: new Failure(409, { message }) });

      shows(line);
      expect(screen()).not.toMatch(/Otra persona|Someone else/);
      expect(inputs()[3].value).toBe('4');
    });

    it('says a grade was published while typing, in the language on screen, and keeps the values', async () => {
      await switchTo('en');
      await grid();
      type(inputs()[3], '4');
      await settle();
      button('Save draft').click();
      const message = 'Give the reason for the change';
      await settle({
        [CELLS]: new Failure(400, { message, cells: [{ gradeId: 'g2', studentId: 's2', reason: message }] }),
        [BOOK]: book(),
      });

      shows(
        'A grade was published while you were typing. Save again and give the reason for the change. Your changes are still here.',
      );
      expect(inputs()[3].value).toBe('4');
      inEnglish();
      await switchTo('es');
      await settle();
      shows('Se publicó una calificación mientras escribías. Guarda de nuevo e indica el motivo del cambio.');
    });

    it('writes the refused cells’ reasons, and plain words after a switch or for a failure', async () => {
      await saveRefused(400, { message: 'Hay valores inválidos', cells: [{ reason: 'Entre 1 y 5' }, { reason: 'Entre 1 y 5' }] });
      shows('Hay valores inválidos: Entre 1 y 5. Tus cambios siguen aquí.');
      await switchTo('en');
      await settle();
      shows('Couldn’t save. Your changes are still here.');
      inEnglish();

      button('Save draft').click();
      await settle({ [CELLS]: new Failure(500, { message: 'Internal server error' }) });
      shows('Couldn’t save.');
      expect(screen()).not.toContain('Internal server error');
    });

    it.each([
      ['es', 403, 'No tienes acceso a este libro de calificaciones', 'API reason'],
      ['es', 404, 'No se pudo cargar el libro de calificaciones', 'API reason'],
      ['es', 500, 'No se pudo cargar el libro de calificaciones', 'Revisa tu conexión e inténtalo de nuevo.'],
      ['en', 403, 'You don’t have access to this gradebook', 'API reason'],
      ['en', 500, 'Couldn’t load the gradebook', 'Check your connection and try again.'],
    ] as const)('reads a failed load (%s, %i)', async (language, status, title, description) => {
      await switchTo(language);
      await render(GradebookGrid, { [BOOK]: new Failure(status, { message: 'API reason' }) }, { courseId: 'c1' });
      shows(title, description, language === 'es' ? 'Reintentar' : 'Try again');
      expect(screen()).not.toContain('Http failure');
      if (language === 'en') inEnglish();
    });

    it('keeps the grid when asking again fails', async () => {
      await grid();
      type(inputs()[3], '4');
      await settle();
      (fixture.componentInstance as GradebookGrid).gradebook.reload();
      await settle({ [BOOK]: new Failure(500) });

      expect(inputs()[3].value).toBe('4');
      shows('Lab', 'No se pudo cargar el libro de calificaciones', 'Reintentar');
    });

    it('reads the cell panel and its history in both languages', async () => {
      await grid();
      inputs()[0].dispatchEvent(new Event('focus'));
      await settle({ [HISTORY]: history });
      shows('Cerrar detalle', 'Excelencia', 'Publicada', 'Comentario', 'Historial de cambios', 'Sin nota → Exenta', 'Usuario eliminado');
      type(inputs()[0], '2');
      await switchTo('en');
      await settle();
      shows('Close details', 'Below the passing grade', 'Published', 'Comment', 'Reason for this change', 'Change history', 'No grade → Excused', 'Deleted user', 'Doctor');
      inEnglish();
    });

    it('offers to retry a history that failed', async () => {
      await switchTo('en');
      await grid();
      inputs()[0].dispatchEvent(new Event('focus'));
      await settle({ [HISTORY]: new Failure(500, { message: 'Internal server error' }) });
      shows('Couldn’t load the history.', 'Try again');
      inEnglish();
    });

    it('opens its dialogs with titles that follow the language', async () => {
      await grid();
      button('Nueva calificación').click();
      const title = open.mock.calls[0][1]['title'] as () => string;
      expect(title()).toBe('Nueva calificación');
      await switchTo('en');
      expect(title()).toBe('New grade');
    });
  });

  describe('the page', () => {
    const page = (answer: unknown) => render(GradebookPage, { [COURSES]: answer });

    it.each([
      ['es', ['Inicio', 'Libro de calificaciones', 'Notas de tus cursos por periodo y grupo.', 'Elige un curso', 'Tus cursos']],
      ['en', ['Home', 'Gradebook', 'Your courses’ grades by period and group.', 'Choose a course', 'Your courses']],
    ] as const)('asks which course to grade (%s)', async (language, texts) => {
      await switchTo(language);
      await page({ courses: [{ id: 'c1', name: 'Math 7', lastGradedAt: null }] });
      shows(...texts, 'Math 7');
      if (language === 'en') inEnglish();
    });

    it.each([
      [{ courses: [] }, 'No tienes cursos asignados', 'You don’t have any courses'],
      [new Failure(500, { message: 'x' }), 'No se pudieron cargar tus cursos', 'Couldn’t load your courses'],
      [new Failure(403, { message: 'API reason' }), 'API reason', 'Check your connection and try again.'],
    ])('reads the empty and failed states (%#)', async (answer, es, en) => {
      await page(answer);
      shows(es);
      await switchTo('en');
      await settle();
      shows(en);
      inEnglish();
    });
  });

  describe('dialogs', () => {
    it.each([
      [1, 'Publicar 1 calificación', 'Publish 1 grade'],
      [2, 'Publicar 2 calificaciones', 'Publish 2 grades'],
    ])('publishing %i', async (count, es, en) => {
      const columns = Array.from({ length: count }, (_, i) => ({ id: `g${i}`, title: 'Lab', date: '2026-12-10', changed: true }));
      await render(PublishDialog, {}, { data: { columns } });
      shows(es, 'Borradores de este periodo', 'Cancelar');
      await switchTo('en');
      await settle();
      shows(en, 'Drafts in this period', 'Cancel');
      inEnglish();
    });

    it.each([
      [1, 'Cambias 1 nota publicada.', 'You’re changing 1 published grade.'],
      [3, 'Cambias 3 notas publicadas.', 'You’re changing 3 published grades.'],
    ])('the reason for %i, keeping what was typed', async (count, es, en) => {
      await render(ReasonDialog, {}, { data: { count } });
      const area = element().querySelector('textarea') as HTMLTextAreaElement;
      type(area as unknown as HTMLInputElement, 'ab');
      area.dispatchEvent(new Event('blur'));
      await settle();
      shows(es, 'Indica el motivo del cambio', 'Guardar cambios');
      await switchTo('en');
      await settle();
      shows(en, 'Give the reason for the change', 'Save changes');
      expect(area.value).toBe('ab');
      inEnglish();
    });

    it.each([
      ['es', 1, 'Tienes 1 nota sin guardar. Si sales ahora, se quedará como borrador en este navegador.', 'Salir'],
      ['es', 2, 'Tienes 2 notas sin guardar. Si sales ahora, se quedarán como borrador en este navegador.', 'Salir'],
      ['en', 1, 'You have 1 unsaved grade. If you leave now, it stays as a draft in this browser.', 'Leave'],
      ['en', 2, 'You have 2 unsaved grades. If you leave now, they stay as a draft in this browser.', 'Leave'],
    ] as const)('asks before leaving (%s, %i)', async (language, count, message, confirmText) => {
      await switchTo(language);
      TestBed.inject(UnsavedChanges).set('test', count);
      const guard = TestBed.runInInjectionContext(() =>
        (unsavedChangesGuard as unknown as () => Observable<boolean>)(),
      );
      await firstValueFrom(guard);
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message, confirmText }));
      TestBed.inject(UnsavedChanges).clear('test');
    });

    it('reads the new grade form, its errors included', async () => {
      await render(GradesForm, { [BUCKETS]: [{ id: 'b1', name: 'Work' }], [ASSIGNMENTS]: { assignments: [] } }, { data: { courseId: 'c1', periodId: 'p1' } });
      element().querySelector('form')?.dispatchEvent(new Event('submit'));
      element().querySelectorAll('input,select').forEach((field) => field.dispatchEvent(new Event('blur')));
      await settle();
      expect(toast.showError).toHaveBeenLastCalledWith('Por favor, completa todos los campos');
      shows('Asignación', 'Sin asignación', 'Título', 'Título requerido', 'Tipo de calificación requerido', 'Fecha requerida', 'Publicada');
      await switchTo('en');
      await settle();
      shows('Assignment', 'No assignment', 'Title is required', 'Grade category is required', 'Date is required', 'Category', 'Published', 'Save');
      inEnglish();
    });

    it('offers to retry options that can’t be loaded, and creates a grade once', async () => {
      await switchTo('en');
      await render(GradesForm, { [BUCKETS]: new Failure(500), [ASSIGNMENTS]: new Failure(500) }, { data: { courseId: 'c1', periodId: 'p1' } });
      shows('Couldn’t load the course’s options.', 'Try again');
      inEnglish();
      button('Try again').click();
      await settle({ [BUCKETS]: [{ id: 'b1', name: 'Work' }], [ASSIGNMENTS]: { assignments: [] } });

      const [title, date] = [...element().querySelectorAll<HTMLInputElement>('input:not([type=checkbox])')];
      type(title, 'Lab');
      type(date, '2026-12-10');
      const bucket = element().querySelectorAll('select')[1];
      bucket.value = 'b1';
      bucket.dispatchEvent(new Event('input'));
      bucket.dispatchEvent(new Event('change'));
      await settle();
      const form = element().querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));

      const [request, ...more] = http.match('/api/v1/grades');
      expect(more).toHaveLength(0);
      request.flush({ statusCode: 409, message: 'The period T-1 is closed' }, { status: 409, statusText: 'Conflict' });
      expect(toast.showError).toHaveBeenLastCalledWith('The period T-1 is closed');
    });

    it('reads the score form and saves once', async () => {
      await render(StudentGradeForm, {}, { data: { studentGrade: { id: 'sg1', score: 4, comments: '' }, metric: { minimum: 1, maximum: 5 }, published: true } });
      const score = element().querySelector('input') as HTMLInputElement;
      type(score, '9');
      score.dispatchEvent(new Event('blur'));
      await settle();
      shows('Calificación', 'Comentarios', 'Motivo del cambio', 'Valor debe ser menor o igual a 5');
      await switchTo('en');
      await settle();
      shows('Grade', 'Comments', 'Reason for the change', 'The value must be 5 or less');
      expect(score.value).toBe('9');
      inEnglish();

      type(score, '4');
      await settle();
      const form = element().querySelector('form') as HTMLFormElement;
      // A score with a decimal isn't a step of the number input: the browser's own check must not block it.
      expect(form.noValidate).toBe(true);
      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));
      const [request, ...more] = http.match('/api/v1/student-grades');
      expect(more).toHaveLength(0);
      request.flush(null, { status: 500, statusText: 'Error' });
      expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t update the grade');
    });
  });

  describe('a score refused because the grade was published meanwhile', () => {
    it('says so in English, asks for the reason and saves again', async () => {
      await switchTo('en');
      await render(StudentGradeForm, {}, {
        data: { studentGrade: { id: 'sg1', gradeId: 'g1', score: 3, comments: '' }, metric: { minimum: 1, maximum: 5 }, published: false },
      });
      type(element().querySelector('input') as HTMLInputElement, '4');
      await settle();
      const form = element().querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit'));
      http
        .expectOne('/api/v1/student-grades')
        .flush({ message: 'Give the reason for the change' }, { status: 400, statusText: 'Bad Request' });
      await settle({ '/api/v1/grades/g1': { published: true } });

      expect(toast.showError).toHaveBeenLastCalledWith(
        'A grade was published while you were typing. Save again and give the reason for the change.',
      );
      shows('Reason for the change');
      inEnglish();
    });
  });

  describe('a grade', () => {
    const detail = (over: object = {}) => ({
      id: 'g1',
      title: 'Lab',
      published: false,
      quizId: 'q1',
      courseId: 'c1',
      course: { id: 'c1', name: 'Math 7', studyPlan: null },
      bucket: { name: 'Work' },
      studentGrades: [{ id: 'sg1', score: 4, comments: 'Neat', student: { firstName: 'Ana', fatherName: 'Gil' } }],
      ...over,
    });
    async function grade(answer: unknown) {
      fixture = TestBed.createComponent(Grade);
      fixture.componentRef.setInput('id', 'g1');
      const [block] = await fixture.getDeferBlocks();
      await block.render(DeferBlockState.Complete);
      await settle({ [GRADE]: answer });
    }

    it.each([
      ['es', ['Inicio', 'Calificaciones', 'Más acciones', 'Publicar', 'Las notas vienen de un quiz.', 'Ver el quiz', 'Nombre', 'Calificación', 'Comentarios', 'Actualizado', 'Sin grupo']],
      ['en', ['Home', 'Grades', 'More actions', 'Publish', 'These grades come from a quiz.', 'See the quiz', 'Name', 'Grade', 'Comments', 'Updated', 'No group']],
    ] as const)('reads a grade (%s)', async (language, texts) => {
      await switchTo(language);
      await grade(detail());
      shows(...texts, 'Lab', 'Math 7', 'Neat', '4.0');
      if (language === 'en') inEnglish();
    });

    it.each([
      [403, 'No puedes ver esta calificación', 'You can’t view this grade'],
      [404, 'Calificación no encontrada', 'Grade not found'],
      [500, 'No se pudo cargar la calificación', 'Couldn’t load the grade'],
    ])('reads a failed load (%i)', async (status, es, en) => {
      await grade(new Failure(status, { message: 'API reason' }));
      shows(es, status === 500 ? 'Revisa tu conexión e inténtalo de nuevo.' : 'API reason');
      expect(screen()).not.toContain('Http failure');
      await switchTo('en');
      await settle();
      shows(en, 'Check your connection and try again.');
      inEnglish();
    });

    it('publishes once, and says why it was refused', async () => {
      await switchTo('en');
      confirm.mockReturnValueOnce(of(true));
      await grade(detail());
      button('Publish').click();
      button('Publish').click();
      const [request, ...more] = http.match('/api/v1/grades');
      expect(more).toHaveLength(0);
      request.flush({ message: 'The period T-1 is closed' }, { status: 409, statusText: 'Conflict' });
      expect(toast.showError).toHaveBeenCalledWith('The period T-1 is closed');
      expect(confirm).toHaveBeenCalledWith({
        title: 'Publish grade',
        message: 'Do you want to publish this grade? It will show in the grade report.',
      });
    });
  });
});
