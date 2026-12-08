import { DirectConversationDetail } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Haptics } from '../core/haptics';
import { DirectDetailsSheet } from './direct-details-sheet';

const REPORT = '/api/v1/communication/direct/d1/report';

function conversation(overrides: Partial<DirectConversationDetail> = {}): DirectConversationDetail {
  return {
    id: 'd1',
    kind: 'TEACHER',
    organizationId: 'org-a',
    counterpart: { id: 't', name: 'Tomás Docente', imageUrl: null, color: null },
    subject: null,
    inboxStatus: null,
    category: null,
    school: null,
    student: { id: 'st1', name: 'Sofía Herrera', group: '6.° A', imageUrl: null, color: null },
    lastMessageAt: '2026-12-01T10:00:00Z',
    lastMessagePreview: null,
    lastFromCounterpart: true,
    unread: 0,
    counterpartLabel: 'Consejero/a de 6.° A, Ciencias',
    side: 'PARENT',
    reported: false,
    open: true,
    officeHours: null,
    startedBy: 'ME',
    startedAt: '2026-12-01T09:00:00Z',
    messageCount: 12,
    studentCourses: [],
    messages: [],
    ...overrides,
  };
}

const school = { id: 's1', name: 'Colegio San Agustín', logoUrl: null, primaryColor: null };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** COM-006-S07: Detalles and Reportar in the phone's sheet (FR .14, BR .4, .6). */
describe('DirectDetailsSheet (COM-006-S07)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<DirectDetailsSheet>;
  let el: HTMLElement;
  const haptics = { light: vi.fn(), success: vi.fn(), error: vi.fn(), selection: vi.fn() };
  const reported = vi.fn();

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await flush();
    }
  }

  async function show(c: DirectConversationDetail, offline = false): Promise<void> {
    TestBed.configureTestingModule({
      imports: [DirectDetailsSheet],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: Haptics, useValue: haptics }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DirectDetailsSheet);
    fixture.componentRef.setInput('conversation', c);
    fixture.componentRef.setInput('school', school);
    fixture.componentRef.setInput('offline', offline);
    fixture.componentRef.setInput('open', true);
    fixture.componentInstance.reported.subscribe(reported);
    el = fixture.nativeElement as HTMLElement;
    await settle();
  }

  const q = <T extends HTMLElement = HTMLElement>(testid: string) => el.querySelector<T>(`[data-testid="${testid}"]`);
  const text = (testid: string) => q(testid)?.textContent?.replace(/\s+/g, ' ').trim();
  const radios = () => [...el.querySelectorAll<HTMLButtonElement>('ui-option-row button[role="radio"]')];
  const pick = async (label: string) => {
    radios()
      .find((r) => r.textContent?.includes(label))
      ?.click();
    await settle();
  };
  const type = async (value: string) => {
    const box = el.querySelector<HTMLTextAreaElement>('[data-testid="report-form"] textarea');
    if (!box) throw new Error('no text box');
    box.value = value;
    box.dispatchEvent(new Event('input'));
    await settle();
  };
  const unfold = async () => {
    q('report-open')?.click();
    await settle();
  };

  beforeEach(() => {
    Object.values(haptics).forEach((f) => f.mockClear());
    reported.mockClear();
  });
  afterEach(() => http.verify());

  describe('content', () => {
    it('@FR-COM-006.14 a parent sees the large avatar, name, label, child with group and school, and Conversación', async () => {
      await show(conversation());
      expect(el.querySelector('dialog')?.getAttribute('open')).not.toBeNull();
      expect(text('details-name')).toBe('Tomás Docente');
      expect(text('counterpart-label')).toBe('Consejero/a de 6.° A, Ciencias');
      // 72 px, decorative.
      expect(el.querySelector('mob-row-avatar.face')?.getAttribute('aria-hidden')).toBe('true');
      expect(text('details-about')).toContain('Sobre Sofía Herrera');
      expect(text('details-child')).toBe('Sofía Herrera');
      expect(text('details-group')).toBe('6.° A');
      expect(text('details-school-name')).toBe('Colegio San Agustín');
      expect(text('started-by')).toMatch(/^Iniciada por ti el /);
      expect(text('message-count')).toBe('12 mensajes');
      expect(q('student-courses')).toBeNull();
      expect(text('details-done')).toBe('Listo');
    });

    it('says "Iniciada por {nombre}" and one message in the singular', async () => {
      await show(conversation({ startedBy: 'COUNTERPART', messageCount: 1 }));
      expect(text('started-by')).toMatch(/^Iniciada por Tomás Docente el /);
      expect(text('message-count')).toBe('1 mensaje');
    });

    it('@FR-COM-006.7 staff see "Tus cursos con {niño}: …" only when there are courses', async () => {
      await show(conversation({ side: 'STAFF', studentCourses: ['Ciencias', 'Matemáticas'], counterpartLabel: 'Acudiente · Colegio San Agustín' }));
      expect(text('student-courses')).toBe('Tus cursos con Sofía Herrera: Ciencias, Matemáticas');
      TestBed.resetTestingModule();
      await show(conversation({ side: 'STAFF', studentCourses: [] }));
      expect(q('student-courses')).toBeNull();
    });

    it('shows no label line without a label, and no "Sobre" without a child', async () => {
      await show(conversation({ counterpartLabel: null, student: null }));
      expect(q('counterpart-label')).toBeNull();
      expect(q('details-about')).toBeNull();
    });

    it('shows the office hours only for a parent writing to a teacher', async () => {
      await show(conversation({ officeHours: 'Lunes y miércoles 3:00 pm' }));
      expect(text('details-office-hours')).toContain('Lunes y miércoles 3:00 pm');
      TestBed.resetTestingModule();
      await show(conversation({ officeHours: 'Lunes y miércoles 3:00 pm', side: 'STAFF' }));
      expect(q('details-office-hours')).toBeNull();
      TestBed.resetTestingModule();
      await show(conversation({ officeHours: null }));
      expect(q('details-office-hours')).toBeNull();
      TestBed.resetTestingModule();
      await show(conversation({ kind: 'SCHOOL_INBOX', officeHours: 'Lunes' }));
      expect(q('details-office-hours')).toBeNull();
    });

    it('@BR-COM-006.2 a parent’s inbox shows the school’s crest and name, the category, "Iniciada por la escuela", and no handler', async () => {
      await show(
        conversation({
          kind: 'SCHOOL_INBOX',
          counterpart: { id: 'school-staff', name: 'Personal de la escuela', imageUrl: 'https://cdn.test/handler.jpg', color: 'hsl(10, 70%, 70%)' },
          school: { id: 's1', name: 'Colegio San Agustín', logoUrl: 'https://cdn.test/logo.png', primaryColor: '#123456' },
          counterpartLabel: 'Documentos',
          startedBy: 'COUNTERPART',
        }),
      );
      expect(text('details-name')).toBe('Colegio San Agustín');
      expect(text('counterpart-label')).toBe('Documentos');
      expect(text('started-by')).toMatch(/^Iniciada por la escuela el /);
      expect(el.querySelector('mob-row-avatar.face mob-school-crest img')?.getAttribute('src')).toBe('https://cdn.test/logo.png');
      expect(el.querySelector('mob-row-avatar.face img[src="https://cdn.test/handler.jpg"]')).toBeNull();
      expect(el.textContent).not.toContain('Personal de la escuela');
    });
  });

  describe('Reportar (BR .4: inside the same sheet)', () => {
    it('@FR-COM-006.14 unfolds the form with the reasons, the note and the focus on the first reason, and folds back with Cancelar', async () => {
      await show(conversation());
      const button = q('report-open');
      expect(button?.getAttribute('aria-expanded')).toBe('false');
      expect(q('report-form')).toBeNull();
      expect(el.querySelectorAll('dialog')).toHaveLength(1);

      await unfold();
      expect(q('report-open')?.getAttribute('aria-expanded')).toBe('true');
      expect(el.querySelectorAll('dialog')).toHaveLength(1);
      expect(el.querySelector('#direct-details-what')?.textContent).toContain('¿Qué pasó?');
      expect(radios().map((r) => r.textContent?.trim())).toEqual(['Lenguaje inapropiado', 'Acoso o amenazas', 'Otro motivo']);
      expect(el.querySelector('[uiOptionGroup]')?.getAttribute('role')).toBe('radiogroup');
      expect(text('report-form')).toContain('La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre.');
      expect(document.activeElement).toBe(radios()[0]);
      // The footer is now Cancelar and Enviar reporte, disabled until a reason is chosen.
      expect(text('report-cancel')).toBe('Cancelar');
      expect(text('report-send')).toBe('Enviar reporte');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(true);
      expect(q('details-done')).toBeNull();

      await pick('Acoso o amenazas');
      expect(radios()[1].getAttribute('aria-checked')).toBe('true');
      q('report-cancel')?.click();
      await settle();
      expect(q('report-form')).toBeNull();
      expect(q('report-open')?.getAttribute('aria-expanded')).toBe('false');
      expect(text('details-done')).toBe('Listo');
      // Unfolding again starts clean.
      await unfold();
      expect(radios().every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    });

    it('pressing Reportar conversación again folds the form', async () => {
      await show(conversation());
      await unfold();
      await unfold();
      expect(q('report-form')).toBeNull();
    });

    it('@BR-COM-006.6 Otro motivo keeps Enviar reporte disabled until there is text, which is at most 500 characters', async () => {
      await show(conversation());
      await unfold();
      await pick('Otro motivo');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(true);
      expect(el.querySelector('textarea')?.getAttribute('maxlength')).toBe('500');
      await type('   ');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(true);
      await type('Tono inadecuado');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(false);
      expect(text('report-form')).toContain('15/500');
      await type('x'.repeat(501));
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(true);
      await type('x'.repeat(500));
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(false);
    });

    it('another reason is valid without text', async () => {
      await show(conversation());
      await unfold();
      await pick('Lenguaje inapropiado');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(false);
    });

    it('@BR-COM-006.6 sends the label alone, or "label: text" with the trimmed text', async () => {
      await show(conversation());
      await unfold();
      await pick('Acoso o amenazas');
      q('report-send')?.click();
      await settle();
      let req = http.expectOne(REPORT);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ reason: 'Acoso o amenazas' });
      req.flush({}, { status: 400, statusText: 'Bad Request' });
      await settle();

      await pick('Otro motivo');
      await type('  Tono inadecuado ');
      q('report-send')?.click();
      await settle();
      req = http.expectOne(REPORT);
      expect(req.request.body).toEqual({ reason: 'Otro motivo: Tono inadecuado' });
      req.flush({});
      await settle();
    });

    it('@FR-COM-006.14 on success: success haptic, folds back to Reportada with no report button, and tells the view', async () => {
      await show(conversation());
      await unfold();
      await pick('Lenguaje inapropiado');
      q('report-send')?.click();
      await settle();
      http.expectOne(REPORT).flush({});
      await settle();

      expect(haptics.success).toHaveBeenCalledTimes(1);
      expect(haptics.error).not.toHaveBeenCalled();
      expect(reported).toHaveBeenCalledTimes(1);
      expect(text('details-reported')).toContain('Reportada');
      expect(q('report-open')).toBeNull();
      expect(q('report-form')).toBeNull();
      expect(text('details-done')).toBe('Listo');
    });

    it('is busy while sending, and cannot be sent twice', async () => {
      await show(conversation());
      await unfold();
      await pick('Lenguaje inapropiado');
      q('report-send')?.click();
      await settle();
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(true);
      q('report-send')?.click();
      await settle();
      http.expectOne(REPORT).flush({});
      await settle();
    });

    it('a 4xx answer keeps the form and shows the server’s words in an alert above the buttons', async () => {
      await show(conversation());
      await unfold();
      await pick('Lenguaje inapropiado');
      q('report-send')?.click();
      await settle();
      http.expectOne(REPORT).flush({ message: 'Esta conversación ya fue reportada' }, { status: 409, statusText: 'Conflict' });
      await settle();

      const alert = q('report-error');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(alert?.textContent).toContain('Esta conversación ya fue reportada');
      expect(haptics.error).toHaveBeenCalledTimes(1);
      expect(haptics.success).not.toHaveBeenCalled();
      expect(reported).not.toHaveBeenCalled();
      expect(q('report-form')).not.toBeNull();
      expect(radios()[0].getAttribute('aria-checked')).toBe('true');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(false);
      expect(q('details-reported')).toBeNull();
    });

    it('any other failure says "No se pudo enviar. Intenta de nuevo."', async () => {
      await show(conversation());
      await unfold();
      await pick('Lenguaje inapropiado');
      q('report-send')?.click();
      await settle();
      http.expectOne(REPORT).flush('boom', { status: 500, statusText: 'Server Error' });
      await settle();
      expect(text('report-error')).toContain('No se pudo enviar. Intenta de nuevo.');
      expect(q('report-form')).not.toBeNull();
    });

    it('@FR-MOB-005.16 offline disables Enviar reporte and says why', async () => {
      await show(conversation(), true);
      await unfold();
      await pick('Lenguaje inapropiado');
      expect(q<HTMLButtonElement>('report-send')?.disabled).toBe(true);
      expect(text('report-offline')).toBe('Sin conexión: podrás hacerlo cuando vuelvas a tener señal.');
      q('report-send')?.click();
      await settle();
      http.expectNone(REPORT);
    });

    it('@FR-COM-006.14 an already reported conversation shows Reportada from the start, without the report button', async () => {
      await show(conversation({ reported: true }));
      expect(text('details-reported')).toContain('Reportada');
      expect(q('report-open')).toBeNull();
      expect(text('details-done')).toBe('Listo');
    });

    it('closing the sheet by any route leaves nothing of the form behind', async () => {
      await show(conversation());
      await unfold();
      await pick('Otro motivo');
      await type('Algo');
      fixture.componentRef.setInput('open', false);
      await settle();
      // The sheet's exit animation ends (here, its timer) and `closed` resets the form.
      await new Promise((resolve) => setTimeout(resolve, 350));
      fixture.componentRef.setInput('open', true);
      await settle();
      expect(q('report-form')).toBeNull();
      expect(q('report-open')?.getAttribute('aria-expanded')).toBe('false');
      await unfold();
      expect(el.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('');
    });
  });

  it('@FR-COM-006.14 Listo closes the sheet', async () => {
    await show(conversation());
    q('details-done')?.click();
    await settle();
    expect(fixture.componentInstance.open()).toBe(false);
  });
});
