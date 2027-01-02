import { Modal } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ATTENDANCE_TEXTS } from './attendance/i18n/attendance.texts';
import Auth from './auth/auth';
import { CommandPalette } from './core/command-palette';
import { I18n, provideI18n } from './core/i18n/i18n';
import { languageInterceptor } from './core/language.interceptor';
import Store from './core/store';
import TeacherHome, { TeacherSlot, TeacherToday } from './teacher-home';
import { teacherHomeEn } from './teacher-home/i18n/teacher-home.en';
import { teacherHomeEs } from './teacher-home/i18n/teacher-home.es';
import { TEACHER_HOME_TEXTS } from './teacher-home/i18n/teacher-home.texts';
import { RAW_KEY } from './testing/language';
import { differing, screenText, spanishLeft } from './testing/screen';
import { Failure, serve } from './testing/serve';

const TODAY = '/api/v1/home/teacher/today';
const SUMMARY = '/api/v1/home/teacher/summary';
const WEEK = '/api/v1/home/teacher/week';
const ATTENTION = '/api/v1/home/teacher/attention';
const ALERTS = '/api/v1/notifications';
const SPANISH = differing(teacherHomeEs, teacherHomeEn);

const slot = (id: string, startTime: string, endTime: string, over: Partial<TeacherSlot> = {}): TeacherSlot => ({
  id,
  startTime,
  endTime,
  recess: false,
  remote: false,
  remoteLink: '',
  location: 'Room 12',
  course: { id: `c-${id}`, name: `Botany ${id}` },
  classGroup: { id: `g-${id}`, name: `Group ${id}` },
  state: 'LATER',
  attendance: null,
  blockLabel: null,
  studentCount: 2,
  ...over,
});

const today = (time: string, slots: TeacherSlot[], over: Partial<TeacherToday> = {}): TeacherToday => ({
  firstName: 'Tom',
  timezone: 'America/Panama',
  date: '2026-12-07',
  time,
  period: { id: 'p', name: 'Term 2', endDate: '2026-12-17' },
  slots,
  day: {
    blocks: [
      { start: '07:00', end: '07:45', kind: 'class', label: 'Bloque 1' },
      { start: '09:15', end: '09:40', kind: 'break', label: 'Recreo' },
      { start: '10:00', end: '11:00', kind: 'class', label: 'Bloque 2' },
    ],
  },
  next: null,
  pendingAttendance: 0,
  ...over,
});

const FIRST = slot('1', '07:00', '07:45', { blockLabel: 'Bloque 1' });
const SECOND = slot('2', '10:00', '11:00', { blockLabel: 'Bloque 2', remote: true, remoteLink: 'https://meet.test' });
const ONE_O_CLOCK = slot('3', '13:00', '14:00', { studentCount: 1 });

const nextClass = (date: string, startTime = '13:00') => ({
  date,
  weekday: 'TUESDAY',
  slot: {
    startTime,
    endTime: '14:00',
    location: 'Lab',
    remote: false,
    remoteLink: '',
    course: { id: 'c-1', name: 'Botany 1' },
    classGroup: { id: 'g-1', name: 'Group 1' },
    blockLabel: null,
  },
});

const summary = (over: object = {}) => ({
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  attendance: { rate: 0.9, lowestGroup: { id: 'g', name: 'Group 1', rate: 0.8 } },
  toReview: {
    submissions: 2,
    assignments: 2,
    oldestSubmittedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    top: { assignmentId: 'a1', title: 'Essay', courseName: 'Botany 1', count: 2 },
  },
  grades: {
    periodId: 'p',
    emptyCells: 3,
    coursesWithEmptyCells: 2,
    unpublished: 4,
    coursesWithUnpublished: 2,
    totalCourses: 3,
    topCourseId: 'c-1',
  },
  periodClose: { name: 'Term 2', endDate: '2026-12-17', daysLeft: 10 },
  average: { value: 4.2, max: 5, studentsBelowPass: 2, coursesWithoutScale: 0 },
  familyMessages: { unanswered: 2, stale: 1 },
  quizzes: {
    answersToGrade: 3,
    quizzesToGrade: 1,
    top: { quizId: 'q', title: 'Check', courseName: 'Botany 1', count: 3 },
    unscheduled: 2,
    unscheduledQuizId: null,
  },
  ...over,
});

