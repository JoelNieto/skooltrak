import { assignmentsEn } from './i18n/assignments.en';
import { assignmentsEs } from './i18n/assignments.es';
import { HttpBackend, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Toast } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import { Failure, serve } from '../testing/serve';
import Assignment from './assignment';

const ID = 'cmasg0000000000000000001';
const ONE = `/api/v1/assignments/${ID}`;
const BY_KEY = '/api/v1/assignments/by-key/ESP7-3';
const MINE = '/api/v1/assignment-submissions/mine';
const OWN_TEACHER = '/api/v1/teachers/me';
const LIST = `/api/v1/assignment-submissions/students-for-assignment/${ID}`;
const detail = {
  id: ID,
  key: 'ESP7-3',
  title: 'Lectura del capítulo 3',
  details: '<p>Lean y resuman.</p>',
  type: 'HOMEWORK',
  date: '2026-12-30T17:00:00Z',
  requireSubmission: true,
  course: { id: 'cmcrs0000000000000000001', name: 'Español 7°', color: 'BLUE', teacherId: 't1' },
  teacher: { firstName: 'Ana', fatherName: 'Pérez', userId: 'u1' },
  dates: [
    { id: 'd1', date: '2026-12-30T17:00:00Z', classGroup: { id: 'g1', name: '7°A' } },
    { id: 'd2', date: '2026-12-24T17:00:00Z', classGroup: { id: 'g2', name: '7°B' } },
  ],
  channel: { id: 'ch1', closesAt: null, archivedAt: null },
};

