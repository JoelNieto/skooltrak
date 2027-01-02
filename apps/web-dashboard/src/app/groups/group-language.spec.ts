import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Toast } from '#/ui';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { SCHEDULE_TEXTS } from '../schedule/i18n/schedule.texts';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import Group from './group';
import GroupHabits from './group-habits';
import GroupHome from './group-home';
import Groups from './groups';
import { groupsEn } from './i18n/groups.en';
import { groupsEs } from './i18n/groups.es';
import { GROUPS_TEXTS } from './i18n/groups.texts';

const LIST = '/api/v1/class-groups';
const GROUP = '/api/v1/class-groups/11111111-1111-4111-8111-111111111111';
const GROUP_ID = GROUP.split('/').pop() as string;
const DUE = '/api/v1/assignments/dates/by-school';
const CHANNELS = '/api/v1/communication/channels';
const PHOTOS = '/api/v1/students/photo-urls';
const PERIODS = '/api/v1/periods';
const METRICS = '/api/v1/habit-metrics';
const BY_GROUP = '/api/v1/habit-evaluations/by-group';
const SAVE = '/api/v1/habit-evaluations';
// A class block's name is nearly all values, and would match English text around it.
const { block: _block, ...schedule } = groupsEs.schedule;
const SPANISH = differing({ ...groupsEs, schedule }, groupsEn);
const SCHEDULE = `/api/v1/groups-schedules/by-class-group/${GROUP_ID}`;
const scheduleAnswers = {
  [SCHEDULE]: [],
  [`${SCHEDULE}/teacher-busy`]: [],
  [`/api/v1/courses/by-group/${GROUP_ID}`]: [],
};

const student = (id: string, firstName: string, enrollmentStatus = 'ACTIVE') => ({
  id,
  firstName,
  fatherName: 'Vega',
  documentId: `8-${id}`,
  enrollmentStatus,
  user: null,
});
const group = (over: object = {}) => ({
  id: GROUP_ID,
  name: '7°B',
  schoolId: 's1',
  studyPlan: { name: 'Plan 7', degree: { name: 'Premedia' } },
  teacher: null,
  students: [student('1', 'Nora'), student('2', 'Omar', 'RETIRED')],
  courses: [{ id: 'c1', name: 'Arte', code: 'ART', subject: { name: 'Arte' }, teacher: null }],
  ...over,
});
const habitAnswers = {
  [PERIODS]: [{ id: 'p1', name: 'Trimestre 1', year: 2026 }],
  [METRICS]: [{ id: 'm1', name: 'Puntualidad', active: true }],
  [PHOTOS]: {},
};

