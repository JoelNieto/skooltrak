import { Modal, Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { COURSE_COLORS, SUBJECT_ICONS } from '@/shared';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { assignmentsEn } from '../assignments/i18n/assignments.en';
import { assignmentsEs } from '../assignments/i18n/assignments.es';
import { ASSIGNMENTS_TEXTS } from '../assignments/i18n/assignments.texts';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { ParentContext } from '../parent/parent-context.service';
import { RAW_KEY } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import Course from './course';
import CourseAssignments from './course-assignments';
import CourseCustomizeDialog from './course-customize-dialog';
import CourseFileUploadForm from './course-file-upload-form';
import CourseFiles from './course-files';
import CourseGradeBuckets from './course-grade-buckets';
import { CourseGradesSummaryView } from './course-grades-summary';
import { CourseParticipantsList } from './course-participants';
import CourseRosterDialog from './course-roster-dialog';
import Courses from './courses';
import GradeBucketForm from './grade-buckets-form';
import { courseEn } from './i18n/course.en';
import { courseEs } from './i18n/course.es';
import { COURSE_TEXTS } from './i18n/course.texts';
import { coursesEn } from './i18n/courses.en';
import { coursesEs } from './i18n/courses.es';
import { COURSES_TEXTS } from './i18n/courses.texts';

// Words a school typed are never among ours, so they are English here and can't be taken for Spanish.
// "Mar" is a Spanish weekday and an English month, so the weekdays are asserted where they show instead.
const SPANISH = [
  { ...differing(courseEs, courseEn), schedule: {} },
  differing(coursesEs, coursesEn),
  differing(assignmentsEs.type, assignmentsEn.type),
];

const C = '/api/v1/courses/c1';
const LIST = '/api/v1/courses';
const HOMEROOM = '/api/v1/courses/homeroom';
const FACETS = '/api/v1/courses/facets';
const PARTICIPANTS = `${C}/participants`;
const WORK = `${C}/work`;
const GRADES = `${C}/grades-summary`;
const ROSTER = `${C}/roster`;
const CANDIDATES = `${ROSTER}/candidates`;
const BUCKETS = '/api/v1/grade-buckets/by-course/c1';
const FILES = '/api/v1/files/for-course';
const CHANNELS = '/api/v1/communication/channels';
const DATES = '/api/v1/assignments/dates/by-course';

const meta = (total: number) => ({ total, page: 1, pageSize: 12, totalPages: 1 });
const course = (kind: string, over: object = {}) => ({
  id: 'c1',
  name: 'Art 7',
  code: 'ART-7',
  color: 'TEAL',
  subject: { name: 'Art', area: 'Humanities' },
  teacher: { id: 't1', user: { id: 'u1', firstName: 'Olga', lastName: 'Ruiz' } },
  studyPlan: { name: 'Plan 7' },
  canCustomize: kind === 'STAFF',
  viewer: { kind, student: kind === 'STAFF' ? null : { id: 's1', firstName: 'Ana' } },
  classGroup: kind === 'STAFF' ? null : { id: 'g1', name: '7A' },
  schedule:
    kind === 'STAFF'
      ? null
      : { days: 'Lun, Mié', place: 'Room 7', times: '7:00–7:45', weekdays: ['MONDAY', 'WEDNESDAY'], everyDay: false, online: false },
  ...over,
});
const participants = (students = 1) => ({
  teachers: [
    { id: 't1', name: 'Olga Ruiz', initials: 'OR', color: null, roles: ['TEACHER'] },
    { id: 't2', name: 'Hugo Paz', initials: 'HP', color: null, roles: ['HOMEROOM'] },
  ],
  students: Array.from({ length: students }, (_, i) => ({ id: `s${i + 1}`, name: `Ana ${i}`, initials: 'AN' })),
  count: students + 2,
});
const item = (id: string, status: string, type: string, dueAt: string) => ({
  assignmentId: id,
  key: `ART-${id}`,
  title: `Sketch ${id}`,
  type,
  dueAt,
  status,
  score: status === 'CALIFICADA' ? 4.5 : null,
});
const work = (pending = 2) => ({
  timezone: 'America/Panama',
  pending,
  upcoming: [item('1', 'PENDIENTE', 'HOMEWORK', '2027-03-01T15:00:00Z'), item('2', 'ENTREGADO', 'EXAM', '2027-03-02T15:00:00Z')],
  past: [
    item('3', 'VENCIDA', 'QUIZ', '2026-12-01T15:00:00Z'),
    item('4', 'CALIFICADA', 'PROJECT', '2026-11-01T15:00:00Z'),
    item('5', 'EXENTA', 'PAPER', '2026-10-01T15:00:00Z'),
    item('6', 'PRESENCIAL', 'NEW', '2026-09-01T15:00:00Z'),
  ],
});
const grades = (over: object = {}) => ({
  periods: [{ id: 'p1', name: 'T-1' }],
  periodId: 'p1',
  scale: { maximum: 5, minimumApproval: 3 },
  average: 4.5,
  band: 'AL_DIA',
  buckets: [
    { id: 'b1', name: 'Work', weight: 50, average: 4.5 },
    { id: 'b2', name: 'Tests', weight: 50, average: null },
  ],
  grades: [{ id: 'g1', title: 'Lab', bucket: 'Work', date: '2026-12-01T12:00:00Z', comment: 'Fine', score: null, excused: true }],
  ...over,
});
const channel = (id: string, over: object = {}) => ({
  id,
  scope: 'COURSE',
  courseId: 'c1',
  assignmentId: null,
  closesAt: null,
  name: `News ${id}`,
  studentsCanReply: false,
  parentsCanReply: false,
  replyVisibility: 'PRIVATE',
  archived: false,
  unread: 1,
  toAnswer: 2,
  lastPostAt: null,
  lastPostPreview: null,
  ...over,
});
const channels = [
  channel('a'),
  channel('b', { studentsCanReply: true, replyVisibility: 'PUBLIC', unread: 2 }),
  channel('c', { studentsCanReply: true }),
  channel('d', { scope: 'ASSIGNMENT', assignmentId: 'x1', closesAt: '2027-02-01T12:00:00Z' }),
  channel('e', { scope: 'ASSIGNMENT', assignmentId: 'x2', archived: true }),
  channel('f', { scope: 'ASSIGNMENT', assignmentId: 'x3' }),
];
const roster = [
  { student: { id: 's1', name: 'Ana Gil', initials: 'AG', documentId: '8-1', classGroup: null }, source: 'PLAN', excluded: false, addedBy: null },
  { student: { id: 's2', name: 'Beto Gil', initials: 'BG', documentId: '8-2', classGroup: { id: 'g', name: '7A' } }, source: 'MANUAL', excluded: false, addedBy: 'Olga Ruiz' },
  { student: { id: 's3', name: 'Carla Gil', initials: 'CG', documentId: '8-3', classGroup: null }, source: 'PLAN', excluded: true, addedBy: null },
];
const files = (data: object[]) => ({ data, meta: meta(data.length) });
const aFile = (id: string, access: string | null) => ({ id, name: `Guide ${id}`, mimeType: 'application/pdf', size: 2048, updatedAt: '2026-12-01T12:00:00Z', access });
const listRow = { id: 'c1', name: 'Art 7', color: 'TEAL', studyPlan: { name: 'Plan 7' }, subject: { name: 'Art', area: 'Humanities' } };
const section = (students: number) => [
  {
    group: { id: 'g1', name: '7B' },
    courses: [{ id: 'c2', name: 'Math 7', color: 'TEAL', coverUrl: null, icon: null, subject: { name: 'Math', area: null }, teacher: null, students }],
  },
];
const FILTERS = {
  [FACETS]: { areas: [{ key: '__other__', label: 'Otras', count: 1 }], needs: { noTeacher: 1, noStudents: 0, noSchedule: 2 } },
  '/api/v1/study-plans/by-school': [],
  '/api/v1/degrees/by-school': [],
  '/api/v1/subjects': { data: [], meta: meta(0) },
  '/api/v1/teachers': { data: [], meta: meta(0) },
};

describe('A course and the course list in Spanish and English (LOC-001-S16)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const open = vi.fn((_component: unknown, _options: Record<string, unknown>) => ({ closed: of(false) }));
  const kind = signal<'TEACHER' | 'ADMIN' | 'STUDENT' | 'PARENT'>('TEACHER');

  beforeEach(async () => {
    kind.set('TEACHER');
    await Promise.all([
      import('../core/i18n/en'),
      import('./i18n/course.en'),
      import('./i18n/courses.en'),
      import('../assignments/i18n/assignments.en'),
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Modal, useValue: { open } },
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 'u1' }),
            hasPermission: () => true,
            isTeacher: computed(() => kind() === 'TEACHER'),
            isAdmin: computed(() => kind() === 'ADMIN'),
            isStudent: computed(() => kind() === 'STUDENT'),
            isParent: computed(() => kind() === 'PARENT'),
          },
        },
        { provide: Store, useValue: { currentSchoolId: signal('s1'), currentStudentGroupId: signal(null) } },
        { provide: ParentContext, useValue: { selectedChild: signal(null), select: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const i18n = TestBed.inject(I18n);
    await Promise.all([COURSE_TEXTS, COURSES_TEXTS, ASSIGNMENTS_TEXTS].map((area) => i18n.loadArea(area)));
    localStorage.clear();
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    open.mockClear();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(SPANISH.flatMap((spanish) => spanishLeft(screen(), spanish))).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim().startsWith(label),
    ) as HTMLButtonElement;
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
    await serve(fixture, {});
  };
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  async function render(component: Type<unknown>, answers: Record<string, unknown>, props: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(props)) fixture.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }
  /** Reads a screen in Spanish, then switches it to English. */
  async function bothWays(es: string[], en: string[]) {
    shows(...es);
    await switchTo('en');
    shows(...en);
    inEnglish();
  }

  it('names the colors and icons as the shared lists do in Spanish', () => {
    expect(courseEs.color).toEqual(Object.fromEntries(COURSE_COLORS.map((c) => [c.key, c.label])));
    expect(courseEs.icon).toEqual(Object.fromEntries(SUBJECT_ICONS.map((i) => [i.name, i.label])));
  });

  describe('the course page', () => {
    const page = (viewer: string, answers: Record<string, unknown> = {}) =>
      render(
        Course,
        {
          [C]: course(viewer),
          [PARTICIPANTS]: participants(),
          [CHANNELS]: channels,
          [WORK]: work(),
          [GRADES]: grades(),
          [BUCKETS]: [],
          ...answers,
        },
        // A teacher starts on the gradebook, which has its own specs; these open on Ponderación.
        { id: 'c1', ...(viewer === 'STAFF' && { section: 'weights' }) },
      );

    it('reads a teacher’s header and tabs, and names the tab after the course @FR-LOC-001.7', async () => {
      await page('STAFF');
      expect(TestBed.inject(Title).getTitle()).toBe('Art 7 | Skooltrak');
      await bothWays(
        [
          'Inicio', 'Cursos', 'Personalizar', 'Prof.', 'Olga Ruiz', 'Nueva asignación', 'Secciones del curso',
          'Libro de calificaciones', 'Calendario', 'Asistencia', 'Canales', '10 por responder', 'Participantes',
          'Archivos', 'Quizzes', 'Ponderación',
        ],
        [
          'Home', 'Courses', 'Customize', 'Olga Ruiz', 'New assignment', 'Course sections', 'Gradebook', 'Calendar',
          'Attendance', 'Channels', '10 to answer', 'Participants', 'Files', 'Quizzes', 'Weighting',
        ],
      );
      expect(screen()).not.toContain('Prof.');
      expect(TestBed.inject(Title).getTitle()).toBe('Art 7 | Skooltrak');
    });

    it.each(['STUDENT', 'PARENT', 'HOMEROOM'])('reads the family view of a %s @FR-LOC-001.7', async (viewer) => {
      kind.set(viewer === 'HOMEROOM' ? 'TEACHER' : (viewer as 'STUDENT'));
      await page(viewer);
      await bothWays(
        ['Resumen', 'Asignaciones', '2 pendientes', 'Calificaciones', 'Participantes', 'Recursos', 'Próximas entregas', 'Ver todas', 'Docente', 'Vencida', 'Quiz', 'Tarea', 'Entregada', 'Ver todos', 'Promedio del periodo', 'Al día', 'Por categoría', 'Sin notas'].filter((text) => viewer !== 'HOMEROOM' || text !== 'Ver todos'),
        ['Overview', 'Assignments', '2 pending', 'Grades', 'Participants', 'Resources', 'Coming up', 'View all', 'Teacher', 'Overdue', 'Quiz', 'Homework', 'Submitted', 'Period average', 'On track', 'By category', 'No grades'].filter((text) => viewer !== 'HOMEROOM' || text !== 'View all'),
      );
      if (viewer === 'HOMEROOM') shows('Homeroom teacher view: read-only, with published grades.', 'Student');
      else shows('Mon, Wed', 'Room 7');
    });

    it('writes the days of a class that meets every weekday, online @FR-LOC-001.7', async () => {
      kind.set('STUDENT');
      const schedule = { days: 'Todos los días', place: 'Virtual', times: null, weekdays: [], everyDay: true, online: true };
      await page('STUDENT', { [C]: course('STUDENT', { schedule }) });
      await bothWays(['Todos los días', 'Virtual'], ['Every day', 'Online']);
    });

    it('says one pending assignment in the singular', async () => {
      kind.set('STUDENT');
      await page('STUDENT', { [WORK]: work(1) });
      await bothWays(['1 pendiente'], ['1 pending']);
    });

    it('reads the assignments tab, its statuses and kinds', async () => {
      kind.set('STUDENT');
      await page('STUDENT');
      button('Asignaciones').click();
      await serve(fixture, {});
      await bothWays(
        ['Próximas', 'Pasadas', 'Calificada · 4.5', 'Exenta', 'Presencial', 'Pendiente', 'Examen', 'Proyecto', 'Ensayo', 'Asignación'],
        ['Upcoming', 'Past', 'Graded · 4.5', 'Excused', 'In person', 'Pending', 'Exam', 'Project', 'Essay', 'Assignment'],
      );
    });

    it('reads an assignments tab with nothing in it', async () => {
      kind.set('STUDENT');
      await page('STUDENT', { [WORK]: { timezone: 'America/Panama', pending: 0, upcoming: [], past: [] } });
      button('Asignaciones').click();
      await serve(fixture, {});
      await bothWays(['Sin asignaciones', 'Aún no hay asignaciones en este curso.', 'Nada pendiente.'].slice(0, 2), [
        'No assignments',
        'There are no assignments in this course yet.',
      ]);
    });

    it('says the work didn’t load, and asks again', async () => {
      kind.set('STUDENT');
      await page('STUDENT', { [WORK]: new Failure(500, { message: 'x' }) });
      await bothWays(['No se pudieron cargar las asignaciones.', 'Reintentar'], [
        'Couldn’t load the assignments.',
        'Try again',
      ]);
      button('Try again').click();
      await serve(fixture, { [WORK]: work() });
      shows('Coming up');
    });

    it('reads the channels tab of a teacher: kinds and counts', async () => {
      await page('STAFF');
      button('Canales').click();
      await serve(fixture, {});
      await bothWays(
        ['Nuevo canal para este curso', 'Solo anuncios', 'Conversación del curso', 'Preguntas al docente', 'Cierra el 1 feb 2027', 'Preguntas cerradas', 'Preguntas de la asignación', 'Preguntas por asignación', 'Sin publicaciones', 'Archivado', '2 por responder', 'Elige un canal para publicar o responder'],
        ['New channel for this course', 'Announcements only', 'Course conversation', 'Questions for the teacher', 'Closes Feb 1, 2027', 'Questions closed', 'Assignment questions', 'Questions by assignment', 'No posts', 'Archived', '2 to answer', 'Choose a channel to post or reply'],
      );
    });

    it('reads the channels of a student, and offers to ask in the conversation', async () => {
      kind.set('STUDENT');
      // Only a channel's manager is told what is left to answer.
      await page('STUDENT', { [CHANNELS]: channels.map((one) => ({ ...one, toAnswer: 0 })) });
      button('Canales').click();
      await serve(fixture, {});
      await bothWays(
        ['Preguntar en el curso', '2 nuevos', '1 nuevo', 'Elige un canal para leerlo'],
        ['Ask in the course', '2 new', '1 new', 'Choose a channel to read'],
      );
    });

    it('shows a question channel’s assignment with its due dates', async () => {
      const dates = [
        { date: '2027-03-02T12:00:00Z', classGroup: { name: '7B' } },
        { date: '2027-03-01T12:00:00Z', classGroup: { name: '7A' } },
      ];
      fixture = TestBed.createComponent(Course);
      fixture.componentRef.setInput('id', 'c1');
      fixture.componentRef.setInput('canal', 'd');
      await serve(fixture, {
        [BUCKETS]: [],
        [C]: course('STAFF'),
        [PARTICIPANTS]: participants(),
        [CHANNELS]: channels,
        '/api/v1/assignments/x1': { id: 'x1', title: 'Sketch', type: 'HOMEWORK', dates },
      });
      await bothWays(
        ['Tarea · Entregas: 7A 1 mar 2027 · 7B 2 mar 2027', 'Volver a canales', 'Ver asignación'],
        ['Homework · Due: 7A Mar 1, 2027 · 7B Mar 2, 2027', 'Back to channels', 'View assignment'],
      );
    });

    it('reads a course with no channels', async () => {
      await page('STAFF', { [CHANNELS]: [] });
      button('Canales').click();
      await serve(fixture, {});
      await bothWays(
        ['Este curso aún no tiene canales', 'Crea el primero con «Nuevo canal para este curso».'],
        ['This course has no channels yet', 'Create the first one with “New channel for this course”.'],
      );
    });

    it.each([
      [403, 'No tienes acceso a este curso', 'Solo lo ven sus estudiantes, sus familias y su personal.', 'You don’t have access to this course', 'Only its students, their families and its staff can see it.'],
      [500, 'No se pudo cargar el curso', 'Inténtalo de nuevo más tarde.', 'Couldn’t load the course', 'Try again later.'],
    ])('reads a course that answers %i', async (status, es, esText, en, enText) => {
      await render(Course, { [C]: new Failure(status, { message: 'x' }) }, { id: 'c1' });
      await bothWays([es, esText, 'Volver a Mis cursos'], [en, enText, 'Back to My courses']);
    });

    it('reads a course that isn’t there', async () => {
      await render(Course, { [C]: null }, { id: 'c1' });
      await bothWays(['No se encontró el curso'], ['Course not found']);
    });

    it('titles its dialogs in the language on screen, also after a switch', async () => {
      await page('STAFF');
      button('Nueva asignación').click();
      button('Personalizar').click();
      const titles = open.mock.calls.map(([, options]) => options['title'] as () => string);
      expect(titles.map((title) => title())).toEqual(['Nueva asignación', 'Personalizar curso']);
      await switchTo('en');
      expect(titles.map((title) => title())).toEqual(['New assignment', 'Customize course']);
      button('Participants').click();
      await serve(fixture, {});
      button('Manage students').click();
      expect((open.mock.calls[2][1]['title'] as () => string)()).toBe('Course students');
    });

    it('says the participants didn’t load, and asks again', async () => {
      await page('STAFF', { [PARTICIPANTS]: new Failure(500, { message: 'x' }) });
      button('Participantes').click();
      await serve(fixture, {});
      await bothWays(['No se pudieron cargar los participantes.'], ['Couldn’t load the participants.']);
      button('Try again').click();
      await serve(fixture, { [PARTICIPANTS]: participants() });
      shows('Homeroom teacher', 'Olga Ruiz');
    });
  });

  describe('participants', () => {
    it('reads the roles, the search and its empty answers', async () => {
      await render(CourseParticipantsList, {}, { data: participants(2) });
      await bothWays(
        ['Buscar por nombre', 'Buscar participante', 'Docentes', 'Docente consejero', 'Estudiantes'],
        ['Search by name', 'Search participants', 'Teachers', 'Homeroom teacher', 'Students'],
      );
      const search = element().querySelector('input') as HTMLInputElement;
      type(search, 'zzz');
      await serve(fixture, {});
      shows('No teachers match.', 'No students match your search.');
      await switchTo('es');
      expect(search.value).toBe('zzz');
      shows('Ningún docente coincide.', 'Ningún estudiante coincide con la búsqueda.');
    });

    it('reads a course with nobody', async () => {
      await render(CourseParticipantsList, {}, { data: { teachers: [], students: [], count: 0 } });
      await bothWays(
        ['Sin participantes', 'Este curso aún no tiene participantes.'],
        ['No participants', 'This course has no participants yet.'],
      );
    });
  });

  describe('grades', () => {
    it('reads the published grades', async () => {
      await render(CourseGradesSummaryView, { [GRADES]: grades() }, { courseId: 'c1' });
      await bothWays(
        ['Periodo', 'Nota mínima 3.0', 'Calificaciones publicadas', 'Calificación', 'Categoría', 'Fecha', 'Comentario', 'Nota', 'Exenta', 'Work: 4.5 de 5'],
        ['Period', 'Passing grade 3.0', 'Published grades', 'Grade', 'Category', 'Date', 'Comment', 'Score', 'Excused', 'Work: 4.5 out of 5'],
      );
    });

    it('reads an empty period without a scale', async () => {
      await render(CourseGradesSummaryView, { [GRADES]: grades({ scale: null, buckets: [], grades: [] }) }, { courseId: 'c1' });
      await bothWays(
        ['Escala de notas no configurada', 'El curso aún no tiene categorías de calificación.', 'Aún no hay calificaciones publicadas en este periodo.'],
        ['Grading scale not set up', 'The course has no grade categories yet.', 'No grades published for this period yet.'],
      );
    });

    it('says they didn’t load, and asks again', async () => {
      await render(CourseGradesSummaryView, { [GRADES]: new Failure(500) }, { courseId: 'c1' });
      await bothWays(['No se pudieron cargar las calificaciones.'], ['Couldn’t load the grades.']);
      button('Try again').click();
      await serve(fixture, { [GRADES]: grades() });
      shows('Published grades');
    });
  });

  describe('the calendar', () => {
    it('reads it, and says when it didn’t load', async () => {
      await render(CourseAssignments, { [DATES]: new Failure(500) }, { courseId: 'c1' });
      await bothWays(['Calendario del curso', 'No se pudo cargar el calendario.'], ['Course calendar', 'Couldn’t load the calendar.']);
    });
  });

  describe('weighting', () => {
    const buckets = [{ id: 'b1', name: 'Work', weight: '100' }];

    it('reads the list', async () => {
      await render(CourseGradeBuckets, { [BUCKETS]: buckets }, { courseId: 'c1' });
      await bothWays(['Agregar ponderación', 'Nombre', 'Ponderación', 'Acciones', 'Editar'], ['Add weighting', 'Name', 'Weighting', 'Actions', 'Edit']);
    });

    it('says it didn’t load', async () => {
      await render(CourseGradeBuckets, { [BUCKETS]: new Failure(500) }, { courseId: 'c1' });
      await bothWays(['No se pudieron cargar las ponderaciones.'], ['Couldn’t load the weightings.']);
    });

    it('keeps what was typed through a switch, and saves once on a double click', async () => {
      await render(GradeBucketForm, {}, { data: { courseId: 'c1' } });
      const [name, weight] = [...element().querySelectorAll('input')];
      element().querySelector('form')?.dispatchEvent(new Event('submit'));
      expect(toast.showError).toHaveBeenLastCalledWith('Formulario inválido');
      type(name, 'Labs');
      name.dispatchEvent(new Event('blur'));
      type(weight, '20');
      await bothWays(['Nombre', 'Ponderación', 'Cancelar', 'Guardar'], ['Name', 'Weighting', 'Cancel', 'Save']);
      expect([name.value, weight.value]).toEqual(['Labs', '20']);
      expect(http.match(() => true)).toEqual([]);

      const form = element().querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));
      const saved = http.match('/api/v1/grade-buckets');
      expect(saved.length).toBe(1);
      expect(saved[0].request.body).toEqual({ name: 'Labs', weight: 20, courseId: 'c1' });
      saved[0].flush({});
      expect(toast.showSuccess).toHaveBeenCalledWith('Weighting created');
    });

    it('says why a change was refused, or plainly that it failed', async () => {
      await render(GradeBucketForm, {}, { data: { courseId: 'c1', bucket: { id: 'b1', name: 'Work', weight: 10 } } });
      await switchTo('en');
      const form = element().querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit'));
      http.expectOne('/api/v1/grade-buckets').flush({ message: 'You can only grade your own courses' }, { status: 403, statusText: 'x' });
      expect(toast.showError).toHaveBeenLastCalledWith('You can only grade your own courses');
      form.dispatchEvent(new Event('submit'));
      http.expectOne('/api/v1/grade-buckets').flush({ message: 'Internal server error' }, { status: 500, statusText: 'x' });
      expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t update the weighting');
    });
  });

  describe('resources', () => {
    it('reads the files', async () => {
      await render(CourseFiles, { [FILES]: files([aFile('1', 'EDIT'), aFile('2', 'VIEW'), aFile('3', null)]) }, { courseId: 'c1' });
      await bothWays(
        ['Filtrar archivos', 'Buscar por nombre', '3 archivos', 'Subir archivos', 'Nombre', 'Tipo', 'Tamaño', 'Acceso', 'Actualizado', 'Abrir Guide 1', 'Editar', 'Ver'],
        ['Filter files', 'Search by name', '3 files', 'Upload files', 'Name', 'Type', 'Size', 'Access', 'Updated', 'Open Guide 1', 'Edit', 'View'],
      );
      button('Upload files').click();
      expect((open.mock.calls[0][1]['title'] as () => string)()).toBe('Upload file');
    });

    it.each([
      [1, '1 archivo', '1 file'],
      [0, 'Aún no hay archivos en este curso', 'No files in this course yet'],
    ])('reads %i files', async (count, es, en) => {
      await render(CourseFiles, { [FILES]: files(count ? [aFile('1', 'VIEW')] : []) }, { courseId: 'c1' });
      await bothWays([es], [en]);
    });

    it('keeps the file and permission chosen through a switch, and uploads once', async () => {
      await render(CourseFileUploadForm, {}, { data: { courseId: 'c1' } });
      const form = element().querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit'));
      expect(toast.showError).toHaveBeenLastCalledWith('Selecciona un archivo para subir.');
      const input = element().querySelector('input[type=file]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'map.pdf', { type: 'application/pdf' })] });
      input.dispatchEvent(new Event('change'));
      const select = element().querySelector('select') as HTMLSelectElement;
      select.value = 'EDIT';
      select.dispatchEvent(new Event('input'));
      select.dispatchEvent(new Event('change'));
      await serve(fixture, {});
      await bothWays(['Archivo', 'Permiso', 'Solo ver', 'Puede editar', 'Cancelar', 'Subir', 'map.pdf'], ['File', 'Permission', 'Can view', 'Can edit', 'Cancel', 'Upload', 'map.pdf']);
      expect(select.value).toBe('EDIT');

      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));
      const urls = http.match('/api/v1/files/upload-url');
      expect(urls.length).toBe(1);
      urls[0].flush({ message: 'File storage isn’t set up' }, { status: 403, statusText: 'x' });
      expect(toast.showError).toHaveBeenLastCalledWith('File storage isn’t set up');
    });
  });

  describe('the roster', () => {
    const dialog = (answers: Record<string, unknown>) => render(CourseRosterDialog, answers, { data: { courseId: 'c1' } });

    it('reads it, keeping the search through a switch', async () => {
      await dialog({ [ROSTER]: roster, [CANDIDATES]: [{ id: 's9', name: 'Dani Gil', initials: 'DG', documentId: '8-9', classGroup: null }] });
      const search = element().querySelector('input') as HTMLInputElement;
      type(search, 'Dani');
      await serve(fixture, { [CANDIDATES]: [{ id: 's9', name: 'Dani Gil', initials: 'DG', documentId: '8-9', classGroup: null }] });
      await bothWays(
        ['Agregar estudiante', 'Nombre o cédula', 'Buscar estudiante para agregar', 'Resultados', 'Sin grupo', 'Agregar', 'Estudiantes del curso', 'Plan de estudio', 'Agregado', 'agregado por Olga Ruiz', 'Excluido', 'Restaurar', 'Quitar a Ana Gil', 'Quitar', 'Listo'],
        ['Add a student', 'Name or ID number', 'Search for a student to add', 'Results', 'No group', 'Add', 'Course students', 'Study plan', 'Added', 'added by Olga Ruiz', 'Excluded', 'Restore', 'Remove Ana Gil', 'Remove', 'Done'],
      );
      expect(search.value).toBe('Dani');
      expect(http.match((request) => request.method !== 'GET')).toEqual([]);

      button('Add').click();
      button('Add').click();
      const added = http.match((request) => request.method === 'POST');
      expect(added.length).toBe(1);
      added[0].flush({});
      await serve(fixture, { [ROSTER]: roster, [CANDIDATES]: [] });
      expect(toast.showSuccess).toHaveBeenCalledWith('Dani Gil is in the course');
      shows('No students in the school match, or they’re already in the course.');
      button('Remove').click();
      http.expectOne((request) => request.method === 'DELETE').flush(null, { status: 500, statusText: 'x' });
      await serve(fixture, {});
      expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t update the list');
    });

    it.each([
      [[], 'Sin estudiantes', 'No students'],
      [new Failure(500), 'No se pudo cargar la lista.', 'Couldn’t load the list.'],
    ])('reads the empty and failed list (%#)', async (answer, es, en) => {
      await dialog({ [ROSTER]: answer });
      await bothWays([es], [en]);
    });
  });

  describe('personalize', () => {
    const data = { courseId: 'c1', color: 'TEAL', icon: null, subjectIcon: 'atom', coverUrl: null };

    it('reads the dialog, and saves a color once', async () => {
      await render(CourseCustomizeDialog, {}, { data });
      await bothWays(
        ['Color', 'Verde azulado', 'Se ve en las tarjetas del curso', 'Portada', 'Tipo de portada', 'Ícono', 'Foto', 'Átomo', 'Ícono de la materia.', 'Listo'],
        ['Color', 'Teal', 'It shows on the course cards', 'Cover', 'Cover type', 'Icon', 'Photo', 'Atom', 'The subject’s icon.', 'Done'],
      );
      const rose = element().querySelector('input[value=ROSE]') as HTMLInputElement;
      rose.dispatchEvent(new Event('change'));
      rose.dispatchEvent(new Event('change'));
      const saved = http.match(`${C}/appearance`);
      expect(saved.length).toBe(1);
      saved[0].flush(null, { status: 500, statusText: 'x' });
      await serve(fixture, {});
      expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t change the color');
    });

    it('keeps the photo tab and its refusal through a switch', async () => {
      await render(CourseCustomizeDialog, {}, { data: { ...data, coverUrl: 'https://cdn.test/a.png' } });
      const input = element().querySelector('input[type=file]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.txt', { type: 'text/plain' })] });
      input.dispatchEvent(new Event('change'));
      await serve(fixture, {});
      await bothWays(
        ['JPEG, PNG o WebP, hasta 2 MB.', 'Cambiar foto', 'Subir foto de portada', 'Quitar foto', 'La portada debe ser una imagen'],
        ['JPEG, PNG or WebP, up to 2 MB.', 'Change photo', 'Upload cover photo', 'Remove photo', 'The cover must be a JPEG, PNG or WebP image'],
      );
    });
  });

  describe('the course list', () => {
    const list = (answers: Record<string, unknown>) =>
      render(Courses, { [LIST]: { data: [listRow], meta: meta(1) }, [HOMEROOM]: [], ...FILTERS, ...answers });

    it('reads it with its filters', async () => {
      await list({});
      await bothWays(
        ['Inicio', 'Cursos', 'Filtrar cursos', 'Buscar por nombre o código', '1 curso', 'Sin docente asignado', 'Filtrar por área', 'Todas', 'Otras', 'Otras, 1 curso', 'Todas, 1 curso'],
        ['Home', 'Courses', 'Filter courses', 'Search by name or code', '1 course', 'No teacher assigned', 'Filter by area', 'All', 'Other', 'Other, 1 course', 'All, 1 course'],
      );
    });

    it.each([
      [1, 'Olga · 1 estudiante', 'No teacher assigned · 1 student'],
      [3, '3 estudiantes', '3 students'],
    ])('reads a homeroom section with %i students', async (students, es, en) => {
      await list({ [HOMEROOM]: section(students) });
      await bothWays(
        [es.replace('Olga', 'Sin docente asignado'), 'Cursos de 7B', 'Eres docente consejero de este grupo', 'Solo lectura'],
        [en, '7B courses', 'You’re this group’s homeroom teacher', 'Read-only'],
      );
    });

    it('says a homeroom section didn’t load, and asks again', async () => {
      await list({ [HOMEROOM]: new Failure(500) });
      await bothWays(['No se pudieron cargar los cursos de tu grupo.', 'Reintentar'], ['Couldn’t load your group’s courses.', 'Try again']);
      button('Try again').click();
      await serve(fixture, { [HOMEROOM]: section(2) });
      shows('7B courses');
    });

    it('says the list didn’t load, and asks again', async () => {
      await list({ [LIST]: new Failure(500) });
      await bothWays(['Error al cargar cursos', 'Reintentar'], ['Couldn’t load the courses', 'Try again']);
      button('Try again').click();
      await serve(fixture, { [LIST]: { data: [listRow], meta: meta(1) } });
      shows('Art 7');
    });

    it('reads an empty list', async () => {
      await list({ [LIST]: { data: [], meta: meta(0) } });
      await bothWays(['No se encontraron cursos', 'Aún no hay cursos para mostrar.'], ['No courses found', 'There are no courses to show yet.']);
    });

    it('keeps the search and the area chosen through a switch', async () => {
      await list({});
      const search = element().querySelector('input') as HTMLInputElement;
      type(search, 'Art');
      button('Otras').click();
      await serve(fixture, { [LIST]: { data: [listRow], meta: meta(1) }, ...FILTERS });
      const pressed = () => element().querySelector('[aria-pressed=true]')?.getAttribute('aria-label');
      expect(pressed()).toBe('Otras, 1 curso');
      await switchTo('en');
      expect(search.value).toBe('Art');
      expect(pressed()).toBe('Other, 1 course');
    });

    it('reads the skeleton’s screen while the list loads', async () => {
      fixture = TestBed.createComponent(Courses);
      fixture.detectChanges();
      await switchTo('en');
      fixture.detectChanges();
      shows('Courses', 'Filter courses');
      inEnglish();
    });
  });
});
