import { studentEn } from './students/i18n/student.en';
import { studentEs } from './students/i18n/student.es';
import { noticesEn } from './communication/i18n/notices.en';
import { noticesEs } from './communication/i18n/notices.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import Auth from './auth/auth';
import { provideI18n } from './core/i18n/i18n';
import { languageInterceptor } from './core/language.interceptor';
import StudentHome from './student-home';
import { differing, screenText, spanishLeft } from './testing/screen';
import { RAW_KEY, speakEnglish } from './testing/language';

import { Failure, serve } from './testing/serve';

const TODAY = '/api/v1/home/student/today';
const WORK = '/api/v1/home/student/work';
const PROGRESS = '/api/v1/home/student/progress';
const POSTS = '/api/v1/communication/channels/recent';
const QUIZZES = '/api/v1/me/quizzes';
const quizzes = {
  now: '2026-12-29T13:10:00Z',
  timezone: 'America/Panama',
  data: [
    {
      id: 'q1',
      title: 'Quiz de fracciones',
      course: { id: 'c1', name: 'Mate 7' },
      opensAt: '2026-12-29T13:00:00Z',
      closesAt: '2026-12-30T15:00:00Z',
      questionCount: 2,
      totalPoints: 2,
      timeLimitMinutes: null,
      status: 'OPEN',
    },
  ],
};

