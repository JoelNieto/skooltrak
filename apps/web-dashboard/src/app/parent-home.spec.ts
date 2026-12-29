import {
  ACCOUNT_STATUS_LABELS,
  ASSIGNMENT_TYPE_LABELS,
  ParentAccountResponse,
  ParentChildHomeResponse,
  ParentChildrenResponse,
  WORK_STATUS_LABELS,
} from '@/shared';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { I18n, provideI18n } from './core/i18n/i18n';
import { languageInterceptor } from './core/language.interceptor';
import { noticesEs } from './communication/i18n/notices.es';
import { familyEs } from './parent/i18n/family.es';
import ParentHome from './parent-home';
import { screenText, spanishLeft } from './testing/screen';

const CHILDREN = '/api/v1/home/parent/children';
const HOME = '/api/v1/home/parent/child/S1';
const ACCOUNT = `${HOME}/account`;
const POSTS = '/api/v1/communication/channels/recent';

const children: ParentChildrenResponse = {
  firstName: 'Carmen',
  defaultStudentId: 'S1',
  children: [
    { studentId: 'S1', name: 'Ana Pérez', organizationId: 'o', classGroup: { id: 'g', name: '7°A' }, school: { id: 's', name: 'Colegio' }, alertCount: 1 },
    { studentId: 'S2', name: 'Beto Pérez', organizationId: 'o', classGroup: null, school: { id: 's', name: 'Colegio' }, alertCount: 3 },
  ],
};
const course = { id: 'c', name: 'Mate 7', subjectName: 'Matemática' };
const child: ParentChildHomeResponse = {
  student: { id: 'S1', name: 'Ana Pérez', firstName: 'Ana', classGroup: null, school: { id: 's', name: 'Colegio' } },
  currencyCode: 'USD',
  alerts: [{ kind: 'ABSENCE', tone: 'danger', title: 'Alert title', detail: 'Alert detail', action: { label: 'Alert link', link: '/x' } }],
  kpis: {
    average: { value: 4.2, max: 5, delta: 0.3, previousPeriodName: 'T1' },
    attendance: { rate: 0.925, absences: 1, late: 2 },
    pending: { total: 3, overdue: 1 },
    balance: { amount: 100, overdue: 25 },
  },
  work: [{ assignmentId: 'a', title: 'Taller', type: 'HOMEWORK', course, dueAt: '2026-12-04T15:00:00Z', status: 'PENDIENTE', score: null }],
  recentGrades: [{ id: 'g', title: 'Prueba 1', course, score: 4.5, band: 'EXCELLENT', date: '2026-12-01T00:00:00Z' }],
  messages: [{ id: 't', title: 'Hilo', senderName: 'Luis', lastMessageAt: '2026-12-01T12:00:00Z', preview: 'Buenas', unread: true }],
};
const emptyChild: ParentChildHomeResponse = {
  ...child,
  alerts: [],
  kpis: {
    average: { value: null, max: null, delta: null, previousPeriodName: null },
    attendance: null,
    pending: { total: 0, overdue: 0 },
    balance: { amount: 0, overdue: 0 },
  },
  work: [],
  recentGrades: [],
  messages: [],
};
const account: ParentAccountResponse = {
  currencyCode: 'USD',
  status: 'VENCIDO',
  balance: 100,
  overdue: 25,
  nextCharge: { description: '', outstanding: 50, dueDate: '2026-12-30' },
  lastPayment: { amount: 25, paidAt: '2026-11-30' },
};

