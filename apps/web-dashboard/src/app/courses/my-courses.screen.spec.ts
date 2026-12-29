import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { screenText, spanishLeft } from '../testing/screen';
import { coursesEs } from './i18n/courses.es';
import MyCoursesPage from './my-courses';

const MINE = '/api/v1/courses/mine';
const CHANNELS = '/api/v1/communication/channels';

const course = (id: string, over: object = {}) => ({
  id,
  name: `Curso ${id}`,
  color: 'INDIGO',
  coverUrl: null,
  icon: null,
  subject: { name: 'Mat', icon: null, area: 'Ciencias' },
  teacher: { name: 'Luis Herrera', initials: 'LH', color: null },
  schedule: 'Lun · Aula 1',
  average: 4.5,
  band: 'AL_DIA',
  scale: { maximum: 5, minimumApproval: 3 },
  next: { assignmentId: 'a', title: 'Taller', dueAt: '2026-12-31T17:00:00Z', overdue: false },
  progress: { done: 1, total: 4 },
  ...over,
});
const mine = {
  timezone: 'America/Panama',
  periods: [],
  periodId: null,
  classGroup: { id: 'g', name: '7°A' },
  isCurrentPeriod: true,
  stats: { average: { value: 4.1, previous: 3.9, delta: 0.2 }, week: { due: 2, overdue: 1 }, done: 3, total: 8 },
  courses: [
    course('1'),
    course('2', {
      subject: { name: 'Art', icon: null, area: null },
      teacher: null,
      scale: null,
      average: null,
      band: null,
      next: { assignmentId: 'b', title: 'Tarde', dueAt: '2026-12-20T17:00:00Z', overdue: true },
    }),
    course('3', { subject: { name: 'His', icon: null, area: 'Artes' }, average: null, band: null, next: null }),
    course('4', { average: 2, band: 'EN_RIESGO', progress: { done: 0, total: 0 } }),
  ],
};
const channels = [
  { id: 'x', scope: 'COURSE', courseId: '1', archived: false, unread: 1 },
  { id: 'y', scope: 'COURSE', courseId: '2', archived: false, unread: 3 },
];

describe('MyCoursesPage, a student’s screen', () => {
  let fixture: ComponentFixture<MyCoursesPage>;
  let http: HttpTestingController;
  let answers: Record<string, unknown>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => screenText(el());

  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
      for (const request of http.match(() => true)) {
        const answer = answers[request.request.url];
        if (!request.cancelled && answer !== undefined) request.flush(answer as object);
      }
    }
    fixture.detectChanges();
  };

  const render = async (over: Record<string, unknown> = {}) => {
    answers = { [MINE]: mine, [CHANNELS]: channels, ...over };
    fixture = TestBed.createComponent(MyCoursesPage);
    await settle();
  };

  const speakEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
  };

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/courses.en')]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'));
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { isParent: signal(false), hasPermission: () => true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.lang = 'es';
  });

  it('reads in Spanish @FR-LOC-001.7', async () => {
    await render();

    for (const expected of [
      'Inicio',
      'Mis cursos',
      'Buscar...',
      'Buscar curso',
      'Resumen del periodo',
      'Promedio del periodo',
      '+0.2 frente al periodo anterior (3.9)',
      'Esta semana',
      '1 vencida',
      'Completadas',
      '3 de 8',
      'asignaciones del periodo',
      'Nuevo en canales',
      'en 2 cursos',
      'Filtrar por área',
      'Todas',
      'Otras',
      'Curso 1, Prof. Luis Herrera. Promedio 4.5, Al día. Próxima: Taller, Vence jue, 31 dic, 12:00\u00a0p.\u00a0m..'.replace(/\s+/g, ' '),
      '1 de 4 completadas. 1 mensaje nuevo.',
      'Curso 2. Escala de notas no configurada. Próxima: Tarde, Vencida desde dom, 20 dic. 1 de 4 completadas. 3 mensajes nuevos.',
      'Curso 3, Prof. Luis Herrera. Sin notas. Nada pendiente.',
      '1 nuevo',
      '3 nuevos',
      'Sin docente asignado',
      'Próxima entrega',
      'Vencida desde dom, 20 dic',
      'Nada pendiente',
      'Escala de notas no configurada',
      'Sin notas',
      'En riesgo',
    ])
      expect(text()).toContain(expected);

    const search = el().querySelector('input') as HTMLInputElement;
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(text()).toContain('No se encontraron cursos');
    expect(text()).toContain('Ningún curso coincide con la búsqueda.');
  });

  it('says nothing is new, and that channels failed', async () => {
    await render({ [CHANNELS]: [], [MINE]: { ...mine, stats: { ...mine.stats, week: { due: 0, overdue: 0 }, average: { value: null, previous: null, delta: null } } } });

    expect(text()).toContain('Nada nuevo');
    expect(text()).toContain('entregas esta semana');
    expect(text()).toContain('del periodo');
  });

  it.each([
    [{ id: 'g', name: '7°A' }, 'No tienes cursos inscritos', 'Cuando te inscriban en un curso, aparecerá aquí.'],
    [null, 'Aún no tienes grupo asignado', 'Tu colegio aún no te asigna a un grupo.'],
  ])('explains an empty list', async (classGroup, title, description) => {
    await render({ [MINE]: { ...mine, classGroup, courses: [] } });

    expect(text()).toContain(title);
    expect(text()).toContain(description);
  });

  it('reads in English, card labels included @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    for (const expected of [
      'Home',
      'My courses',
      'Search…',
      'Search courses',
      'Period summary',
      '+0.2 vs. the previous period (3.9)',
      '1 overdue',
      '3 of 8',
      'in 2 courses',
      'Filter by area',
      'All',
      'Ciencias',
      'Other',
      'Curso 1, taught by Luis Herrera. Average 4.5, On track. Next: Taller, Due Thu, Dec 31, 12:00 PM.',
      '1 of 4 completed. 1 new message.',
      'Curso 2. Grading scale not set up. Next: Tarde, Overdue since Sun, Dec 20. 1 of 4 completed. 3 new messages.',
      'No grades. Nothing due.',
      '1 new',
      '3 new',
      'No teacher assigned',
      'Next due',
      'At risk',
    ])
      expect(text()).toContain(expected);
    expect(spanishLeft(text(), coursesEs)).toEqual([]);

    const search = el().querySelector('input') as HTMLInputElement;
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(text()).toContain('No courses match your search.');
  });

  it('@FR-LOC-001.2 keeps the cards and the search on a switch while it asks again', async () => {
    await render();
    const search = el().querySelector('input') as HTMLInputElement;
    search.value = 'curso 1';
    search.dispatchEvent(new Event('input'));
    answers = { [CHANNELS]: channels };
    await speakEnglish();
    fixture.detectChanges();
    TestBed.tick();

    const [again] = http.match(MINE).filter((r) => !r.cancelled);
    expect(text()).toContain('Curso 1');
    expect(text()).not.toContain('Curso 3');
    again.flush({ ...mine, courses: [course('1', { schedule: 'Mon · Aula 1' })] });
    await settle();
    expect(text()).toContain('Mon · Aula 1');
    expect((el().querySelector('input') as HTMLInputElement).value).toBe('curso 1');
  });
});
