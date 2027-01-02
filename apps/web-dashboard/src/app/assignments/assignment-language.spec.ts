import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Toast } from '#/ui';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import AssignmentForm from './assignment-form';
import AssignmentSubmissionsList from './assignment-submissions-list';
import { assignmentsEn } from './i18n/assignments.en';
import { assignmentsEs } from './i18n/assignments.es';
import { ASSIGNMENTS_TEXTS } from './i18n/assignments.texts';

const COURSES = '/api/v1/courses/by-school/s1';
const TEACHERS = '/api/v1/teachers/by-organization/o1';
const GROUPS = '/api/v1/class-groups/by-course/c1';
const LIST = '/api/v1/assignment-submissions/students-for-assignment/a1';
const SPANISH = [
  differing(assignmentsEs.form, assignmentsEn.form),
  differing(assignmentsEs.review, assignmentsEn.review),
  differing(assignmentsEs.type, assignmentsEn.type),
];

const form = {
  [COURSES]: [{ id: 'c1', name: 'Art 7' }],
  [TEACHERS]: [{ id: 't1', name: 'Olga Ruiz' }],
  [GROUPS]: [
    { id: 'g1', name: '7A' },
    { id: 'g2', name: '7B' },
  ],
};
const student = (id: string, firstName: string, submission?: object) => ({
  id,
  firstName,
  fatherName: 'Gil',
  motherName: null,
  assignmentSubmissions: submission ? [submission] : [],
});
const handedIn = (reviewedAt: string | null = null) => ({
  id: 'sub1',
  reviewedAt,
  submittedAt: '2026-12-20T17:00:00Z',
  file: { id: 'f1', name: 'report.pdf', mimeType: 'application/pdf', size: 1536 },
});

describe('Creating and reviewing assignments in Spanish and English (LOC-001-S16)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(SPANISH.flatMap((spanish) => spanishLeft(screen(), spanish))).toEqual([]);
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
  async function render(component: Type<unknown>, answers: Record<string, unknown>, props: Record<string, unknown>) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(props)) fixture.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/assignments.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        {
          provide: Store,
          useValue: {
            currentSchoolId: signal('s1'),
            currentOrganizationId: signal('o1'),
            currentTeacher: signal({ id: 't1' }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(ASSIGNMENTS_TEXTS);
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  describe('the form', () => {
    const open = (answers: Record<string, unknown> = form) =>
      render(AssignmentForm, answers, { data: { courseId: 'c1' } });
    const component = () => fixture.componentInstance as AssignmentForm;
    // No `serve` here: it would take the request before the spec reads it.
    const send = async () => {
      (element().querySelector('form') as HTMLFormElement).requestSubmit();
      fixture.detectChanges();
    };

    it('reads in both languages and keeps what was typed when the language changes @FR-LOC-001.7', async () => {
      await open();
      shows('Tipo de asignación', 'Tarea', 'Práctica para la casa', 'Otra', 'Título', 'Publicar asignación');
      component().form.title().value.set('Reading');
      component().form.type().value.set('EXAM');
      component().form.groupDates[1].date().value.set('2099-03-02T08:00');
      await switchTo('en');
      shows(
        'Assignment type', 'Homework', 'Practice at home', 'Other', 'Title', 'Course', 'Teacher', 'Instructions',
        'Due date', 'Use the same date for all', 'Accept online submissions', 'Cancel', 'Publish assignment',
      );
      inEnglish();
      expect(component().form().value()).toMatchObject({ title: 'Reading', type: 'EXAM', courseId: 'c1' });
      expect(component().form.groupDates[1].date().value()).toBe('2099-03-02T08:00');
      http.expectNone('/api/v1/assignments');
    });

    it('says what is missing in the reader’s language', async () => {
      await open();
      await send();
      await serve(fixture, {});
      shows('El título es requerido');
      expect(toast.showError).toHaveBeenCalledWith('Revisa los campos marcados');
      await switchTo('en');
      shows('Enter a title');
      inEnglish();
    });

    it('publishes once on a double click, and says so', async () => {
      await open();
      await speakEnglish();
      component().form.title().value.set('Reading');
      await send();
      await send();
      http.expectOne('/api/v1/assignments').flush({});
      await serve(fixture, {});
      expect(toast.showSuccess).toHaveBeenCalledWith('Assignment published');
    });

    it.each([
      [500, 'Internal server error', 'Couldn’t create the assignment'],
      [403, 'You can only manage the assignments of your own courses', 'You can only manage the assignments of your own courses'],
    ])('says why publishing failed (%i), keeping the form', async (status, message, said) => {
      await open();
      await speakEnglish();
      component().form.title().value.set('Reading');
      await send();
      http.expectOne('/api/v1/assignments').flush({ message }, { status, statusText: 'x' });
      await serve(fixture, {});
      expect(toast.showError).toHaveBeenCalledWith(said);
      expect(component().form.title().value()).toBe('Reading');
    });

    it('offers to try a failed load again, and publishes nothing without the course’s groups', async () => {
      await open({ ...form, [GROUPS]: new Failure(500, { message: 'Boom' }) });
      await speakEnglish();
      await serve(fixture, {});
      shows('Couldn’t load the form’s information.', 'Try again');
      expect(screen()).not.toContain('Boom');
      expect(screen()).not.toContain('This course has no groups');
      component().form.title().value.set('Reading');
      await send();
      http.expectNone('/api/v1/assignments');
      button('Try again').click();
      await serve(fixture, form);
      shows('7A', '7B');
      expect(component().form.title().value()).toBe('Reading');
    });
  });

  describe('the submissions', () => {
    const students = [student('s1', 'Ana', handedIn()), student('s2', 'Beto', handedIn('2026-12-21T17:00:00Z')), student('s3', 'Carla')];
    const open = (answer: unknown = students) =>
      render(AssignmentSubmissionsList, { [LIST]: answer }, { assignmentId: 'a1' });

    it('reads in both languages @FR-LOC-001.7', async () => {
      await open();
      shows('Entregados', 'Pendientes', 'Buscar estudiante', 'Revisada', 'Marcar revisada', 'Quitar revisión', '1,5 KB'.replace(',', '.'));
      await switchTo('en');
      shows('Submitted', 'Pending', 'Search students', 'Reviewed', 'Mark as reviewed', 'Undo review', 'Submitted on', 'Download report.pdf');
      inEnglish();
    });

    it('reads an empty list in English', async () => {
      await speakEnglish();
      await open([]);
      shows('No students are enrolled in this course');
      inEnglish();
    });

    it('offers to try a failed load again', async () => {
      await speakEnglish();
      await open(new Failure(500, { message: 'Boom' }));
      shows('Couldn’t load the submissions');
      button('Try again').click();
      await serve(fixture, { [LIST]: students });
      shows('Gil');
    });

    it('marks a submission reviewed once on a double click, and says a failure in our words', async () => {
      await open();
      await speakEnglish();
      await serve(fixture, {});
      const mark = button('Mark as reviewed');
      mark.click();
      fixture.detectChanges();
      mark.click();
      const request = http.expectOne('/api/v1/assignment-submissions/sub1/review');
      expect(request.request.body).toEqual({ reviewed: true });
      request.flush({ message: 'Internal server error' }, { status: 500, statusText: 'x' });
      await serve(fixture, {});
      expect(toast.showError).toHaveBeenCalledWith('Couldn’t update the review.');
    });
  });
});