describe('ParentHome', () => {
  let fixture: ComponentFixture<ParentHome>;
  let http: HttpTestingController;
  let answers: Record<string, unknown>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => screenText(el());
  const failed = Symbol('failed');

  /** Renders and answers whatever the screen asks for, until it asks no more. */
  const settle = async () => {
    for (let i = 0; i < 12; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
      for (const request of http.match(() => true)) {
        const answer = answers[request.request.url.split('?')[0]];
        if (request.cancelled || answer === undefined) continue;
        if (answer === failed) request.flush(null, { status: 500, statusText: 'Error' });
        else request.flush(answer as object);
      }
    }
    fixture.detectChanges();
  };

  const render = async (over: Record<string, unknown> = {}) => {
    answers = { [CHILDREN]: children, [HOME]: child, [ACCOUNT]: account, [POSTS]: [], ...over };
    fixture = TestBed.createComponent(ParentHome);
    await settle();
  };

  const speakEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
  };

  /** Every Spanish text the screen could show: its own, the card's and the ones shared with the mobile app. */
  const spanish = () => [
    familyEs.home,
    { retry: familyEs.retry, choose: familyEs.chooseChild },
    noticesEs,
    [ASSIGNMENT_TYPE_LABELS, WORK_STATUS_LABELS, ACCOUNT_STATUS_LABELS].map((labels) =>
      Object.values(labels).map(({ label }) => label).filter((label) => label !== 'Quiz'),
    ),
    ['vence {{ d }}', 'venció {{ d }}', '{{ n }} ausencia', '{{ n }} tardanzas', 'Sin pagos vencidos', 'Gráfico por desarrollar'],
  ];

  beforeEach(async () => {
    // Lazy chunks: loaded up front so that `settle` is not racing their first transform.
    await Promise.all([import('./core/i18n/en'), import('./parent/i18n/family.en'), import('./communication/i18n/notices.en')]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'));
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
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
      'Hola, Carmen',
      'Esto es lo que necesitas saber de tus hijos hoy.',
      'Escribir a un docente',
      'Elegir hijo',
      '7°A · Colegio',
      '1 alerta',
      'Sin grupo · Colegio',
      '3 alertas',
      'Requiere tu atención · Ana',
      'Ver progreso',
      'Promedio del periodo',
      '+0.3 vs T1',
      'Asistencia',
      '1 ausencia · 2 tardanzas',
      'Entregas pendientes',
      '1 vencida',
      'Saldo',
      '$25.00 vencido',
      'Próximas tareas y evaluaciones',
      'Tarea',
      'Mate 7 · vence vie, 4 dic',
      'Pendiente',
      'Calificaciones recientes',
      'Prueba 1 · 1 dic',
      'Asistencia de diciembre',
      'Calendario de calor',
      'Un día por celda, coloreado por estado (presente, tarde, ausente, excusa); toca un día para ver cada clase',
      'Estado de cuenta',
      'Vencido',
      'Próximo cargo',
      'Cargo · vence mié, 30 dic',
      'Último pago',
      'lun, 30 nov',
      'Ver estado de cuenta',
      'Mensajes de docentes',
      'Ir a mensajes',
      'Sin leer',
      'Evolución de Ana',
      'Línea',
      'Promedio por periodo del estudiante frente a su grupo, con las bandas de aprobación y excelencia de su plan de estudio',
    ])
      expect(text()).toContain(expected);
  });

  it('has its empty states in Spanish @FR-LOC-001.7', async () => {
    await render({ [HOME]: emptyChild, [ACCOUNT]: { ...account, status: 'AL_DIA', nextCharge: null, lastPayment: null } });

    for (const expected of [
      'Todo al día',
      'No hay ausencias, tareas vencidas, notas bajas ni pagos pendientes.',
      'Este periodo',
      'Sin periodo activo',
      'Nada pendiente',
      'Al día con los pagos',
      'Sin entregas próximas',
      'Las tareas y evaluaciones de las próximas dos semanas aparecerán aquí.',
      'Sin calificaciones publicadas',
      'Las notas que publiquen sus docentes aparecerán aquí.',
      'Sin cargos pendientes',
      'Sin pagos registrados',
      'Sin mensajes',
      'Cuando un docente te escriba sobre Ana, el mensaje aparecerá aquí.',
    ])
      expect(text()).toContain(expected);
  });

  it('asks a guardian without children to link one', async () => {
    await render({ [CHILDREN]: { firstName: '', defaultStudentId: null, children: [] } });

    for (const expected of [
      'Hola',
      'Sin hijos vinculados',
      'Vincula a tus hijos con su código de matrícula para ver su progreso.',
      'Vincular hijo',
    ])
      expect(text()).toContain(expected);
  });

  it('reads in English @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();

    for (const expected of [
      'Hi, Carmen',
      'Here’s what you need to know about your children today.',
      'Write to a teacher',
      'Choose a child',
      '1 alert',
      'No group · Colegio',
      '3 alerts',
      'Needs your attention · Ana',
      'Period average',
      '+0.3 vs. T1',
      '1 absence · 2 late arrivals',
      'Work due',
      '1 overdue',
      '$25.00 overdue',
      'Upcoming assignments and assessments',
      'Homework',
      'Taller',
      'Mate 7 · due Fri, Dec 4',
      'Pending',
      'Prueba 1 · Dec 1',
      'Attendance in December',
      'Heat map',
      'Account statement',
      'Overdue',
      'Charge · due Wed, Dec 30',
      'Mon, Nov 30',
      'Messages from teachers',
      'Unread',
      'Ana’s progress over time',
      'School announcements',
      'No recent announcements',
    ])
      expect(text()).toContain(expected);
    expect(spanishLeft(text(), spanish())).toEqual([]);
  });

  it('@FR-LOC-001.7 has its empty states and its no-children state in English', async () => {
    await speakEnglish();
    await render({ [HOME]: emptyChild, [ACCOUNT]: { ...account, status: 'AL_DIA', nextCharge: null, lastPayment: null } });

    for (const expected of ['All caught up', 'This period', 'No active period', 'Nothing due', 'Payments up to date',
      'No pending charges', 'No payments recorded', 'When a teacher writes to you about Ana, the message will show here.'])
      expect(text()).toContain(expected);
    expect(spanishLeft(text(), spanish())).toEqual([]);

    await render({ [CHILDREN]: { firstName: '', defaultStudentId: null, children: [] } });
    expect(text()).toContain('No linked children');
    expect(text()).toContain('Link a child');
    expect(spanishLeft(text(), spanish())).toEqual([]);
  });

  it.each([
    [CHILDREN, 'No se pudieron cargar tus hijos.', 'Couldn’t load your children.'],
    [HOME, 'No se pudo cargar la información de tu hijo.', 'Couldn’t load your child’s information.'],
    [ACCOUNT, 'No se pudo cargar el estado de cuenta.', 'Couldn’t load the account statement.'],
    [POSTS, 'No pudimos cargar los avisos.', 'Couldn’t load the announcements.'],
  ])('says in the reader’s language that %s failed', async (url, es, en) => {
    await render({ [url]: failed });
    expect(text()).toContain(es);

    await speakEnglish();
    await render({ [url]: failed });
    expect(text()).toContain(en);
    expect(spanishLeft(text(), spanish())).toEqual([]);
  });

  it('@FR-LOC-001.2 asks for the alerts again on a switch, keeping the chosen child on screen meanwhile', async () => {
    await render();
    answers = { ...answers, [HOME]: undefined };
    await speakEnglish();
    fixture.detectChanges();
    TestBed.tick();

    const [again] = http.match(HOME).filter((r) => !r.cancelled);
    expect(again.request.headers.get('Accept-Language')).toBe('en');
    expect(text()).toContain('Alert title');
    expect(text()).toContain('Ana Pérez');

    again.flush({ ...child, alerts: [{ ...child.alerts[0], title: 'Unexcused absence' }] });
    await settle();
    expect(text()).toContain('Unexcused absence');
    expect(text()).not.toContain('Alert title');
  });
});
