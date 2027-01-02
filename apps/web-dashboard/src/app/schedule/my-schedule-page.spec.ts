import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { screenText, spanishLeft } from '../testing/screen';
import { scheduleEs } from './i18n/schedule.es';
import MySchedulePage, { ScheduleAudience } from './my-schedule-page';
import { MySchedule, MyScheduleSlot } from './week-schedule';

const slot = (id: string, weekday: string, startTime: string, endTime: string, group = '7°A'): MyScheduleSlot =>
  ({
    id,
    weekday,
    startTime,
    endTime,
    location: 'Aula 12',
    remote: false,
    remoteLink: '',
    recess: false,
    course: {
      id: `c-${id}`,
      name: 'Matemática 7',
      shortName: 'MAT',
      code: 'MAT7',
      color: 'INDIGO',
      subject: { name: 'Matemática', code: 'MAT' },
    },
    teacherName: 'Luis Herrera',
    group: { id: `g-${group}`, name: group },
  }) as MyScheduleSlot;

const STUDENT: MySchedule = {
  kind: 'STUDENT',
  name: 'Sofía Méndez',
  group: { id: 'g-7°A', name: '7°A' },
  now: { weekday: 'MONDAY', time: '07:20' },
  slots: [
    slot('a', 'MONDAY', '07:00', '09:15'),
    slot('b', 'MONDAY', '09:35', '10:20'),
    slot('c', 'TUESDAY', '07:00', '09:15'),
    slot('d', 'TUESDAY', '09:35', '10:20'),
  ],
};

const TEACHER: MySchedule = {
  kind: 'TEACHER',
  name: 'Luis Herrera',
  group: null,
  now: { weekday: 'SATURDAY', time: '10:00' },
  slots: [
    slot('a', 'MONDAY', '07:00', '07:45', '7°A'),
    slot('b', 'MONDAY', '07:45', '08:30', '7°B'),
    slot('c', 'FRIDAY', '07:00', '07:45', '7°B'),
  ],
};