const single = summary({
  attendance: { rate: null, lowestGroup: null },
  toReview: { submissions: 1, assignments: 1, oldestSubmittedAt: new Date().toISOString(), top: null },
  grades: {
    periodId: 'p',
    emptyCells: 1,
    coursesWithEmptyCells: 1,
    unpublished: 1,
    coursesWithUnpublished: 1,
    totalCourses: 3,
    topCourseId: null,
  },
  periodClose: { name: 'Term 2', endDate: '2026-12-08', daysLeft: 1 },
  average: { value: null, max: null, studentsBelowPass: 1, coursesWithoutScale: 0 },
  familyMessages: { unanswered: 1, stale: 0 },
  quizzes: {
    answersToGrade: 1,
    quizzesToGrade: 1,
    top: { quizId: 'q', title: 'Check', courseName: 'Botany 1', count: 1 },
    unscheduled: 1,
    unscheduledQuizId: 'q2',
  },
});

const empty = summary({
  toReview: { submissions: 0, assignments: 0, oldestSubmittedAt: null, top: null },
  grades: null,
  periodClose: { name: 'Term 2', endDate: '2026-12-07', daysLeft: 0 },
  average: null,
  familyMessages: { unanswered: 0, stale: 0 },
  quizzes: null,
});

const week = (items: object[] = []) => ({
  timezone: 'America/Panama',
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  items,
});
const item = (type: string, requireSubmission: boolean) => ({
  assignmentId: `a-${type}`,
  title: `Work ${type}`,
  type,
  requireSubmission,
  course: { id: 'c-1', name: 'Botany 1' },
  classGroup: { id: 'g-1', name: 'Group 1' },
  dueAt: '2026-12-10T17:00:00.000Z',
  submitted: 1,
  expected: 2,
});

const attention = (over: object = {}) => ({
  students: [
    {
      id: 's1',
      name: 'Nora Green',
      classGroup: { id: 'g-1', name: 'Group 1' },
      worstAverage: 2,
      reasons: [
        { kind: 'BELOW_PASS', course: null, value: 2 },
        { kind: 'DROP', course: null, value: 0.5 },
        { kind: 'ABSENCES', course: null, value: 1 },
        { kind: 'LATE', course: null, value: 3 },
      ],
    },
  ],
  totalStudents: 3,
  threads: [
    {
      id: 't',
      title: 'Workshop',
      senderName: 'Pat Green',
      lastMessageAt: '2026-12-01T12:00:00.000Z',
      preview: 'Hello',
      unread: true,
      stale: true,
    },
  ],
  ...over,
});
const nobody = attention({ students: [], totalStudents: 0, threads: [] });
const alerts = (list: object[] = [{ id: 'n', message: 'Nora Green got 2.0' }]) => ({
  notifications: list,
  unread: list.length,
});

