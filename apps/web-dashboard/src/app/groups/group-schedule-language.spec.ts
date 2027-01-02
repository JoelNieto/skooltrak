import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Confirmation, Toast } from '#/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { scheduleEn } from '../schedule/i18n/schedule.en';
import { scheduleEs } from '../schedule/i18n/schedule.es';
import { SCHEDULE_TEXTS } from '../schedule/i18n/schedule.texts';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import GroupSchedule from './group-schedule';
import { groupsEn } from './i18n/groups.en';
import { groupsEs } from './i18n/groups.es';
import { GROUPS_TEXTS } from './i18n/groups.texts';

const ID = '11111111-1111-4111-8111-111111111111';
const SLOTS_URL = `/api/v1/groups-schedules/by-class-group/${ID}`;
const BUSY_URL = `${SLOTS_URL}/teacher-busy`;
const COURSES_URL = `/api/v1/courses/by-group/${ID}`;
const SAVE_URL = '/api/v1/groups-schedules';

// Sentences that are nearly all values would match English text around them; they are asserted one by one.
const { block: _block, ...scheduleWords } = scheduleEs;
const { block: _groupBlock, ...editorWords } = groupsEs.schedule;
const SPANISH = differing(
  { schedule: editorWords, scheduleForm: groupsEs.scheduleForm, words: scheduleWords },
  { schedule: groupsEn.schedule, scheduleForm: groupsEn.scheduleForm, words: scheduleEn },
);

const course = (id: string, name: string, teacherId: string, first: string) => ({
  id,
  name,
  code: name.slice(0, 3),
  shortName: name.slice(0, 3),
  color: null,
  teacherId,
  subject: { id: `s-${id}`, name, code: name.slice(0, 3) },
  teacher: { id: teacherId, user: { firstName: first, lastName: 'Paz' } },
});
const MAT = course('c-mat', 'Matemática', 't1', 'Luis');
const ART = course('c-art', 'Arte', 't2', 'Elena');
const slot = (id: string, c: typeof MAT, weekday: string, startTime: string, endTime: string, over: object = {}) => ({
  id,
  classGroupId: ID,
  courseId: c.id,
  course: c,
  weekday,
  startTime,
  endTime,
  location: 'Aula 12',
  remote: false,
  remoteLink: '',
  recess: false,
  ...over,
});
const SLOTS = [
  slot('a', MAT, 'MONDAY', '07:00', '08:30'),
  slot('b', ART, 'MONDAY', '12:30', '13:15', { remote: true, remoteLink: 'https://meet.example/x', location: '' }),
  slot('c', MAT, 'FRIDAY', '07:00', '08:30'),
];
const BUSY = [{ id: 'x', weekday: 'TUESDAY', startTime: '07:00', endTime: '08:00', teacherId: 't1', groupName: '7°C' }];

