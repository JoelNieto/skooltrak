import { CommPerson, DirectConversationDetail, DirectConversationSummary, SCHOOL_STAFF } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { CommunicationApi } from './communication-api';
import { provideI18n } from '../core/i18n/i18n';
import Direct from './direct';
import { readDetailsOpen, writeDetailsOpen } from './direct-details';

const API = '/api/v1/communication/direct';

const teacher: CommPerson = { id: 'u-t', name: 'Tomás Rivas', imageUrl: null, color: null };
const parent: CommPerson = { id: 'u-p', name: 'Marta Herrera', imageUrl: null, color: null };
const student = { id: 'st-1', name: 'Sofía Herrera', group: '6.° A', imageUrl: null, color: null };
const crest = { id: 'S1', name: 'Colegio San Agustín', logoUrl: 'https://cdn/logo.png', primaryColor: '#0000ff' };

const summary = (over: Partial<DirectConversationSummary> = {}): DirectConversationSummary => ({
  id: 'D1',
  kind: 'TEACHER',
  organizationId: 'org-1',
  counterpart: parent,
  subject: null,
  inboxStatus: null,
  category: null,
  school: null,
  student,
  lastMessageAt: '2026-12-01T10:00:00Z',
  lastMessagePreview: 'Hola',
  lastFromCounterpart: false,
  unread: 0,
  counterpartLabel: 'Acudiente · Colegio San Agustín',
  ...over,
});
const detail = (over: Partial<DirectConversationDetail> = {}): DirectConversationDetail => ({
  ...summary(),
  side: 'STAFF',
  reported: false,
  open: true,
  officeHours: null,
  startedBy: 'ME',
  startedAt: '2026-11-30T09:00:00Z',
  messageCount: 12,
  studentCourses: [],
  messages: [],
  ...over,
});