describe('MySchedulePage', () => {
  let fixture: ComponentFixture<MySchedulePage>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function setup(audience: ScheduleAudience) {
    await TestBed.configureTestingModule({
      imports: [MySchedulePage],
      providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(MySchedulePage);
    fixture.componentRef.setInput('audience', audience);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
    fixture.detectChanges();
    TestBed.tick();
  }

  async function render() {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it("shows a student's week with the group's break and the class going on now", async () => {
    await setup('student');
    http.expectOne('/api/v1/groups-schedules/mine').flush(STUDENT);
    await render();
    expect(el.textContent).toContain('Sofía Méndez · 7°A');
    expect(el.textContent).toContain('Recreo');
    const blocks = el.querySelectorAll('[aria-label="Horario de la semana"] button');
    expect(blocks[0].getAttribute('aria-label')).toBe(
      'Matemática, Lunes 7:00\u00a0a.\u00a0m. a 9:15\u00a0a.\u00a0m., Luis Herrera',
    );
    expect(el.querySelector('[aria-label="Siguiente clase"]')?.textContent).toContain('Ahora');
  });

  it("asks for the selected child's schedule and names the child", async () => {
    await setup('parent');
    http.expectOne('/api/v1/home/parent/children').flush({
      defaultStudentId: 'S2',
      children: [
        {
          studentId: 'S1',
          name: 'Pedro Méndez',
          organizationId: 'o',
          classGroup: null,
          school: { id: 's', name: 'S' },
        },
        {
          studentId: 'S2',
          name: 'Sofía Méndez',
          organizationId: 'o',
          classGroup: null,
          school: { id: 's', name: 'S' },
        },
      ],
    });
    // Let the children response land, then the schedule request for the default child goes out.
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    http
      .expectOne((r) => r.url === '/api/v1/groups-schedules/mine' && r.params.get('studentId') === 'S2')
      .flush(STUDENT);
    await render();
    expect(el.querySelector('h1')?.textContent).toContain('Horario de Sofía');
    expect(el.querySelector('[aria-label="Elegir hijo"]')?.textContent).toContain('Pedro Méndez');
  });

  it("shows a teacher's classes with their groups and the week per group", async () => {
    await setup('teacher');
    http.expectOne('/api/v1/groups-schedules/mine').flush(TEACHER);
    await render();
    expect(el.textContent).toContain('3 clases en 2 grupos por semana');
    expect(el.textContent).not.toContain('Recreo');
    const load = el.querySelector('[aria-label="Horas por semana"]')?.textContent ?? '';
    expect(load).toContain('Clases por grupo');
    expect(load).toContain('2 clases');
    expect(load).toContain('2 h 15 min en total');
    const block = el.querySelector('[aria-label="Horario de la semana"] button');
    expect(block?.textContent).toContain('7°A · Aula 12');
  });

  it('reads in Spanish around a selected class and a free day @FR-LOC-001.7', async () => {
    await setup('student');
    http.expectOne('/api/v1/groups-schedules/mine').flush({
      ...STUDENT,
      slots: [
        ...STUDENT.slots,
        slot('g', 'MONDAY', '10:20', '11:15'),
        slot('h', 'TUESDAY', '10:20', '11:15'),
        { ...slot('e', 'MONDAY', '12:00', '12:45'), remote: true, remoteLink: 'https://meet', teacherName: null },
        { ...slot('f', 'TUESDAY', '12:00', '12:45'), location: '' },
      ],
    });
    await render();
    (el.querySelectorAll('button[title]')[3] as HTMLElement).click();
    await render();

    const text = screenText(el);
    for (const expected of [
      'Mi horario',
      'Imprimir horario',
      'Sofía Méndez · 7°A · se repite cada semana',
      'Horario de la semana',
      'Lunes · Hoy',
      'Ahora',
      'Remoto',
      'Horario del día',
      'Día',
      '4 clases',
      'Sin ubicación · Luis Herrera',
      'Remoto · Sin docente',
      'Almuerzo',
      'Clase seleccionada',
      'Remoto · abrir enlace',
      'Ir al curso',
      'Siguiente clase',
      'Horas por semana',
      'en total',
    ])
      expect(text).toContain(expected);
  });

  it.each([
    ['student', 'Aún no tienes un grupo. El horario aparecerá cuando la escuela lo asigne.'],
  ] as const)('says a %s has no group', async (audience, description) => {
    await setup(audience);
    http.expectOne('/api/v1/groups-schedules/mine').flush({ ...STUDENT, group: null, slots: [] });
    await render();

    expect(screenText(el)).toContain('Sin grupo asignado');
    expect(screenText(el)).toContain(description);
  });

  it.each([
    [STUDENT, 'student', 'Cuando la escuela publique el horario de 7°A lo verás aquí.'],
    [TEACHER, 'teacher', 'Tus clases aparecerán aquí cuando la escuela arme los horarios de tus grupos.'],
  ] as const)('says there is no schedule yet', async (data, audience, description) => {
    await setup(audience);
    http.expectOne('/api/v1/groups-schedules/mine').flush({ ...data, slots: [] });
    await render();

    expect(screenText(el)).toContain('Aún no hay horario');
    expect(screenText(el)).toContain(description);
  });

  async function speakEnglish() {
    await Promise.all([import('../core/i18n/en'), import('./i18n/schedule.en')]);
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    // Not `render`: `whenStable` would wait for a request the test hasn't answered yet.
    fixture.detectChanges();
    TestBed.tick();
  }

  it('reads in English, block labels included @FR-LOC-001.7', async () => {
    await setup('student');
    await speakEnglish();
    http.expectOne('/api/v1/groups-schedules/mine').flush({
      ...STUDENT,
      slots: [
        ...STUDENT.slots,
        slot('g', 'MONDAY', '10:20', '11:15'),
        slot('h', 'TUESDAY', '10:20', '11:15'),
        { ...slot('e', 'MONDAY', '12:00', '12:45'), remote: true, remoteLink: 'https://meet', teacherName: null },
        { ...slot('f', 'TUESDAY', '12:00', '12:45'), location: '' },
      ],
    });
    await render();
    (el.querySelectorAll('button[title]')[3] as HTMLElement).click();
    await render();

    const text = screenText(el);
    for (const expected of [
      'My schedule',
      'Print schedule',
      'Sofía Méndez · 7°A · repeats every week',
      'Weekly schedule',
      'Monday · Today',
      'Matemática, Monday 7:00\u00a0AM to 9:15\u00a0AM, Luis Herrera'.replace(/\s+/g, ' '),
      'Now',
      'Online',
      'Day’s schedule',
      '4 classes',
      'No location · Luis Herrera',
      'Online · No teacher',
      'Recess',
      'Lunch',
      'Selected class',
      'Online · open link',
      'Go to course',
      'Next class',
      'Hours per week',
      'total',
    ])
      expect(text).toContain(expected);
    expect(spanishLeft(text, scheduleEs)).toEqual([]);
  });

  it('says one class on the phone, and in the teacher’s week, in both languages @BR-LOC-001.7', async () => {
    await setup('teacher');
    http.expectOne('/api/v1/groups-schedules/mine').flush({ ...TEACHER, slots: [slot('a', 'MONDAY', '07:00', '07:45')] });
    await render();
    expect(screenText(el)).toContain('1 clase en 1 grupo por semana');
    expect(screenText(el)).not.toContain('1 clases');

    await speakEnglish();
    expect(screenText(el)).toContain('1 class in 1 group per week');
    expect(screenText(el)).toContain('Classes per group');
    expect(screenText(el)).not.toContain('1 classes');
    expect(spanishLeft(screenText(el), scheduleEs)).toEqual([]);
  });

  it.each([
    ['student', STUDENT, { group: null }, 'You don’t have a group yet. The schedule will show here once the school assigns one.'],
    ['student', STUDENT, {}, 'When the school publishes 7°A’s schedule, you’ll see it here.'],
    ['teacher', TEACHER, {}, 'Your classes will show here once the school sets up your groups’ schedules.'],
  ] as const)('has the empty states of a %s in English', async (audience, data, over, expected) => {
    await setup(audience);
    await speakEnglish();
    http.expectOne('/api/v1/groups-schedules/mine').flush({ ...data, ...over, slots: [] });
    await render();

    expect(screenText(el)).toContain(expected);
    expect(spanishLeft(screenText(el), scheduleEs)).toEqual([]);
  });

  it('says in English that the schedule couldn’t be loaded', async () => {
    await setup('student');
    await speakEnglish();
    http.expectOne('/api/v1/groups-schedules/mine').flush(null, { status: 500, statusText: 'Error' });
    await render();

    expect(screenText(el)).toContain('Couldn’t load the schedule');
    expect(screenText(el)).toContain('Try again in a few minutes.');
  });
});