describe('Teacher home in Spanish and English (LOC-001-S15)', () => {
  let fixture: ComponentFixture<TeacherHome>;
  let http: HttpTestingController;
  const open = vi.fn((_component: unknown, _options: Record<string, unknown>) => ({ closed: of(undefined) }));

  beforeEach(async () => {
    await Promise.all([import('./core/i18n/en'), import('./teacher-home/i18n/teacher-home.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Modal, useValue: { open } },
        { provide: Auth, useValue: { user: signal(null), role: () => 'TEACHER', hasPermission: () => true } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: CommandPalette, useValue: { available: computed(() => true), shortcutLabel: 'K', show: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(TEACHER_HOME_TEXTS);
    await TestBed.inject(I18n).loadArea(ATTENDANCE_TEXTS);
    open.mockClear();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  /** Text as it reads, across elements. */
  const plain = () => (element().textContent ?? '').replace(/\s+/g, ' ');
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen() + plain()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const switchTo = async (language: 'es' | 'en') => {
    await TestBed.inject(I18n).load(language);
    TestBed.inject(I18n).activate(language);
  };
  async function render(answers: Record<string, unknown>) {
    fixture = TestBed.createComponent(TeacherHome);
    await serve(fixture, answers);
  }
  const page = (over: Record<string, unknown> = {}) => ({
    [TODAY]: today('10:30', [FIRST, SECOND]),
    [SUMMARY]: summary(),
    [WEEK]: week([item('HOMEWORK', true), item('PAPER', false)]),
    [ATTENTION]: attention(),
    [ALERTS]: alerts(),
    ...over,
  });

  /** Every text of the day card for one moment, in one language. */
  const DAY_STATES: [string, TeacherToday, string[], string[]][] = [
    [
      'before the first of two classes',
      today('06:30', [FIRST, SECOND]),
      [
        'Estás libre hasta las 7:00 a. m.',
        'Group 1. Bloque 1, de 7:00 a. m. a 7:45 a. m.',
        'Empieza en 30 minutos.',
        'Room 12, 2 estudiantes.',
        '2 clases hoy. Te quedan 2.',
        'Y luego',
        'Ver la clase',
        'Después, Botany 2, Group 2 a las 10:00 a. m.',
        'Bloque 2, clase virtual',
        'No tienes más clases',
      ],
      [
        'You’re free until 7:00 AM',
        'Group 1. Block 1, 7:00 AM to 7:45 AM.',
        'Starts in 30 minutes.',
        'Room 12, 2 students.',
        '2 classes today. 2 left.',
        'After that',
        'See the class',
        'Next, Botany 2, Group 2 at 10:00 AM.',
        'Block 2, online class',
        'No more classes',
      ],
    ],
    [
      'before a single class at one o’clock, without a block',
      today('11:55', [ONE_O_CLOCK]),
      [
        'Estás libre hasta la 1:00 p. m.',
        'Group 3. De 1:00 p. m. a 2:00 p. m.',
        'Empieza en 1 h 5 min.',
        'Room 12, 1 estudiante.',
        '1 clase hoy. Te queda 1.',
        'Después, terminas por hoy.',
      ],
      [
        'You’re free until 1:00 PM',
        'Group 3. 1:00 PM to 2:00 PM.',
        'Starts in 1 h 5 min.',
        'Room 12, 1 student.',
        '1 class today. 1 left.',
        'After this, you’re done for today.',
      ],
    ],
    ['one minute before', today('12:59', [ONE_O_CLOCK]), ['Empieza en 1 minuto.'], ['Starts in 1 minute.']],
    ['two hours before', today('11:00', [ONE_O_CLOCK]), ['Empieza en 2 h.'], ['Starts in 2 h.']],
    [
      'during the second class',
      today('10:30', [FIRST, SECOND]),
      [
        'En clase, termina en 30 minutos',
        'Tomar asistencia',
        'Abrir la clase',
        'Abrir enlace',
        'Clase virtual, 2 estudiantes.',
        '2 clases hoy. Diste 1. Estás en la segunda.',
        '1 sin asistencia:',
        'Tomar asistencia de Group 1',
        'Sin tomar',
        'Terminas por hoy',
      ],
      [
        'In class, ends in 30 minutes',
        'Take attendance',
        'Open the class',
        'Open link',
        'Online class, 2 students.',
        '2 classes today. You’ve taught 1. You’re in the second one.',
        '1 without attendance:',
        'Take attendance for Group 1',
        'Not taken',
        'You’re done for today',
      ],
    ],
    [
      'in a class with an hour left, attendance taken',
      today('13:00', [{ ...ONE_O_CLOCK, attendance: { sessionId: 'x', presentOrLate: 1, total: 2 } }]),
      ['En clase, termina a las 2:00 p. m.', 'Asistencia tomada, 1 de 2'],
      ['In class, ends at 2:00 PM', 'Attendance taken, 1 of 2'],
    ],
    [
      'after class, next one tomorrow',
      today('15:00', [FIRST], { next: nextClass('2026-12-08') }),
      [
        'Sin más clases hoy',
        'Terminaste tus clases de hoy',
        'Tu próxima clase es Botany 1, Group 1, mañana a la 1:00 p. m.',
        'Mañana',
        'Ver mi horario',
        '1 clase hoy. Diste 1.',
      ],
      [
        'No more classes today',
        'Your classes are done for today',
        'Your next class is Botany 1, Group 1, tomorrow at 1:00 PM.',
        'Tomorrow',
        'See my schedule',
        '1 class today. You’ve taught 1.',
      ],
    ],
    [
      'no class today, next one on Thursday',
      today('10:00', [], { next: nextClass('2026-12-10', '09:00') }),
      [
        'Hoy no tienes clases',
        'Un día para ponerte al día',
        'el jueves a las 9:00 a. m.',
        'El jueves',
        'Hoy no hay clases en tu horario.',
      ],
      [
        'No classes today',
        'A day to catch up',
        'on Thursday at 9:00 AM.',
        'Thursday',
        'There are no classes on your schedule today.',
      ],
    ],
    [
      'no class at all',
      today('20:00', []),
      ['Buenas noches, Tom', 'No tienes clases en los próximos 7 días.'],
      ['Good evening, Tom', 'You don’t have any classes in the next 7 days.'],
    ],
  ];

  it.each(DAY_STATES)('@FR-LOC-001.7 writes the day %s', async (_name, day, es, en) => {
    await render(page({ [TODAY]: day }));
    shows(...es);
    await switchTo('en');
    await serve(fixture, {});
    shows(...en);
    inEnglish();
    // Only the alerts, which the API writes, are asked for again.
    expect(http.match((r) => r.url.startsWith('/api/v1/home'))).toEqual([]);
  });

  it.each([
    [
      'es',
      summary(),
      [
        'Buenos días, Tom',
        'Lunes 7 de diciembre, Term 2',
        'Buscar o ir a…',
        'Cierre del Term 2 en 10 días',
        '· faltan notas en 2 de tus 3 cursos.',
        'Ver mis cursos',
        'Entregas por revisar',
        'De 2 asignaciones · la más antigua hace 3 días',
        'Asistencia de mis grupos',
        'Esta semana · Group 1 es el más bajo (80',
        'Promedio de mis cursos',
        '2 estudiantes bajo la nota mínima',
        'Mensajes de acudientes',
        'Sin responder · 1 desde hace más de 48 h',
        'Revisar 2 entregas',
        'Essay (Botany 1) · 2 por revisar',
        'Completar notas en 2 cursos',
        '3 casillas vacías en el periodo',
        'Responder 2 mensajes',
        'De acudientes',
        'Publicar 4 calificaciones',
        'En 2 cursos',
        'Calificar 3 respuestas',
        'Check (Botany 1) · 3 por calificar',
        'Programar 2 quizzes',
        'Sin horario',
      ],
    ],
    [
      'es',
      single,
      [
        'Cierre del Term 2 en 1 día',
        '· faltan notas en 1 de tus 3 cursos.',
        'De 1 asignación · la más antigua es de hoy',
        '1 estudiante bajo la nota mínima',
        'Sin responder',
        'Revisar 1 entrega',
        'Completar notas en 1 curso',
        '1 casilla vacía en el periodo',
        'Responder 1 mensaje',
        'Publicar 1 calificación',
        'En 1 curso',
        'Calificar 1 respuesta',
        'Programar 1 quiz',
        'Esta semana',
      ],
    ],
    [
      'es',
      empty,
      [
        'Hoy cierra el Term 2',
        'Nada por revisar',
        'Sin periodo activo',
        'Nada por responder',
        'Todo al día',
        'No tienes entregas ni notas pendientes.',
      ],
    ],
    [
      'en',
      summary(),
      [
        'Good morning, Tom',
        'Monday, December 7, Term 2',
        'Search or go to…',
        'Term 2 closes in 10 days',
        '· 2 of your 3 courses are missing grades.',
        'See my courses',
        'Submissions to review',
        'From 2 assignments · oldest submitted 3 days ago',
        'Attendance in my groups',
        'This week · Group 1 is lowest (80%)',
        'My courses’ average',
        '2 students below the passing grade',
        'Messages from guardians',
        'Unanswered · 1 for over 48 h',
        'Review 2 submissions',
        'Essay (Botany 1) · 2 to review',
        'Finish the grades in 2 courses',
        '3 empty cells in this period',
        'Answer 2 messages',
        'From guardians',
        'Publish 4 grades',
        'In 2 courses',
        'Grade 3 answers',
        'Check (Botany 1) · 3 to grade',
        'Schedule 2 quizzes',
        'Not scheduled',
      ],
    ],
    [
      'en',
      single,
      [
        'Term 2 closes in 1 day',
        '· 1 of your 3 courses is missing grades.',
        'From 1 assignment · the oldest is from today',
        '1 student below the passing grade',
        'Unanswered',
        'Review 1 submission',
        'Finish the grades in 1 course',
        '1 empty cell in this period',
        'Answer 1 message',
        'Publish 1 grade',
        'In 1 course',
        'Grade 1 answer',
        'Schedule 1 quiz',
      ],
    ],
    [
      'en',
      empty,
      [
        'Term 2 closes today',
        'Nothing to review',
        'No active period',
        'Nothing to answer',
        'All caught up',
        'You don’t have any submissions or grades waiting.',
      ],
    ],
  ] as const)('@FR-LOC-001.7 writes the summary (%s)', async (language, data, texts) => {
    await switchTo(language);
    await render(page({ [SUMMARY]: data }));
    shows(...texts);
    if (language === 'en') inEnglish();
  });

  it.each([
    [
      'es',
      [
        'Asignaciones de la semana',
        'Ver todas',
        'Tarea',
        'Ensayo',
        'vence jue, 10 dic',
        '1/2 entregaron',
        'Sin entrega en línea',
        'Necesitan atención',
        'Curso 2.0',
        'Bajó 0.5 en un curso',
        '1 ausencia',
        '3 tardanzas',
        'y 2 más',
        'Notas bajo la nota mínima en tu grupo',
        'Ver notificaciones',
        'Distribución de calificaciones',
        'Histograma',
        'Ir a mensajes',
        'Sin leer',
        'Más de 48 h',
        'Bloques de la jornada',
      ],
    ],
    [
      'en',
      [
        'This week’s assignments',
        'See all',
        'Homework',
        'Essay',
        'due Thu, Dec 10',
        '1/2 handed in',
        'Not handed in online',
        'Need attention',
        'Course 2.0',
        'Down 0.5 in a course',
        '1 absence',
        '3 late arrivals',
        'and 2 more',
        'Grades below passing in your group',
        'See notifications',
        'Grade distribution',
        'Histogram',
        'Go to messages',
        'Unread',
        'Over 48 h',
        'Blocks of the school day',
        'Recess',
      ],
    ],
  ] as const)('@FR-LOC-001.7 writes the week, attention, alerts and messages (%s)', async (language, texts) => {
    await switchTo(language);
    await render(page());
    shows(...texts);
    if (language === 'en') inEnglish();
  });

  it('@FR-LOC-001.7 has its empty cards in both languages', async () => {
    await render(page({ [WEEK]: week(), [ATTENTION]: nobody, [ALERTS]: alerts([]) }));
    shows('Sin asignaciones esta semana', 'Nadie en riesgo', 'Sin mensajes por responder');
    await switchTo('en');
    await serve(fixture, { [ALERTS]: alerts([]) });
    shows('No assignments this week', 'No one at risk', 'No messages to answer');
    inEnglish();
  });

  it('says which cards failed to load, with a retry for each, in both languages', async () => {
    const failed = new Failure(500);
    await render({ [TODAY]: failed, [SUMMARY]: failed, [WEEK]: failed, [ATTENTION]: failed, [ALERTS]: failed });
    shows(
      'No se pudo cargar tu horario de hoy.',
      'No se pudieron cargar tus pendientes.',
      'No se pudo cargar',
      'No se pudieron cargar las asignaciones de la semana.',
      'No se pudo cargar el seguimiento.',
      'No se pudieron cargar los mensajes.',
      'No se pudieron cargar las alertas de notas.',
    );
    await switchTo('en');
    await serve(fixture, { [ALERTS]: failed });
    shows(
      'Couldn’t load today’s schedule.',
      'Couldn’t load your to-do list.',
      'Couldn’t load',
      'Couldn’t load this week’s assignments.',
      'Couldn’t load who needs attention.',
      'Couldn’t load the messages.',
      'Couldn’t load the grade alerts.',
    );
    inEnglish();

    const retries = [...element().querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Try again');
    expect(retries).toHaveLength(6);
    retries.forEach((button) => button.click());
    await serve(fixture, page());
    shows('Review 2 submissions', 'This week’s assignments', 'Nora Green got 2.0');
    expect(screen()).not.toContain('Couldn’t load');
  });

  it('titles the attendance dialog in the language on screen', async () => {
    await render(page());
    [...element().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Tomar asistencia')
      ?.click();
    const title = open.mock.calls[0][1]['title'] as () => string;
    expect(title()).toBe('Nueva asistencia');
    await switchTo('en');
    expect(title()).toBe('New attendance');
  });
});