/** `matchMedia` for a window of this width: only `(min-width: Npx)` queries. */
function setWidth(width: number) {
  window.matchMedia = ((query: string) => {
    const min = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
    return {
      matches: width >= min,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

const tick = () => new Promise((resolve) => setTimeout(resolve));
const sheetClosed = () => new Promise((resolve) => setTimeout(resolve, 350));

/** COM-006-S04 (FR .7 .8 .9 .11): Detalles, Reportar and Preferencias on the page. */
describe('Direct Detalles, Reportar and Preferencias', () => {
  let fixture: ComponentFixture<Direct>;
  let http: HttpTestingController;
  let el: HTMLElement;
  const api = {
    refreshUnread: vi.fn(),
    reportDirect: vi.fn(),
    directPreferences: vi.fn(),
    updateDirectPreferences: vi.fn(),
  };

  // jsdom has no modal <dialog> nor scrollTo: small stand-ins with the same contract.
  beforeAll(() => {
    Element.prototype.scrollTo = vi.fn() as never;
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    };
  });
  beforeEach(() => {
    localStorage.clear();
    Object.values(api).forEach((fn) => fn.mockReset());
    api.directPreferences.mockResolvedValue({ acceptsParentMessages: true, officeHours: 'Lunes 3 pm' });
    api.updateDirectPreferences.mockResolvedValue({ acceptsParentMessages: false, officeHours: null });
    api.reportDirect.mockResolvedValue({});
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  async function render(role: 'TEACHER' | 'PARENT', c: DirectConversationDetail, width = 1400) {
    setWidth(width);
    await TestBed.configureTestingModule({
      imports: [Direct],
      providers: [
        provideRouter([]),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CommunicationApi, useValue: api },
        { provide: Auth, useValue: { isParent: () => role === 'PARENT', isStudent: () => false, isTeacher: () => role === 'TEACHER', hasPermission: () => false, user: () => ({ id: 'me' }) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Direct);
    fixture.componentRef.setInput('id', 'D1');
    fixture.detectChanges();
    http.expectOne(API).flush([c]);
    http.expectOne(`${API}/D1`).flush(c);
    await tick();
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    return el;
  }

  const q = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(selector);
  const toggle = () => q<HTMLButtonElement>('[data-testid=details-toggle]') as HTMLButtonElement;
  const panel = () => q('[data-testid=details-panel]');
  const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const click = async (target: HTMLElement) => {
    target.click();
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();
  };

  describe('the panel (FR .7)', () => {
    it('has a Detalles button with aria-expanded and aria-controls, and opens and closes the panel @FR-COM-006.7', async () => {
      await render('TEACHER', detail(), 1400);
      expect(toggle().textContent).toContain('Detalles');
      expect(toggle().getAttribute('aria-controls')).toBe('direct-details');
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(panel()?.id).toBe('direct-details');

      await click(toggle());
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(panel()).toBeNull();

      await click(toggle());
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(panel()).not.toBeNull();
    });

    it('starts open from 1280 px and closed below, when nothing was stored @FR-COM-006.7', async () => {
      await render('TEACHER', detail(), 1280);
      expect(panel()).not.toBeNull();
      TestBed.resetTestingModule();
      await render('TEACHER', detail(), 1100);
      expect(panel()).toBeNull();
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
    });

    it('remembers what the user chose, per user, and the choice wins over the width @FR-COM-006.7', async () => {
      await render('TEACHER', detail(), 1400);
      await click(toggle());
      expect(localStorage.getItem('skooltrak.direct.details.me')).toBe('0');
      TestBed.resetTestingModule();
      await render('TEACHER', detail(), 1400);
      expect(panel()).toBeNull();

      TestBed.resetTestingModule();
      await render('TEACHER', detail(), 1100);
      await click(toggle());
      expect(localStorage.getItem('skooltrak.direct.details.me')).toBe('1');
      TestBed.resetTestingModule();
      await render('TEACHER', detail(), 1100);
      expect(panel()).not.toBeNull();
    });

    it('works when storage is unavailable @FR-COM-006.7', () => {
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      expect(readDetailsOpen('me')).toBeNull();
      expect(() => writeDetailsOpen('me', true)).not.toThrow();
      expect(readDetailsOpen(null)).toBeNull();
      get.mockRestore();
      set.mockRestore();
    });

    it('overlays the thread between 1024 and 1279 px and sits beside it from 1280 px @FR-COM-006.7', async () => {
      await render('TEACHER', detail(), 1100);
      await click(toggle());
      expect(panel()?.className).toContain('absolute');
      expect(panel()?.className).toContain('xl:static');
      expect(panel()?.className).toContain('w-75');
    });

    it('opens as a sheet below 1024 px, remembers nothing and shows the same content @FR-COM-006.7', async () => {
      await render('TEACHER', detail({ studentCourses: ['Ciencias'] }), 800);
      expect(panel()).toBeNull();
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(q('[data-testid=details-sheet]')).toBeNull();

      await click(toggle());
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(q('dialog[open] [data-testid=details-sheet]')).not.toBeNull();
      expect(text('[data-testid=details-sheet] [data-testid=student-courses]')).toBe('Tus cursos con Sofía Herrera: Ciencias');
      expect(localStorage.getItem('skooltrak.direct.details.me')).toBeNull();

      (q('dialog[open] button[aria-label="Cerrar"]') as HTMLButtonElement).click();
      await sheetClosed();
      fixture.detectChanges();
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(q('[data-testid=details-sheet]')).toBeNull();
    });
  });

  describe('the content (FR .7)', () => {
    it('shows a teacher the guardian, the child with their courses, who started it and the count @FR-COM-006.7', async () => {
      await render('TEACHER', detail({ studentCourses: ['Ciencias', 'Matemáticas'], startedBy: 'ME', messageCount: 12 }));
      const content = panel() as HTMLElement;
      expect(content.querySelector('ui-avatar')?.getAttribute('style')).toContain('--ui-avatar-px: 64px');
      expect(text('[data-testid=details-name]')).toBe('Marta Herrera');
      expect(text('[data-testid=counterpart-label]')).toBe('Acudiente · Colegio San Agustín');
      expect(text('[data-testid=details-about]')).toContain('Sofía Herrera');
      expect(text('[data-testid=details-about]')).toContain('6.° A');
      expect(text('[data-testid=student-courses]')).toBe('Tus cursos con Sofía Herrera: Ciencias, Matemáticas');
      expect(text('[data-testid=started-by]')).toMatch(/^Iniciada por ti el \d{1,2} \p{L}+ 2026$/u);
      expect(text('[data-testid=message-count]')).toBe('12 mensajes');
      expect(q('[data-testid=details-office-hours]')).toBeNull();
      // The sections are native <details>, open to begin with.
      const sections = Array.from(content.querySelectorAll('details'));
      expect(sections).toHaveLength(2);
      expect(sections.every((d) => d.open && d.querySelector('summary'))).toBe(true);
    });

    it('omits the courses line when there are none, and says one message in the singular @FR-COM-006.7', async () => {
      await render('TEACHER', detail({ studentCourses: [], messageCount: 1 }));
      expect(q('[data-testid=student-courses]')).toBeNull();
      expect(text('[data-testid=message-count]')).toBe('1 mensaje');
    });

    it("shows a parent the teacher's label, who started it and the horario de atención @FR-COM-006.7", async () => {
      await render(
        'PARENT',
        detail({ side: 'PARENT', counterpart: teacher, counterpartLabel: 'Consejero/a de 6.° A, Ciencias', startedBy: 'COUNTERPART', officeHours: 'Lunes 3 pm' }),
      );
      expect(text('[data-testid=details-name]')).toBe('Tomás Rivas');
      expect(text('[data-testid=counterpart-label]')).toBe('Consejero/a de 6.° A, Ciencias');
      expect(text('[data-testid=started-by]')).toMatch(/^Iniciada por Tomás Rivas el /);
      expect(text('[data-testid=details-office-hours]')).toContain('Lunes 3 pm');
      expect(q('[data-testid=student-courses]')).toBeNull();
    });

    it('omits the horario de atención when there is none @FR-COM-006.7', async () => {
      await render('PARENT', detail({ side: 'PARENT', counterpart: teacher, officeHours: null }));
      expect(q('[data-testid=details-office-hours]')).toBeNull();
    });

    it("shows a parent's inbox conversation with the school's crest and no handler @FR-COM-006.7 @BR-COM-006.2", async () => {
      await render(
        'PARENT',
        detail({
          kind: 'SCHOOL_INBOX',
          side: 'PARENT',
          counterpart: SCHOOL_STAFF,
          school: crest,
          subject: 'Certificado',
          category: 'Documentos',
          counterpartLabel: 'Documentos',
          startedBy: 'COUNTERPART',
          officeHours: null,
        }),
      );
      const avatar = (panel() as HTMLElement).querySelector('ui-avatar') as HTMLElement;
      expect(avatar.classList).toContain('ui-avatar--square');
      expect(avatar.querySelector('img')?.getAttribute('src')).toBe('https://cdn/logo.png');
      expect(text('[data-testid=details-name]')).toBe('Colegio San Agustín');
      expect(text('[data-testid=counterpart-label]')).toBe('Documentos');
      expect(text('[data-testid=started-by]')).toMatch(/^Iniciada por la escuela el /);
      expect(text('[data-testid=details-content]')).not.toContain('Personal de la escuela');
      expect(q('[data-testid=details-office-hours]')).toBeNull();
    });
  });

  describe('Reportar conversación (FR .8)', () => {
    const openReport = async () => {
      await click(q('[data-testid=report-open]') as HTMLElement);
      return q('app-direct-report dialog[open]') as HTMLDialogElement;
    };
    const send = () => q<HTMLButtonElement>('app-direct-report [data-testid=report-send]') as HTMLButtonElement;
    const choose = async (label: string) => {
      const rows = Array.from(el.querySelectorAll<HTMLButtonElement>('app-direct-report ui-option-row button'));
      await click(rows.find((r) => r.textContent?.includes(label)) as HTMLButtonElement);
    };
    const type = async (value: string) => {
      const box = q<HTMLTextAreaElement>('app-direct-report textarea') as HTMLTextAreaElement;
      box.value = value;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      await tick();
      fixture.detectChanges();
    };

    it('opens a dialog from the panel with the three reasons, the note and a disabled send @FR-COM-006.8', async () => {
      await render('TEACHER', detail());
      expect(el.querySelector('app-direct-report dialog[open]')).toBeNull();
      const dialog = await openReport();
      expect(dialog).not.toBeNull();
      expect(dialog.querySelector('h2')?.textContent).toContain('Reportar conversación');
      expect(dialog.textContent).toContain('¿Qué pasó?');
      expect(Array.from(dialog.querySelectorAll('ui-option-row')).map((r) => r.querySelector('span.font-semibold')?.textContent?.trim())).toEqual([
        'Lenguaje inapropiado',
        'Acoso o amenazas',
        'Otro motivo',
      ]);
      expect(dialog.textContent).toContain('La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre.');
      expect(dialog.textContent).toContain('Cuéntanos más');
      expect(send().disabled).toBe(true);
      expect(location.pathname).toBe('/');
    });

    it('sends the chosen label alone, or followed by the text @FR-COM-006.8 @BR-COM-006.6', async () => {
      await render('TEACHER', detail());
      await openReport();
      await choose('Acoso o amenazas');
      expect(send().disabled).toBe(false);
      await type('  Me escribe de noche  ');
      send().click();
      await tick();
      expect(api.reportDirect).toHaveBeenCalledWith('D1', 'Acoso o amenazas: Me escribe de noche');

      TestBed.resetTestingModule();
      api.reportDirect.mockClear();
      await render('TEACHER', detail());
      await openReport();
      await choose('Lenguaje inapropiado');
      send().click();
      await tick();
      expect(api.reportDirect).toHaveBeenCalledWith('D1', 'Lenguaje inapropiado');
    });

    it('needs text for Otro motivo and at most 500 characters @FR-COM-006.8 @BR-COM-006.6', async () => {
      await render('TEACHER', detail());
      await openReport();
      await choose('Otro motivo');
      expect(send().disabled).toBe(true);
      await type('   ');
      expect(send().disabled).toBe(true);
      await type('Algo grave');
      expect(send().disabled).toBe(false);
      expect(q('app-direct-report textarea')?.getAttribute('maxlength')).toBe('500');
      await type('x'.repeat(501));
      expect(send().disabled).toBe(true);
      await type('x'.repeat(500));
      expect(send().disabled).toBe(false);
    });

    it('closes on success, the header shows Reportada and the report button is gone @FR-COM-006.8', async () => {
      await render('TEACHER', detail());
      await openReport();
      await choose('Lenguaje inapropiado');
      send().click();
      await tick();
      fixture.detectChanges();
      // The page reads the conversation again; the server now says it is reported.
      http.expectOne(`${API}/D1`).flush(detail({ reported: true }));
      await sheetClosed();
      fixture.detectChanges();
      expect(el.querySelector('app-direct-report dialog[open]')).toBeNull();
      expect(q('[data-testid=reported-badge]')?.textContent).toContain('Reportada');
      expect(q('[data-testid=report-open]')).toBeNull();
      expect(q('[data-testid=details-reported]')).not.toBeNull();
      // Focus does not fall to the page: the report button went, so it lands on Detalles.
      expect(document.activeElement).toBe(toggle());
    });

    it('stays open with the error when the report fails, and cancels without sending @FR-COM-006.8 @FR-COM-006.11', async () => {
      api.reportDirect.mockRejectedValueOnce(new Error('boom'));
      await render('TEACHER', detail());
      await openReport();
      await choose('Acoso o amenazas');
      send().click();
      await tick();
      fixture.detectChanges();
      expect(q('app-direct-report dialog[open]')).not.toBeNull();
      expect(q('[data-testid=report-error]')?.textContent).toContain('Algo salió mal');

      const cancel = Array.from(el.querySelectorAll<HTMLButtonElement>('app-direct-report button')).find((b) => b.textContent?.trim() === 'Cancelar');
      cancel?.click();
      await sheetClosed();
      fixture.detectChanges();
      expect(q('app-direct-report dialog[open]')).toBeNull();
      expect(api.reportDirect).toHaveBeenCalledTimes(1);
      expect(q('[data-testid=report-open]')).not.toBeNull();
    });

    it('returns focus to the report button and keeps the typed reply and the page as they were @FR-COM-006.11', async () => {
      await render('TEACHER', detail());
      fixture.componentInstance.replyDraft.set('Mi respuesta a medias');
      fixture.detectChanges();
      const opener = q('[data-testid=report-open]') as HTMLButtonElement;
      opener.focus();
      await openReport();
      (q('app-direct-report button[aria-label="Cerrar"]') as HTMLButtonElement).click();
      await sheetClosed();
      fixture.detectChanges();
      expect(q('app-direct-report dialog[open]')).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(fixture.componentInstance.replyDraft()).toBe('Mi respuesta a medias');
      expect(fixture.componentInstance.id()).toBe('D1');
    });

    it('closes with Escape and the backdrop too @FR-COM-006.11', async () => {
      await render('TEACHER', detail());
      const dialog = await openReport();
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      await sheetClosed();
      fixture.detectChanges();
      expect(q('app-direct-report dialog[open]')).toBeNull();

      const again = await openReport();
      again.click();
      await sheetClosed();
      fixture.detectChanges();
      expect(q('app-direct-report dialog[open]')).toBeNull();
    });

    it('opens from the Detalles sheet below 1024 px, and a reported conversation shows no button @FR-COM-006.8', async () => {
      await render('PARENT', detail({ side: 'PARENT', counterpart: teacher }), 800);
      await click(toggle());
      const dialog = await openReport();
      expect(dialog).not.toBeNull();
      (q('app-direct-report button[aria-label="Cerrar"]') as HTMLButtonElement).click();
      await sheetClosed();
      TestBed.resetTestingModule();
      await render('PARENT', detail({ side: 'PARENT', counterpart: teacher, reported: true }));
      expect(q('[data-testid=report-open]')).toBeNull();
      expect(q('[data-testid=reported-badge]')).not.toBeNull();
    });
  });

  describe('Preferencias (FR .9)', () => {
    const dialog = () => q('app-direct-preferences dialog[open]') as HTMLDialogElement | null;
    const open = async () => {
      const button = q('[data-testid=preferences-button]') as HTMLButtonElement;
      button.focus();
      await click(button);
      await tick();
      fixture.detectChanges();
      return button;
    };

    it('is a button for teachers only, and no longer links to the profile @FR-COM-006.9', async () => {
      await render('TEACHER', detail());
      expect(q('[data-testid=preferences-button]')?.tagName).toBe('BUTTON');
      expect(q('[data-testid=preferences-link]')).toBeNull();
      expect(el.querySelector('a[href="/profile/teacher"]')).toBeNull();
      TestBed.resetTestingModule();
      await render('PARENT', detail({ side: 'PARENT', counterpart: teacher }));
      expect(q('[data-testid=preferences-button]')).toBeNull();
      expect(q('app-direct-preferences')).toBeNull();
    });

    it('loads the stored values when it opens and shows the copy @FR-COM-006.9', async () => {
      await render('TEACHER', detail());
      expect(api.directPreferences).not.toHaveBeenCalled();
      await open();
      expect(api.directPreferences).toHaveBeenCalledTimes(1);
      const d = dialog() as HTMLDialogElement;
      expect(d.querySelector('h2')?.textContent).toContain('Preferencias');
      expect(d.textContent).toContain('Recibir mensajes de acudientes');
      expect(d.textContent).toContain('Si lo apagas, solo podrán responder a mensajes tuyos. Las conversaciones abiertas siguen.');
      expect(d.textContent).toContain('Máximo 120 caracteres. Solo informativo.');
      const toggleInput = d.querySelector('input[type=checkbox]') as HTMLInputElement;
      const hours = d.querySelector('input[type=text]') as HTMLInputElement;
      expect(toggleInput.checked).toBe(true);
      expect(hours.value).toBe('Lunes 3 pm');
      expect(hours.placeholder).toBe('Ej: Lunes y miércoles 3:00 pm');
      expect(hours.getAttribute('maxlength')).toBe('120');
    });

    it('saves the switch and the hours, closes, and returns focus @FR-COM-006.9 @FR-COM-006.11', async () => {
      await render('TEACHER', detail());
      const opener = await open();
      const d = dialog() as HTMLDialogElement;
      const toggleInput = d.querySelector('input[type=checkbox]') as HTMLInputElement;
      toggleInput.click();
      const hours = d.querySelector('input[type=text]') as HTMLInputElement;
      hours.value = '  Martes 10 am ';
      hours.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      await tick();
      (d.querySelector('[data-testid=preferences-save]') as HTMLButtonElement).click();
      await tick();
      expect(api.updateDirectPreferences).toHaveBeenCalledWith({ acceptsParentMessages: false, officeHours: 'Martes 10 am' });
      await sheetClosed();
      fixture.detectChanges();
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(opener);
    });

    it('shows a server validation error under the field and stays open @FR-COM-006.9', async () => {
      const { HttpErrorResponse } = await import('@angular/common/http');
      api.updateDirectPreferences.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 400, error: { message: 'El horario de atención debe tener hasta 120 caracteres' } }),
      );
      await render('TEACHER', detail());
      await open();
      (dialog()?.querySelector('[data-testid=preferences-save]') as HTMLButtonElement).click();
      await tick();
      fixture.detectChanges();
      expect(dialog()).not.toBeNull();
      expect(dialog()?.textContent).toContain('El horario de atención debe tener hasta 120 caracteres');
    });

    it('cancels without saving, and a failed load offers Reintentar @FR-COM-006.9 @FR-COM-006.11', async () => {
      await render('TEACHER', detail());
      const opener = await open();
      const cancel = Array.from(dialog()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find((b) => b.textContent?.trim() === 'Cancelar');
      cancel?.click();
      await sheetClosed();
      fixture.detectChanges();
      expect(api.updateDirectPreferences).not.toHaveBeenCalled();
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(opener);

      api.directPreferences.mockRejectedValueOnce(new Error('offline'));
      await open();
      expect(dialog()?.querySelector('[data-testid=preferences-load-error]')).not.toBeNull();
      expect((dialog()?.querySelector('[data-testid=preferences-save]') as HTMLButtonElement).disabled).toBe(true);
      const retry = Array.from(dialog()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find((b) => b.textContent?.trim() === 'Reintentar');
      retry?.click();
      await tick();
      fixture.detectChanges();
      expect(dialog()?.querySelector('[data-testid=preferences-load-error]')).toBeNull();
    });

    it('reads the values again each time it opens @FR-COM-006.9', async () => {
      await render('TEACHER', detail());
      await open();
      (dialog()?.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
      await sheetClosed();
      fixture.detectChanges();
      api.directPreferences.mockResolvedValueOnce({ acceptsParentMessages: false, officeHours: null });
      await open();
      expect(api.directPreferences).toHaveBeenCalledTimes(2);
      expect((dialog()?.querySelector('input[type=checkbox]') as HTMLInputElement).checked).toBe(false);
    });
  });
});