describe('A group’s schedule in Spanish and English (LOC-001-S16)', () => {
  let fixture: ComponentFixture<GroupSchedule>;
  let http: HttpTestingController;
  let canEdit = true;
  const toast = { showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() };
  const confirm = vi.fn();

  const element = () => fixture.nativeElement as HTMLElement;
  const clean = (text: string) => text.replace(/\u00a0/g, ' ');
  const screen = () => clean(screenText(element()));
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string, within: ParentNode = element()) =>
    [...within.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === label,
    ) as HTMLButtonElement;
  const drawer = () => element().querySelector('app-group-schedule-form') as HTMLElement;
  const settle = () => serve(fixture, {});
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
    await settle();
  };

  async function render(answers: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(GroupSchedule);
    fixture.componentRef.setInput('id', ID);
    fixture.componentRef.setInput('groupName', '7°B');
    await serve(fixture, { [SLOTS_URL]: SLOTS, [COURSES_URL]: [MAT, ART], [BUSY_URL]: BUSY, ...answers });
  }
  const click = async (label: string, within?: ParentNode) => {
    button(label, within).click();
    await settle();
  };
  const type = async (input: HTMLInputElement | HTMLSelectElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const times = () => [...drawer().querySelectorAll<HTMLInputElement>('input[type="time"]')];
  /** Fills the add form: the course, Tuesday (and any other day) and the times. */
  async function fill(courseId: string, days: string[], start: string, end: string) {
    await type(drawer().querySelector('select') as HTMLSelectElement, courseId);
    for (const day of days) (drawer().querySelector(`[aria-label="${day}"]`) as HTMLButtonElement).click();
    await type(times()[0], start);
    await type(times()[1], end);
  }
  const submit = async () => {
    (drawer().querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const posts = () => http.match((r) => r.url === SAVE_URL);

  beforeEach(async () => {
    canEdit = true;
    await Promise.all([import('../core/i18n/en'), import('./i18n/groups.en'), import('../schedule/i18n/schedule.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        { provide: Auth, useValue: { hasPermission: () => canEdit } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(GROUPS_TEXTS);
    await TestBed.inject(I18n).loadArea(SCHEDULE_TEXTS);
    for (const mock of [toast.showSuccess, toast.showError, toast.showWarning, confirm]) mock.mockReset();
    confirm.mockReturnValue(of(true));
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('reads the week and a class in both languages @FR-LOC-001.7', async () => {
    canEdit = false;
    await render();
    (element().querySelector('.schedule-block') as HTMLButtonElement).click();
    await settle();
    shows('Horario semanal', 'Sábado y domingo', 'Imprimir horario', 'Horas por semana', 'Ir al curso');
    shows('Matemática, Lunes 7:00 a. m. a 8:30 a. m.', '3 h 45 min en total');

    await switchTo('en');
    shows('Weekly schedule', 'Saturday and Sunday', 'Print schedule', 'Hours per week', 'Go to course');
    shows(
      'Selected class',
      'Matemática, Monday 7:00 AM to 8:30 AM',
      '3 h 45 min total',
      'Aula 12 · Luis Paz',
      'Online',
    );
    inEnglish();
  });

  it('names the editor, its review and the weekend in both languages', async () => {
    await render({
      [SLOTS_URL]: [...SLOTS, slot('d', ART, 'MONDAY', '07:15', '08:00')],
      // The same teacher is with another group while teaching this one on Friday.
      [BUSY_URL]: [...BUSY, { ...BUSY[0], id: 'y', weekday: 'FRIDAY' }],
    });
    await click('Editar');
    shows('Modo edición.', 'Revisión', 'Choque:', 'Pendiente:', 'Docente:');

    await switchTo('en');
    shows('Editing.', 'Review', 'Clash:', 'Teacher:', 'To do:', 'Add class', 'Add a class on Monday');
    shows('Matemática and Arte, Monday from 7:00 AM to 8:30 AM');
    shows('Luis Paz is also with 7°C');
    inEnglish();
    (element().querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await settle();
    shows('Saturday', 'Sunday', 'Add a class on Saturday');
    inEnglish();
  });

  it.each([
    [true, 'There’s no schedule for 7°B yet', 'Add the first class'],
    [false, 'There’s no schedule for 7°B yet', 'you’ll see it here.'],
  ])('says there is no schedule yet (editor: %s)', async (editor, title, text) => {
    canEdit = editor;
    await speakEnglish();
    await render({ [SLOTS_URL]: [] });
    shows(title, text);
    inEnglish();
  });

  it('says it is loading', async () => {
    await speakEnglish();
    await render({ [SLOTS_URL]: undefined });
    shows('Loading the schedule...');
    inEnglish();
  });

  it('offers to try a failed schedule again, without the server’s own words', async () => {
    await speakEnglish();
    await render({ [SLOTS_URL]: new Failure(500, { message: 'Boom' }) });
    shows('Couldn’t load the schedule.');
    expect(screen()).not.toContain('Boom');
    expect(screen()).not.toContain('Add the first class');
    inEnglish();
    button('Try again').click();
    await serve(fixture, { [SLOTS_URL]: SLOTS });
    shows('Matemática');
  });

  it('offers to load the courses and the teachers’ classes again, in the panel too', async () => {
    await speakEnglish();
    await render({ [COURSES_URL]: new Failure(500, { message: 'Boom' }) });
    await click('Edit');
    shows('Couldn’t load the courses and the teachers’ schedules.');
    await click('Add class');
    expect(screenText(drawer())).toContain('Couldn’t load the courses and the teachers’ schedules.');
    button('Try again', drawer()).click();
    await serve(fixture, { [COURSES_URL]: [MAT, ART], [BUSY_URL]: BUSY });
    expect(screen()).not.toContain('Couldn’t load');
    expect(drawer().querySelectorAll('option')).toHaveLength(3);
  });

  it('keeps the panel and what was typed when the language changes, and saves nothing @FR-LOC-001.7', async () => {
    await render();
    await click('Editar');
    await click('Agregar clase');
    await fill('c-art', ['Martes'], '09:00', '09:45');
    await type(drawer().querySelector('input[type="text"]') as HTMLInputElement, 'Aula 3');

    await switchTo('en');
    expect((drawer().querySelector('select') as HTMLSelectElement).value).toBe('c-art');
    expect(drawer().querySelector('[aria-label="Tuesday"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(times().map((i) => i.value)).toEqual(['09:00', '09:45']);
    expect((drawer().querySelector('input[type="text"]') as HTMLInputElement).value).toBe('Aula 3');
    shows('Add class', 'No clashes.', '7°B and Elena Paz are free on Tuesday from 9:00 AM to 9:45 AM.');
    shows('Location', 'In person', 'Add to schedule', 'Length: 45 min');
    inEnglish();
    expect(posts()).toEqual([]);

    await click('Online', drawer());
    shows('Class link', 'Students and families see it in the schedule at class time.');
    inEnglish();
  });

  it('asks for what is missing in the reader’s language', async () => {
    await speakEnglish();
    await render();
    await click('Edit');
    await click('Add class');
    await type(times()[0], '10:00');
    await type(times()[1], '09:00');
    await submit();
    await settle();
    shows('Choose a course', 'Choose at least one day', 'Must be later than the start');
    inEnglish();
    await switchTo('es');
    shows('Elige un curso', 'Elige al menos un día', 'Debe ser posterior al inicio');
  });

  it.each([
    [
      'a class of the group',
      'Monday',
      'c-art',
      '7°B already has Matemática on Monday from 7:00 AM to 8:30 AM.',
      '7°B ya tiene Matemática el lunes de 7:00 a. m. a 8:30 a. m.',
    ],
    [
      'the teacher’s other group',
      'Tuesday',
      'c-mat',
      'Luis Paz is with 7°C on Tuesday from 7:00 AM to 8:00 AM.',
      'Luis Paz está con 7°C el martes de 7:00 a. m. a 8:00 a. m.',
    ],
  ])('warns of a clash with %s in both languages', async (_, day, courseId, english, spanish) => {
    await speakEnglish();
    await render();
    await click('Edit');
    await click('Add class');
    await fill(courseId, [day], '07:15', '07:45');
    shows('Schedule clash.', english);
    expect((drawer().querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    inEnglish();
    await switchTo('es');
    shows('Choque de horario.', spanish);
  });

  it('saves once on a double click, and its undo follows the language', async () => {
    await speakEnglish();
    await render();
    await click('Edit');
    await click('Add class');
    await fill('c-art', ['Tuesday'], '09:00', '09:45');
    await submit();
    await submit();
    const sent = posts();
    expect(sent).toHaveLength(1);
    expect((drawer().querySelector('button[type="submit"]') as HTMLButtonElement).getAttribute('aria-busy')).toBe(
      'true',
    );
    sent[0].flush({ id: 'new' });
    await serve(fixture, { [SLOTS_URL]: SLOTS, [BUSY_URL]: BUSY });
    shows('Class added to the schedule', 'Undo');
    await switchTo('es');
    shows('Clase agregada al horario', 'Deshacer');
    expect(posts()).toEqual([]);
  });

  it.each([
    [409, { message: '7°B already has a class then' }, '7°B already has a class then'],
    [500, null, 'Couldn’t save the schedule'],
    [0, null, 'Couldn’t save the schedule'],
  ])('tells a refusal or a failure in plain words (%i)', async (status, body, told) => {
    await speakEnglish();
    await render();
    await click('Edit');
    await click('Add class');
    await fill('c-art', ['Tuesday'], '09:00', '09:45');
    await submit();
    posts()[0].flush(body, { status, statusText: 'Error' });
    await settle();
    expect(toast.showError).toHaveBeenCalledWith(`Tuesday: ${told}`);
    // The panel stays with what was typed.
    expect(times()[0].value).toBe('09:00');
  });

  it('asks before deleting, and offers to undo, in the reader’s language', async () => {
    await speakEnglish();
    await render();
    await click('Edit');
    (element().querySelector('.schedule-block') as HTMLButtonElement).click();
    await settle();
    shows('Edit', 'Duplicate', 'Delete');
    inEnglish();
    // Not `click`: settling would take the request before it can be answered.
    button('Delete').click();
    const asked = confirm.mock.calls[0][0];
    expect(clean(asked.message)).toBe(
      'Matemática, Monday from 7:00 AM to 8:30 AM. Only this block of the week is removed. The course, its assignments and its grades don’t change.',
    );
    expect([asked.title, asked.confirmText]).toEqual(['Delete this class from the schedule?', 'Delete']);
    await serve(fixture, { [`${SAVE_URL}/a`]: {}, [SLOTS_URL]: SLOTS.slice(1), [BUSY_URL]: BUSY });
    shows('Matemática deleted from the schedule');
  });

  it('explains a drag that clashes, and does not move the class', async () => {
    await speakEnglish();
    await render();
    await click('Edit');
    const component = fixture.componentInstance as unknown as {
      drag: { set(value: object): void };
      onPointerUp(): void;
    };
    component.drag.set({ id: 'b', kind: 'move', moved: true, weekday: 'MONDAY', start: 7 * 60, end: 7 * 60 + 45 });
    await settle();
    shows('You can’t drop it here.', '7°B already has Matemática on Monday from 7:00 AM to 8:30 AM.');
    shows('Drop the class on a free slot or press Esc to cancel.', 'Clashes with Matemática');
    inEnglish();
    component.onPointerUp();
    await settle();
    expect(clean(toast.showWarning.mock.calls[0][0])).toBe(
      'Not moved: 7°B already has Matemática on Monday from 7:00 AM to 8:30 AM.',
    );
    expect(posts()).toEqual([]);
  });
});