describe('Assignment, the screen', () => {
  let fixture: ComponentFixture<Assignment>;
  let role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const text = () => screenText(fixture.nativeElement);
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };

  const render = async (answers: Record<string, unknown> = { [ONE]: detail }, id = ID) => {
    fixture = TestBed.createComponent(Assignment);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Complete);
    await serve(fixture, {
      [MINE]: null,
      [LIST]: [],
      [OWN_TEACHER]: { id: 't1' },
      ...answers,
    });
  };

  beforeEach(() => {
    role = 'STUDENT';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'));
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            isAdmin: () => role === 'ADMIN',
            user: signal({ id: 'u1' }),
            isTeacher: () => role === 'TEACHER',
            isStudent: () => role === 'STUDENT',
            isParent: signal(false),
          },
        },
        {
          provide: Store,
          useValue: { currentSchool: signal({ timezone: 'America/Panama' }), currentSchoolId: signal(null) },
        },
        { provide: Toast, useValue: toast },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.lang = 'es';
  });

  it('reads in Spanish for a student @FR-LOC-001.7', async () => {
    await render();

    shows(
      'Inicio',
      'Asignaciones',
      'Tarea',
      'Clave de la asignación',
      'Copiar clave',
      'Lectura del capítulo 3',
      'Prof. Ana Pérez',
      'Entrega en línea',
      'Próxima entrega',
      'miércoles, 30 de diciembre',
      'Vence mañana',
      'Instrucciones',
      'Lean y resuman.',
      'Tu entrega',
      'Fechas por grupo',
      'Venció hace 5 días',
      'Preguntas',
      '¿Tienes dudas? Pregunta en el canal; todo el grupo ve las respuestas.',
      'Abrir el canal',
    );
  });

  it('has the staff’s and the bare assignment’s texts in Spanish @FR-LOC-001.7', async () => {
    role = 'TEACHER';
    await render({
      [ONE]: {
        ...detail,
        details: '',
        dates: [],
        date: '',
        channel: { ...detail.channel, archivedAt: '2026-12-01T00:00:00Z' },
      },
    });

    shows(
      'Entregas',
      'Sin fecha asignada.',
      'Fecha de entrega',
      'El docente no agregó instrucciones para esta asignación.',
      'El canal de preguntas ya cerró. Puedes leer las respuestas.',
      'Ver preguntas',
    );

    await render({ [ONE]: { ...detail, requireSubmission: false } });
    shows('Sin entrega en línea', 'Responde las dudas de los estudiantes en el canal de la asignación.');
  });

  describe('the submissions section', () => {
    const section = () => (fixture.nativeElement as Element).querySelector('app-assignment-submissions-list');
    /** The list requests made while rendering with these answers. */
    const renderAndCountListRequests = async (answers?: Record<string, unknown>) => {
      const open = vi.spyOn(TestBed.inject(HttpBackend), 'handle');
      await render({ [ONE]: detail, ...answers });
      return open.mock.calls.filter(([request]) => request.url === LIST).length;
    };

    it('is shown to an admin', async () => {
      role = 'ADMIN';
      expect(await renderAndCountListRequests({ [OWN_TEACHER]: new Failure(404) })).toBe(1);
      expect(section()).not.toBeNull();
    });

    it('is shown to the course’s own teacher', async () => {
      role = 'TEACHER';
      expect(await renderAndCountListRequests()).toBe(1);
      expect(section()).not.toBeNull();
    });

    it('is not shown or requested for another teacher', async () => {
      role = 'TEACHER';
      expect(await renderAndCountListRequests({ [OWN_TEACHER]: { id: 't2' } })).toBe(0);
      expect(section()).toBeNull();
      shows('Lectura del capítulo 3');
    });

    it('is not shown or requested while the caller’s teacher profile is unknown', async () => {
      role = 'TEACHER';
      expect(await renderAndCountListRequests({ [OWN_TEACHER]: new Failure(404) })).toBe(0);
      expect(section()).toBeNull();
    });

    it('is not shown or requested for a student', async () => {
      expect(await renderAndCountListRequests()).toBe(0);
      expect(section()).toBeNull();
    });
  });

  it('says a key was not found, in Spanish', async () => {
    await render({ [BY_KEY]: new Failure(404, { message: 'Asignación no encontrada' }) }, 'ESP7-3');

    shows('Asignación no encontrada', 'Puede que se haya eliminado o que no tengas acceso.');
  });

  const inEnglish = () => {
    expect(spanishLeft(text(), differing(assignmentsEs, assignmentsEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };

  it('reads in English, with what the school wrote untouched @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    shows(
      'Home',
      'Homework',
      'Assignment key',
      'Copy key',
      'Lectura del capítulo 3',
      'Español 7°',
      'Lean y resuman.',
      'Online submission',
      'Next due date',
      'Wednesday, December 30',
      'Due tomorrow',
      'Your submission',
      'Dates by group',
      'Was due 5 days ago',
      'Have a question? Ask in the channel; the whole group sees the answers.',
      'Open channel',
    );
    expect(text()).not.toContain('Prof.');
    inEnglish();
  });

  it('has the staff’s and the bare assignment’s texts in English', async () => {
    role = 'TEACHER';
    await speakEnglish();
    await render({
      [ONE]: {
        ...detail,
        details: '',
        dates: [],
        date: '',
        channel: { ...detail.channel, archivedAt: '2026-12-01T00:00:00Z' },
      },
    });

    shows('Submissions', 'No due date.', 'The teacher didn’t add instructions for this assignment.', 'View questions');
  });

  it('says a key was not found in English, whether it is missing or not theirs @FR-LOC-001.9', async () => {
    await speakEnglish();
    await render({ [BY_KEY]: new Failure(404, { message: 'Assignment not found' }) }, 'ESP7-3');

    shows('Assignment not found', 'It may have been deleted, or you may not have access.');
    inEnglish();
  });

  it('says why it could not be loaded, and our own line after a switch @FR-LOC-001.9', async () => {
    await render({ [ONE]: new Failure(403, { message: 'No tienes acceso a estas asignaciones' }) });
    shows('No tienes acceso a estas asignaciones', 'Reintentar');

    await speakEnglish();
    fixture.detectChanges();
    shows('Couldn’t load the assignment', 'Try again');
    expect(text()).not.toContain('No tienes acceso');
  });

  it('never shows a technical text for a failure without a reason, and retries', async () => {
    await speakEnglish();
    await render({ [ONE]: new Failure() });
    shows('Couldn’t load the assignment');
    expect(text()).not.toContain('Http failure');

    const retry = [...(fixture.nativeElement as Element).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Try again'),
    );
    retry?.click();
    await serve(fixture, { [ONE]: detail, [MINE]: null });
    shows('Lectura del capítulo 3');
  });
});