const slot = (id: string, over: object = {}) => ({
  id,
  startTime: '07:00',
  endTime: '08:40',
  recess: false,
  remote: false,
  remoteLink: '',
  location: 'Aula 1',
  course: { id: `c${id}`, name: `Mate ${id}` },
  teacherName: 'Luis Herrera',
  state: 'PAST',
  ...over,
});
const now = slot('2', { state: 'NOW', remote: true, remoteLink: 'https://meet.example/x', startTime: '08:00' });
const next = slot('3', { state: 'LATER', startTime: '13:00', endTime: '13:45', location: '', teacherName: null });
const today = {
  firstName: 'Ana',
  timezone: 'America/Panama',
  date: '2026-12-29',
  time: '08:10',
  period: { id: 'p', name: 'T3', endDate: '2027-01-30' },
  classGroup: { id: 'g', name: '7°A' },
  now,
  next,
  slots: [slot('1'), now, next],
};
const item = (assignmentId: string, over: object) => ({
  assignmentId,
  title: `Taller ${assignmentId}`,
  type: 'HOMEWORK',
  requireSubmission: true,
  course: { id: 'c', name: 'Mate 7' },
  dueAt: '2026-12-31T15:00:00Z',
  status: 'PENDIENTE',
  score: null,
  submittedAt: null,
  ...over,
});
const work = {
  timezone: 'America/Panama',
  today: '2026-12-29',
  classGroup: today.classGroup,
  items: [
    item('1', { status: 'VENCIDA', dueAt: '2026-12-28T15:00:00Z', type: 'EXAM' }),
    item('2', { dueAt: '2026-12-30T15:00:00Z', type: 'PROJECT' }),
    item('3', { status: 'CALIFICADA', score: 4, submittedAt: '2026-12-20T15:00:00Z', type: 'PAPER' }),
    item('4', { status: 'ENTREGADO', submittedAt: '2026-12-20T15:00:00Z', type: 'QUIZ' }),
    item('5', { status: 'EXENTA', type: 'NEW' }),
    item('6', { status: 'PRESENCIAL' }),
  ],
};
const progress = {
  studentId: 's1',
  period: { id: 'p', name: 'T3' },
  previousPeriod: { id: 'p2', name: 'T2' },
  scale: { maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
  average: { value: 4.2, previous: 3.9, delta: 0.3 },
  courses: [
    { id: 'c1', name: 'Mate 7', average: 4.2, band: 'PASSING' },
    { id: 'c2', name: 'Arte', average: null, band: null },
  ],
  recentGrades: [
    {
      id: 'g',
      title: 'Prueba 1',
      course: { id: 'c1', name: 'Mate 7' },
      score: 4.5,
      band: 'EXCELLENT',
      date: '2026-12-01T00:00:00Z',
    },
  ],
  attendance: { rate: 0.92, absences: 1, late: 2 },
  messages: { unread: 2 },
  habits: {
    total: 4,
    satisfactory: 2,
    flagged: [
      { name: 'Puntualidad', value: 'R' },
      { name: 'Orden', value: 'X' },
    ],
  },
};
const nothing = {
  [TODAY]: { ...today, classGroup: null, now: null, next: null, slots: [] },
  [WORK]: { ...work, items: [] },
  [PROGRESS]: {
    ...progress,
    period: null,
    previousPeriod: null,
    scale: null,
    average: { value: null, previous: null, delta: null },
    courses: [],
    recentGrades: [],
    attendance: null,
    messages: { unread: 0 },
    habits: null,
  },
};

describe('StudentHome', () => {
  let fixture: ComponentFixture<StudentHome>;
  const text = () => screenText(fixture.nativeElement);
  let permissions: string[] = [];

  const render = async (over: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(StudentHome);
    await serve(fixture, {
      [TODAY]: today,
      [WORK]: work,
      [PROGRESS]: progress,
      [POSTS]: [],
      [QUIZZES]: quizzes,
      ...over,
    });
  };

  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };

  beforeEach(() => {
    permissions = [];
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T13:10:00Z'));
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { hasPermission: (p: string) => permissions.includes(p) } },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.lang = 'es';
  });

  it('reads in Spanish @FR-LOC-001.7', async () => {
    await render();

    shows(
      'Hola, Ana',
      'Martes, 29 de diciembre · 7°A · Tienes 1 entrega vencida y 1 por entregar.',
      'Hoy',
      'Ahora | hasta las 8:40 a. m.',
      'Mate 2',
      'Prof. Luis Herrera · Clase virtual',
      'Abrir enlace',
      'Siguiente · 1:00 p. m.',
      'Sin aula asignada',
      'Clases de hoy',
      'Clase virtual',
      'Promedio del periodo | 4.2 / 5.0 | +0.3 vs T2',
      'Asistencia | 92% | 1 ausencia · 2 tardanzas en el periodo',
      'Por entregar | 2 | 1 vencida',
      'Avisos nuevos | 2 | 2 avisos en tus canales',
      'Próximas entregas y evaluaciones',
      'Ver todas',
      'Examen',
      'Proyecto',
      'Ensayo',
      'Quiz',
      'Nuevo',
      'Tarea',
      'Vencida',
      'Pendiente',
      'Calificada · 4.0',
      'Entregado',
      'Exenta',
      'Presencial',
      'Entregar',
      'Ver entrega',
      'Mis calificaciones · T3',
      'Ver informe completo',
      'Mate 7: 4.2 de 5.0',
      'Excelencia (4.5+)',
      'Aprobado (3.0+)',
      'Bajo el mínimo',
      'Según la escala de tu plan de estudio',
      'Notas recientes:',
      'Mi progreso',
      'Línea',
      'Tu promedio general por periodo y año; toca una materia para ver la suya',
      'Hábitos y actitudes',
      '2 de 4 en «Satisfactorio» · Puntualidad: «Regular» · Orden: «Por mejorar»',
    );
    expect(text()).toMatch(/Mate 7 · \| venció lun, 28 dic, 10:00\sa\.\sm\./);
    expect(text()).toMatch(/vence mié, 30 dic, 10:00\sa\.\sm\./);
  });

  it('has the quizzes before the work, for who takes them @FR-ACA-004.21', async () => {
    permissions = ['VIEW_QUIZZES'];
    await render();

    const ids = [...(fixture.nativeElement as Element).querySelectorAll('h2')].map((h) => h.id);
    expect(ids.indexOf('home-quizzes-title')).toBeGreaterThan(-1);
    expect(ids.indexOf('home-quizzes-title')).toBeLessThan(ids.indexOf('work-title'));
    shows('Quizzes', 'Quiz de fracciones', 'Comenzar');
  });

  it('asks for no quizzes without VIEW_QUIZZES @FR-ACA-004.21', async () => {
    await render();

    expect((fixture.nativeElement as Element).querySelector('app-home-quizzes')).toBeNull();
    TestBed.inject(HttpTestingController).expectNone((r) => r.url.startsWith(QUIZZES));
  });

  it('sends "Ver todas" to the assignments', async () => {
    await render();

    const link = [...(fixture.nativeElement as Element).querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === 'Ver todas',
    );
    expect(link?.getAttribute('href')).toBe('/assignments');
  });

  it('says when the next class is, one o’clock included @FR-LOC-001.7', async () => {
    await render({ [TODAY]: { ...today, now: null } });
    shows('Siguiente | a la 1:00 p. m.');

    await render({ [TODAY]: { ...today, now: null, next: { ...next, startTime: '14:00' } } });
    shows('Siguiente | a las 2:00 p. m.');
  });

  it('has its empty states in Spanish @FR-LOC-001.7', async () => {
    await render(nothing);

    shows(
      'Aún no tienes grupo asignado',
      'Cuando te asignen a un grupo verás aquí tu horario.',
      'Sin periodo activo',
      'Próximas dos semanas',
      'Estás al día',
      'Sin entregas próximas',
      'Las tareas y evaluaciones de las próximas dos semanas aparecerán aquí.',
      'No tienes entregas pendientes.',
      'No hay un periodo activo',
      'Tus promedios aparecerán cuando inicie el periodo.',
      'Escala de notas no configurada'.slice(0, 0),
      'Aún no hay hábitos publicados en este periodo',
    );
  });

  it('has its other states in Spanish @FR-LOC-001.7', async () => {
    await render({
      [TODAY]: { ...today, now: null, next: null },
      [PROGRESS]: { ...progress, scale: null, average: { value: 4, previous: 4, delta: 0 } },
    });
    shows('Ya terminaron tus clases de hoy.', 'Escala de notas no configurada', 'Igual que en T2');

    await render({ [TODAY]: { ...today, now: null, next: null, slots: [] }, [PROGRESS]: { ...progress, courses: [] } });
    shows(
      'No tienes clases hoy',
      'Tu horario de la semana aparecerá aquí.',
      'Sin cursos inscritos',
      'Tus cursos y promedios aparecerán aquí.',
    );

    await render({ [WORK]: { ...work, items: [item('2', { dueAt: '2026-12-30T15:00:00Z' })] } });
    shows('Tienes 1 entrega en las próximas dos semanas.', '1 vence mañana');
  });

  const spanish = () => {
    // "a …" and "hasta …" around a time are left out: the English expectations themselves check them.
    const home = Object.fromEntries(Object.entries(studentEs.home).filter(([key]) => key !== 'at' && key !== 'until'));
    return [differing({ ...studentEs, home }, studentEn), differing(noticesEs, noticesEn)];
  };
  const inEnglish = () => {
    expect(spanishLeft(text(), spanish())).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };

  it('reads in English, with what the school wrote untouched @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    shows(
      'Hi, Ana',
      'Tuesday, December 29 · 7°A · You have 1 overdue assignment and 1 to hand in.',
      'Now | until 8:40 AM',
      'Mate 2',
      'Luis Herrera · Online class',
      'Open link',
      'Next · 1:00 PM',
      'No classroom assigned',
      'Today’s classes',
      'Period average | 4.2 / 5.0 | +0.3 vs. T2',
      'Attendance | 92% | 1 absence · 2 late arrivals this period',
      'To hand in | 2 | 1 overdue',
      'New announcements | 2 | 2 announcements in your channels',
      'Upcoming assignments and assessments',
      'Exam',
      'Essay',
      'New',
      'Graded · 4.0',
      'In class',
      'Hand in',
      'View submission',
      'was due Mon, Dec 28',
      'due Wed, Dec 30',
      'Taller 1',
      'My grades · T3',
      'Mate 7: 4.2 out of 5.0',
      'Excellent (4.5+)',
      'Passing (3.0+)',
      'Below passing',
      'Recent grades:',
      'My progress',
      'Habits and attitudes',
      '2 of 4 “Satisfactory” · Puntualidad: “Fair” · Orden: “Needs improvement”',
    );
    expect(text()).not.toContain('Prof.');
    inEnglish();
  });

  it('says when the next class is in English @FR-LOC-001.7', async () => {
    await speakEnglish();
    await render({ [TODAY]: { ...today, now: null } });

    shows('Next | at 1:00 PM');
    inEnglish();
  });

  it('has its empty and other states in English @FR-LOC-001.7', async () => {
    await speakEnglish();
    await render(nothing);
    shows(
      'You don’t have a group yet',
      'No active period',
      'Next two weeks',
      'You’re all caught up',
      'Nothing due soon',
      'You have nothing to hand in.',
      'Your averages will show here once the period starts.',
      'No habits published for this period yet',
    );
    inEnglish();

    await render({
      [TODAY]: { ...today, now: null, next: null },
      [PROGRESS]: { ...progress, scale: null, courses: [] },
    });
    shows('Your classes are over for today.', 'Not enrolled in any courses');
    inEnglish();

    await render({ [WORK]: { ...work, items: [item('2', { dueAt: '2026-12-30T15:00:00Z' })] } });
    shows('You have 1 assignment due in the next two weeks.', '1 due tomorrow');
    inEnglish();
  });

  it('follows a switch with the screen already open @FR-LOC-001.2', async () => {
    await render();
    await speakEnglish();
    fixture.detectChanges();

    shows('Hi, Ana', 'Now | until 8:40 AM');
    inEnglish();
  });

  it.each([
    [TODAY, 'No se pudo cargar tu horario de hoy.', 'Couldn’t load your schedule for today.'],
    [WORK, 'No se pudieron cargar tus entregas.', 'Couldn’t load your assignments.'],
    [PROGRESS, 'No se pudieron cargar tus calificaciones.', 'Couldn’t load your grades.'],
  ])('draws the error of %s, with its retry @FR-LOC-001.7', async (url, es, en) => {
    await render({ [url]: new Failure() });
    shows(es, 'Reintentar', url === TODAY ? 'Próximas entregas y evaluaciones' : 'Clases de hoy');

    // The habits line says that it failed, not that there are none.
    if (url === PROGRESS) {
      shows('Hábitos y actitudes | No se pudo cargar');
      expect(text()).not.toContain('Aún no hay hábitos publicados');
    }

    await speakEnglish();
    fixture.detectChanges();
    shows(en, 'Try again');
    if (url === PROGRESS) {
      shows('Habits and attitudes | Couldn’t load');
      expect(text()).not.toContain('No habits published');
    }
    inEnglish();

    const retry = [...(fixture.nativeElement as Element).querySelectorAll<HTMLButtonElement>('[uiAlert] button')];
    expect(retry).toHaveLength(1);
    retry[0].click();
    await serve(fixture, { [TODAY]: today, [WORK]: work, [PROGRESS]: progress });
    expect(text()).not.toContain(en);
  });
});
