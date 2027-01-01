import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from './auth/auth';
import { CommandPalette } from './core/command-palette';
import { I18n, provideI18n } from './core/i18n/i18n';
import Store from './core/store';
import TeacherHome, { TeacherSlot, TeacherToday } from './teacher-home';
import { speakEnglish } from './testing/language';

const slot = (id: string, startTime: string, endTime: string, over: Partial<TeacherSlot> = {}): TeacherSlot => ({
  id,
  startTime,
  endTime,
  recess: false,
  remote: false,
  remoteLink: '',
  location: 'Aula 12',
  course: { id: 'c-math', name: 'Matemáticas' },
  classGroup: { id: 'g-8a', name: '8.° A' },
  state: 'LATER',
  attendance: null,
  blockLabel: null,
  studentCount: 32,
  ...over,
});

/** The school day: 8 blocks and a break. */
const BLOCKS: TeacherToday['day']['blocks'] = [
  { start: '07:00', end: '07:45', kind: 'class', label: 'Bloque 1' },
  { start: '07:45', end: '08:30', kind: 'class', label: 'Bloque 2' },
  { start: '08:30', end: '09:15', kind: 'class', label: 'Bloque 3' },
  { start: '09:15', end: '09:40', kind: 'break', label: 'Recreo' },
  { start: '09:40', end: '10:25', kind: 'class', label: 'Bloque 4' },
  { start: '10:25', end: '11:10', kind: 'class', label: 'Bloque 5' },
  { start: '11:10', end: '11:55', kind: 'class', label: 'Bloque 6' },
  { start: '12:35', end: '13:20', kind: 'class', label: 'Bloque 7' },
];

/** Four classes: block 1 given, block 3 without attendance, block 5, block 7 later. */
const SLOTS = (over: { b5?: Partial<TeacherSlot> } = {}) => [
  slot('s1', '07:00', '07:45', { blockLabel: 'Bloque 1', classGroup: { id: 'g-7a', name: '7.° A' }, attendance: { sessionId: 'x', presentOrLate: 30, total: 31 } }),
  slot('s3', '08:30', '09:15', { blockLabel: 'Bloque 3', classGroup: { id: 'g-7b', name: '7.° B' } }),
  slot('s5', '10:25', '11:10', { blockLabel: 'Bloque 5', ...over.b5 }),
  slot('s7', '12:35', '13:20', {
    blockLabel: 'Bloque 7',
    location: 'Laboratorio 2',
    course: { id: 'c-phys', name: 'Física' },
    classGroup: { id: 'g-9a', name: '9.° A' },
  }),
];

const today = (time: string, over: Partial<TeacherToday> = {}): TeacherToday => ({
  firstName: 'Tomás',
  timezone: 'America/Panama',
  date: '2026-12-07',
  time,
  period: { id: 'p2', name: 'Periodo 2', endDate: '2026-12-17' },
  slots: SLOTS(),
  day: { blocks: BLOCKS },
  next: null,
  pendingAttendance: 0,
  ...over,
});