describe('Groups and habits in Spanish and English (LOC-001-S16)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element()).replace(/\u00a0/g, ' ');
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === label,
    ) as HTMLButtonElement;
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
    await serve(fixture, {});
  };
  async function render(component: Type<unknown>, answers: Record<string, unknown>, props: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(props)) fixture.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/groups.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 'u1' }),
            hasPermission: () => true,
            isAdmin: () => true,
            isTeacher: () => false,
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(GROUPS_TEXTS);
    await TestBed.inject(I18n).loadArea(SCHEDULE_TEXTS);
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const list = (data: object[]) => ({ data, meta: { total: data.length, page: 1, pageSize: 10, totalPages: 1 } });

  it('reads the list in both languages @FR-LOC-001.7', async () => {
    await render(Groups, { [LIST]: list([{ ...group(), teacher: { name: 'Hugo Paz' }, createdAt: '2026-12-01' }]) });
    shows('Grupos', 'Buscar grupo', '1 grupo', 'Profesor', 'Plan de estudio', 'Fecha de creación');
    await switchTo('en');
    shows('Groups', 'Search for a group', '1 group', 'Homeroom teacher', 'Study plan', 'Created', '7°B');
    inEnglish();
  });

  it('offers to try a failed list again', async () => {
    await speakEnglish();
    await render(Groups, { [LIST]: new Failure(500, { message: 'Boom' }) });
    expect(screen()).not.toContain('Boom');
    button('Try again').click();
    await serve(fixture, { [LIST]: list([]) });
    shows('There are no groups yet');
    inEnglish();
  });

  describe('a group', () => {
    const page = (answers: Record<string, unknown> = {}) =>
      render(Group, { [GROUP]: group(), [DUE]: [], [CHANNELS]: [], ...scheduleAnswers, ...habitAnswers, ...answers }, { id: GROUP_ID });
    const open = async (tab: string) => {
      button(tab).click();
      await serve(fixture, habitAnswers);
    };

    it('reads every section in both languages and titles the tab with its name', async () => {
      await page();
      shows('Consejero:', 'Sin asignar', '2 estudiantes', 'Inicio', 'Entregas de la semana', 'Canal del grupo');
      expect(TestBed.inject(Title).getTitle()).toBe('7°B | Skooltrak');
      await switchTo('en');
      shows('Homeroom teacher:', 'Unassigned', '2 students', 'Message the group', 'Due this week');
      shows('Nothing is due this week.', 'This group doesn’t have a channel yet.');
      shows('Weekly schedule', 'There’s no schedule for 7°B yet');
      inEnglish();
      await open('Students');
      shows('Search by name or ID number', 'Withdrawn', 'Nora Vega');
      inEnglish();
      await open('Courses');
      shows('1 course', 'No teacher', 'Arte');
      inEnglish();
      await open('Habits and attitudes');
      shows('Period', 'Evaluation criterion', 'Choose a period', 'Trimestre 1 - 2026', 'Puntualidad');
      inEnglish();
    });

    it('keeps a search when the language changes @FR-LOC-001.7', async () => {
      await page();
      await open('Estudiantes');
      const search = element().querySelector('input[type="search"]') as HTMLInputElement;
      search.value = 'omar';
      search.dispatchEvent(new Event('input'));
      await switchTo('en');
      expect(search.value).toBe('omar');
      shows('1 match', 'Omar Vega');
    });

    it.each([403, 404])('says a group it can’t read isn’t found (%i)', async (status) => {
      await speakEnglish();
      await page({ [GROUP]: new Failure(status, { message: 'Boom' }) });
      shows('Group not found.');
      expect(screen()).not.toContain('Boom');
    });

    it('offers to try a failed group again', async () => {
      await speakEnglish();
      await page({ [GROUP]: new Failure(500, { message: 'Boom' }) });
      shows('Couldn’t load the group.');
      button('Try again').click();
      await serve(fixture, { [GROUP]: group(), [DUE]: [], [CHANNELS]: [] });
      shows('7°B');
    });

    it('offers to try what is due and the channel again', async () => {
      await speakEnglish();
      await page({ [DUE]: new Failure(500, { message: 'Boom' }), [CHANNELS]: new Failure(500, { message: 'Boom' }) });
      shows('Couldn’t load what is due.', 'Couldn’t load the channel.');
      expect(screen()).not.toContain('Boom');
      element()
        .querySelectorAll<HTMLButtonElement>('[role="alert"] button')
        .forEach((retry) => retry.click());
      await serve(fixture, { [DUE]: [], [CHANNELS]: [] });
      shows('Nothing is due this week.', 'This group doesn’t have a channel yet.');
      shows('Weekly schedule', 'There’s no schedule for 7°B yet');
    });
  });

  describe('habits', () => {
    const component = () => fixture.componentInstance as GroupHabits;
    const habits = (answers: Record<string, unknown> = {}) =>
      render(GroupHabits, { ...habitAnswers, ...answers }, { groupId: GROUP_ID, students: group().students });
    const choose = async (answer: unknown = []) => {
      component().selectedPeriodId.set('p1');
      component().selectedMetricId.set('m1');
      component().onSelectionChange();
      await serve(fixture, { [BY_GROUP]: answer });
    };
    const rate = (value: string) =>
      (element().querySelector(`input[name="eval-1"][value="${value}"]`) as HTMLInputElement).click();
    const comment = () => element().querySelector('tbody input[type="text"]') as HTMLInputElement;

    it('keeps what was entered when the language changes, and saves nothing @FR-LOC-001.7', async () => {
      await habits();
      await choose();
      shows('Leyenda:', 'Deficiente', 'Satisfactorio', 'Comentarios opcionales', 'Guardar cambios');
      rate('R');
      comment().value = 'Llega temprano';
      comment().dispatchEvent(new Event('input'));
      await switchTo('en');
      shows('Key:', 'Unsatisfactory', 'Fair', 'Satisfactory', 'Optional comments', 'Save changes');
      inEnglish();
      expect(comment().value).toBe('Llega temprano');
      expect((element().querySelector('input[name="eval-1"][value="R"]') as HTMLInputElement).checked).toBe(true);
      http.expectNone(SAVE);
    });

    it('saves once on a double click', async () => {
      await speakEnglish();
      await habits();
      await choose();
      rate('S');
      button('Save changes').click();
      component().saveAll();
      fixture.detectChanges();
      expect(button('Saving...').disabled).toBe(true);
      shows('Saving...');
      const request = http.expectOne(SAVE);
      expect(request.request.body.studentEvaluations).toEqual([{ studentId: '1', value: 'S', comments: null }]);
      request.flush({});
      expect(toast.showSuccess).toHaveBeenCalledWith('Evaluations saved');
    });

    it('asks for a rating before saving', async () => {
      await speakEnglish();
      await habits();
      await choose();
      component().saveAll();
      expect(toast.showError).toHaveBeenCalledWith('Evaluate at least one student before saving');
    });

    it.each([
      [403, 'You don’t have access', 'You don’t have access'],
      [500, 'Internal server error', 'Couldn’t save the evaluations'],
    ])('says why saving failed (%i) and keeps what was entered', async (status, message, said) => {
      await speakEnglish();
      await habits();
      await choose();
      rate('X');
      component().saveAll();
      http.expectOne(SAVE).flush({ message }, { status, statusText: 'x' });
      await serve(fixture, {});
      expect(toast.showError).toHaveBeenCalledWith(said);
      expect((element().querySelector('input[name="eval-1"][value="X"]') as HTMLInputElement).checked).toBe(true);
    });

    it('offers to try failed evaluations again, with no form to save over them', async () => {
      await speakEnglish();
      await habits();
      await choose(new Failure(500, { message: 'Boom' }));
      shows('Couldn’t load the evaluations.');
      expect(screen()).not.toContain('Boom');
      expect(button('Save changes')).toBeUndefined();
      button('Try again').click();
      await serve(fixture, { [BY_GROUP]: [] });
      shows('Nora Vega', 'Save changes');
    });

    it('shows a refusal in the API’s words, and our own after a switch', async () => {
      await speakEnglish();
      await habits();
      await choose(new Failure(403, { message: 'Not yours' }));
      shows('Not yours');
      await switchTo('es');
      shows('No se pudieron cargar las evaluaciones.');
    });

    it('offers to try the periods and criteria again', async () => {
      await speakEnglish();
      await habits({ [METRICS]: new Failure(500, { message: 'Boom' }) });
      shows('Couldn’t load the periods and criteria.');
      button('Try again').click();
      await serve(fixture, habitAnswers);
      shows('Puntualidad');
    });

    it('says when there are no criteria', async () => {
      await speakEnglish();
      await habits({ [METRICS]: [] });
      shows('No habit criteria are set up.');
      inEnglish();
    });
  });
});