describe('TeacherHome "Tu día" (HOM-001-S13)', () => {
  let fixture: ComponentFixture<TeacherHome>;
  let http: HttpTestingController;
  const show = vi.fn();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TeacherHome],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { user: signal(null), role: () => 'TEACHER', hasPermission: () => true } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        provideI18n(),
        { provide: CommandPalette, useValue: { available: computed(() => true), shortcutLabel: '⌘K', show } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TeacherHome);
    fixture.detectChanges();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const el = () => fixture.nativeElement as HTMLElement;
  const card = () => el().querySelector('section[aria-label="Tu día"], section[aria-label="Your day"]') as HTMLElement;
  const text = (root: HTMLElement = card()) => root.textContent?.replace(/\s+/g, ' ') ?? '';

  /** Each list row as its non-empty cells. */
  const rows = (list: Element) =>
    [...list.querySelectorAll('li')].map((li) => [...li.querySelectorAll('span')].map((c) => c.textContent?.trim() ?? '').filter(Boolean));

  /** The day line's parts (summary, warning, links) as the eye reads them. */
  const dayLine = () => [...(card().querySelector('[data-day-line]')?.children ?? [])].map((c) => c.textContent?.trim()).join(' ');

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    fixture.detectChanges();
  }

  async function load(t: TeacherToday) {
    http.expectOne((r) => r.url === '/api/v1/home/teacher/today').flush(t);
    await settle();
  }

  it('follows a language switch in its times without a new component @FR-LOC-001.7', async () => {
    await load(today('10:50'));
    expect(text()).toContain('de 10:25 a. m. a 11:10 a. m.');

    await speakEnglish();
    await settle();
    expect(text()).toContain('Block 5, 10:25 AM to 11:10 AM');
    expect(text(el())).toContain('December 7');

    TestBed.inject(I18n).activate('es');
    await settle();
    expect(text()).toContain('de 10:25 a. m. a 11:10 a. m.');
    expect(text(el())).toContain('7 de diciembre');
  });

  it('has no channels card @FR-COM-005.20 @FR-HOM-001.42', async () => {
    await load(today('10:50'));
    expect(el().querySelector('app-recent-channel-posts')).toBeNull();
    http.expectNone((r) => r.url.includes('/communication/channels/recent'));
  });

  it('shows a skeleton while loading', () => {
    expect(card().getAttribute('aria-busy')).toBe('true');
    expect(card().querySelectorAll('[uiSkeleton], .ui-skeleton').length).toBeGreaterThan(0);
  });

  it('in class without attendance: the class in large type and the page\'s one primary button @FR-HOM-001.37', async () => {
    await load(today('10:50'));

    expect(text()).toContain('En clase, termina en 20 minutos');
    expect(card().querySelector('h2')?.textContent?.trim()).toBe('Matemáticas');
    expect(text()).toContain('8.° A. Bloque 5, de 10:25 a. m. a 11:10 a. m. Aula 12, 32 estudiantes.');
    const primary = [...el().querySelectorAll('button, a')].filter((n) => n.classList.contains('btn-primary'));
    expect(primary.map((n) => n.textContent?.trim())).toEqual(['Tomar asistencia']);
    expect(text()).not.toContain('Asistencia tomada');
    const open = [...card().querySelectorAll('a')].find((a) => a.textContent?.includes('Abrir la clase'));
    expect(open?.getAttribute('href')).toBe('/courses/c-math');
    // The status dot is Runner Orange only while in class.
    expect(card().querySelector('[data-status] span')?.className).toContain('bg-new');
  });

  it('lists the later classes under "Después" and ends with "Terminas por hoy" @FR-HOM-001.37', async () => {
    await load(today('10:50'));

    const list = card().querySelector('[data-after-list]') as HTMLElement;
    expect(list.querySelector('h3')?.textContent).toBe('Después');
    expect(rows(list)).toEqual([
      ['12:35\u00a0p.\u00a0m.', 'Física, 9.° A', 'Bloque 7, Laboratorio 2'],
      ['1:20\u00a0p.\u00a0m.', 'Terminas por hoy', 'No tienes más clases'],
    ]);
    expect(text(card().querySelector('[data-after-sentence]') as HTMLElement)).toBe('Después, Física, 9.° A a las 12:35 p. m. en Laboratorio 2.');
  });

  it('with attendance taken shows "Asistencia tomada, X de Y" instead of the button @FR-HOM-001.37', async () => {
    await load(today('10:50', { slots: SLOTS({ b5: { attendance: { sessionId: 'y', presentOrLate: 28, total: 30 } } }) }));

    expect(text()).toContain('Asistencia tomada, 28 de 30');
    expect(el().querySelectorAll('.btn-primary').length).toBe(0);
  });

  it('offers "Abrir enlace" for a remote class @FR-HOM-001.37', async () => {
    await load(today('10:50', { slots: SLOTS({ b5: { remote: true, remoteLink: 'https://meet.test/x' } }) }));

    const link = [...card().querySelectorAll('a')].find((a) => a.textContent?.includes('Abrir enlace'));
    expect(link?.getAttribute('href')).toBe('https://meet.test/x');
    expect(text()).toContain('Clase virtual, 32 estudiantes.');
  });

  it('between classes: names the next class and when it starts, with no primary button @FR-HOM-001.37', async () => {
    await load(today('11:50'));

    expect(text()).toContain('Estás libre hasta las 12:35 p. m.');
    expect(card().querySelector('h2')?.textContent?.trim()).toBe('Física');
    expect(text()).toContain('9.° A. Bloque 7, de 12:35 p. m. a 1:20 p. m. Laboratorio 2, 32 estudiantes. Empieza en 45 minutos.');
    expect(card().querySelectorAll('.btn-primary').length).toBe(0);
    expect(card().querySelector('[data-status] span')?.className).not.toContain('bg-new');
    expect(card().querySelector('[data-after-list] h3')?.textContent).toBe('Y luego');
    expect(rows(card().querySelector('[data-after-list]') as Element)).toEqual([['1:20\u00a0p.\u00a0m.', 'Terminas por hoy', 'No tienes más clases']]);
  });

  it('done: says so and names the next class and its day @FR-HOM-001.37', async () => {
    await load(
      today('14:00', {
        next: {
          date: '2026-12-08',
          weekday: 'TUESDAY',
          slot: {
            startTime: '07:00',
            endTime: '07:45',
            location: 'Aula 7',
            remote: false,
            remoteLink: '',
            course: { id: 'c-math', name: 'Matemáticas' },
            classGroup: { id: 'g-7a', name: '7.° A' },
            blockLabel: 'Bloque 1',
          },
        },
      }),
    );

    expect(card().querySelector('h2')?.textContent?.trim()).toBe('Terminaste tus clases de hoy');
    expect(text()).toContain('Tu próxima clase es Matemáticas, 7.° A, mañana a las 7:00 a. m.');
    expect(card().querySelector('[data-after-list] h3')?.textContent).toBe('Mañana');
    expect(rows(card().querySelector('[data-after-list]') as Element)).toEqual([['7:00\u00a0a.\u00a0m.', 'Matemáticas, 7.° A', 'Bloque 1, Aula 7']]);
    expect(card().querySelectorAll('.btn-primary').length).toBe(0);
  });

  it('no classes today: names the next class and the weekday, and draws no track @FR-HOM-001.37', async () => {
    await load(
      today('10:00', {
        slots: [],
        next: {
          date: '2026-12-10',
          weekday: 'THURSDAY',
          slot: {
            startTime: '09:40',
            endTime: '10:25',
            location: 'Lab',
            remote: false,
            remoteLink: '',
            course: { id: 'c-phys', name: 'Física' },
            classGroup: { id: 'g-9a', name: '9.° A' },
            blockLabel: 'Bloque 4',
          },
        },
      }),
    );

    expect(text()).toContain('Hoy no tienes clases');
    expect(text()).toContain('Tu próxima clase es Física, 9.° A, el jueves a las 9:40 a. m.');
    expect(card().querySelector('[data-after-list] h3')?.textContent).toBe('El jueves');
    expect(card().querySelector('ui-day-track')).toBeNull();
    expect(text()).toContain('Hoy no hay clases en tu horario.');
  });

  it('draws the day track: classes by state, free blocks bare, "Sin tomar" and the summary @FR-HOM-001.38', async () => {
    await load(today('10:50'));

    const track = card().querySelector('ui-day-track') as HTMLElement;
    const segments = [...track.querySelectorAll('[data-rail] > span:not([data-runner])')].map((n) => n.className);
    // 07:00 block 1 .. 13:20 block 7, with the gap 11:55-12:35.
    const fills = segments.filter((c) => c.includes('rounded-full')).map((c) => (c.includes('bg-ink') ? 'ink' : c.includes('bg-warning') ? 'warn' : c.includes('ring-ink') ? 'outline' : 'bare'));
    expect(fills).toEqual(['ink', 'bare', 'warn', 'bare', 'bare', 'ink', 'bare', 'bare', 'outline']);
    expect(track.querySelector('[data-runner]')).not.toBeNull();
    expect(text(track.querySelector('[data-labels]') as HTMLElement)).toContain('Sin tomar');
    expect([...track.querySelectorAll('ol li')].map((li) => li.textContent?.trim())).toContain('Bloque 2, 7:45\u00a0a.\u00a0m. a 8:30\u00a0a.\u00a0m., libre');
    expect(dayLine()).toBe('4 clases hoy. Diste 2. Estás en la tercera. 1 sin asistencia: Tomar asistencia de 7.° B');
  });

  it('turns each class without attendance into a link that takes it, not a primary button @FR-HOM-001.38', async () => {
    await load(today('11:50', { slots: SLOTS({ b5: { attendance: { sessionId: 'y', presentOrLate: 28, total: 30 } } }) }));

    const line = card().querySelector('[data-day-line]') as HTMLElement;
    expect(line.querySelector('.text-warning')?.textContent?.trim()).toBe('1 sin asistencia:');
    const links = [...line.querySelectorAll('button')];
    expect(links.map((b) => b.textContent?.trim())).toEqual(['Tomar asistencia de 7.° B']);
    expect(links[0].classList).toContain('link');
    expect(links[0].classList).not.toContain('btn-primary');
    expect(el().querySelectorAll('.btn-primary').length).toBe(0);

    const open = vi.spyOn(fixture.componentInstance, 'takeAttendance').mockImplementation(() => undefined);
    links[0].click();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 's3' }));
  });

  it('lists a link per class without attendance, and none when all were taken @FR-HOM-001.38', async () => {
    await load(today('11:50'));
    expect([...card().querySelectorAll('[data-day-line] button')].map((b) => b.textContent?.trim())).toEqual([
      'Tomar asistencia de 7.° B',
      'Tomar asistencia de 8.° A',
    ]);
    expect(text(card().querySelector('[data-day-line] .text-warning') as HTMLElement)).toBe('2 sin asistencia:');
  });

  it('shows no missed links while every ended class has attendance @FR-HOM-001.38', async () => {
    await load(today('08:00'));

    expect(card().querySelector('[data-day-line] button')).toBeNull();
    expect(text(card().querySelector('[data-day-line]') as HTMLElement)).toBe('4 clases hoy. Diste 1. Te quedan 3.');
  });

  it('uses the compact track on phones @FR-HOM-001.38', async () => {
    await load(today('10:50'));
    expect(card().querySelector('ui-day-track [data-labels]')).not.toBeNull();

    (fixture.componentInstance as unknown as { phone: { set(v: boolean): void } }).phone.set(true);
    fixture.detectChanges();
    expect(card().querySelector('ui-day-track [data-labels]')).toBeNull();
  });

  it('says how many classes are left when between classes @FR-HOM-001.38', async () => {
    await load(today('11:50', { slots: SLOTS({ b5: { attendance: { sessionId: 'y', presentOrLate: 28, total: 30 } } }) }));

    expect(dayLine()).toBe('4 clases hoy. Diste 3. Te queda 1. 1 sin asistencia: Tomar asistencia de 7.° B');
  });

  it('has the greeting, date and period and "Buscar o ir a…", and no "Tomar asistencia" in the header @FR-HOM-001.42', async () => {
    await load(today('10:50'));

    const header = el().querySelector('header') as HTMLElement;
    expect(header.querySelector('h1')?.textContent).toBe('Buenos días, Tomás');
    expect(text(header)).toContain('Lunes 7 de diciembre, Periodo 2');
    expect(text(header)).not.toContain('Tomar asistencia');
    const search = [...header.querySelectorAll('button')].find((b) => b.textContent?.includes('Buscar o ir a…')) as HTMLButtonElement;
    search.click();
    expect(show).toHaveBeenCalled();
  });

  describe('quizzes in "Pendientes" @FR-ACA-004.20', () => {
    const quizzes = {
      answersToGrade: 3,
      quizzesToGrade: 2,
      top: { quizId: 'q1', title: 'Fracciones', courseName: 'Matemáticas', count: 2 },
      unscheduled: 1,
      unscheduledQuizId: 'q2',
    };
    const summary = async (over: object) => {
      http
        .expectOne((r) => r.url === '/api/v1/home/teacher/summary')
        .flush({
          attendance: { rate: null, lowestGroup: null },
          toReview: {
            submissions: 1,
            assignments: 1,
            oldestSubmittedAt: null,
            top: { assignmentId: 'a1', title: 'Taller', courseName: 'Matemáticas', count: 1 },
          },
          grades: null,
          periodClose: null,
          average: null,
          familyMessages: { unanswered: 0, stale: 0 },
          ...over,
        });
      await settle();
    };
    const pending = () => el().querySelector('section[aria-labelledby="pending-title"]') as HTMLElement;
    const links = () =>
      [...pending().querySelectorAll('a')].map((a) => [
        [...a.querySelectorAll('span.block')].map((line) => line.textContent?.trim()).join(' | '),
        a.getAttribute('href'),
      ]);
    const nothing = { submissions: 0, assignments: 0, oldestSubmittedAt: null, top: null };

    it('adds what waits to grade and to schedule, last', async () => {
      await summary({ quizzes });

      expect(links()).toEqual([
        ['Revisar 1 entrega | Taller (Matemáticas) · 1 por revisar', '/assignments/a1'],
        ['Calificar 3 respuestas | Fracciones (Matemáticas) · 2 por calificar', '/quizzes/q1/grade'],
        ['Programar 1 quiz | Sin horario', '/quizzes/q2?tab=schedule'],
      ]);
    });

    it('opens the drafts when several have no schedule, and says one answer in singular', async () => {
      await summary({
        toReview: nothing,
        quizzes: {
          ...quizzes,
          answersToGrade: 1,
          top: { ...quizzes.top, count: 1 },
          unscheduled: 4,
          unscheduledQuizId: null,
        },
      });

      expect(links()).toEqual([
        ['Calificar 1 respuesta | Fracciones (Matemáticas) · 1 por calificar', '/quizzes/q1/grade'],
        ['Programar 4 quizzes | Sin horario', '/quizzes?state=DRAFT'],
      ]);
    });

    it.each([
      ['null', { quizzes: null }],
      ['missing', {}],
      ['all at zero', { quizzes: { ...quizzes, answersToGrade: 0, top: null, unscheduled: 0 } }],
    ])('says nothing of them when they are %s', async (_, over) => {
      await summary({ toReview: nothing, ...over });

      expect(text(pending())).toContain('No tienes entregas ni notas pendientes.');
      expect(pending().querySelector('a')).toBeNull();
    });
  });

  it('shows an inline error with "Reintentar" @FR-HOM-001.37', async () => {
    http.expectOne((r) => r.url === '/api/v1/home/teacher/today').flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();

    expect(text()).toContain('No se pudo cargar tu horario de hoy.');
    const retry = [...card().querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement;
    retry.click();
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/home/teacher/today');
  });
});
