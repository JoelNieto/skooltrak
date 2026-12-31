import { Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, TitleStrategy, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { translatedTitle, TranslatedTitleStrategy } from '../core/title.strategy';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { RAW_KEY } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import { financeEn } from './i18n/finance.en';
import { financeEs } from './i18n/finance.es';
import ReasonDialog from './reason-dialog';
import ReceiptView from './receipt-view';

const RECEIPT = '/api/v1/finance/payments/P1/receipt';
const VOID = '/api/v1/finance/payments/P1/void';
const SPANISH = differing(financeEs, financeEn);

const receipt = (over: Record<string, unknown> = {}) => ({
  id: 'P1',
  receiptNumber: 'R-000003',
  method: 'CARD',
  status: 'COMPLETED',
  amount: 120,
  receivedAt: '2026-11-02',
  reference: null,
  creditAmount: 20,
  account: { id: 'A1', number: 'C-0001', name: 'Familia Pérez Ruiz' },
  school: { id: 's1', name: 'Liceo Norte', logo: '', currencyCode: 'USD' },
  payers: ['Paula Pérez'],
  note: 'Entregado en ventanilla',
  cardBrand: 'visa',
  cardLast4: '4242',
  lines: [{ chargeId: 'c1', student: 'Ana Pérez', description: 'Mensualidad — marzo 2026', amount: 100 }],
  createdAt: '2026-11-02T15:00:00.000Z',
  createdBy: 'Ada Admin',
  voidedAt: null,
  voidedBy: null,
  voidReason: null,
  refundRef: null,
  ...over,
});

const voided = (over: Record<string, unknown> = {}) =>
  receipt({
    status: 'VOIDED',
    voidedAt: '2026-11-03T15:00:00.000Z',
    voidedBy: 'Ada Admin',
    voidReason: 'Cobro duplicado',
    refundRef: 'mock_refund_1',
    ...over,
  });

@Component({ template: '' })
class Elsewhere {}

describe('The receipt in Spanish and English (LOC-001-S13)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let manages = false;
  const toast = { showError: vi.fn() };

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/finance.en')]);
    HTMLDialogElement.prototype.showModal ??= vi.fn();
    HTMLDialogElement.prototype.close ??= vi.fn();
    manages = false;
    toast.showError.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter(
          [
            { path: 'staff/:id', component: ReceiptView, data: translatedTitle('financeTitles.receipt') },
            {
              path: 'mine/:id',
              component: ReceiptView,
              data: {
                ...translatedTitle('financeTitles.receipt'),
                backLink: '/parent/finances',
                backLabel: 'nav.accountStatement',
              },
            },
            { path: 'elsewhere', component: Elsewhere, data: translatedTitle('nav.accountStatement') },
          ],
          withComponentInputBinding(),
        ),
        { provide: TitleStrategy, useExisting: TranslatedTitleStrategy },
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { hasPermission: () => manages, isParent: () => !manages } },
        { provide: Toast, useValue: toast },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    document.querySelectorAll('lib-modal').forEach((modal) => modal.remove());
    document.documentElement.lang = 'es';
  });

  const element = () => harness.fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const dialog = () => document.querySelector('lib-modal') as HTMLElement;
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = (text = screen()) => {
    expect(spanishLeft(text, SPANISH)).toEqual([]);
    expect(text).not.toMatch(RAW_KEY);
  };
  const button = (root: HTMLElement, label: string) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  const settle = (answers: Record<string, unknown> = {}) => serve(harness.fixture, answers);
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
  };
  /** Draws without answering, so that a test can read the request it made. */
  const draw = async () => {
    harness.fixture.detectChanges();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    harness.fixture.detectChanges();
  };
  const open = async (url: string, answer: unknown) => {
    harness = await RouterTestingHarness.create(url);
    await settle({ [RECEIPT]: answer });
  };

  it.each([
    ['es', 'mine', 'Estado de cuenta', '/parent/finances'],
    ['en', 'mine', 'Account statement', '/parent/finances'],
    ['es', 'staff', 'Pagos', '/financial-module/payments'],
    ['en', 'staff', 'Payments', '/financial-module/payments'],
  ] as const)('links back (%s, %s) @FR-LOC-001.13', async (language, route, label, link) => {
    await switchTo(language);
    await open(`/${route}/P1`, receipt());
    const back = element().querySelector('nav a') as HTMLAnchorElement;
    expect(back.textContent?.trim()).toBe(`← ${label}`);
    expect(back.getAttribute('href')).toBe(link);
  });

  it('reads a card payment in Spanish as before, with the brand written properly @FR-LOC-001.13', async () => {
    await open('/mine/P1', receipt());
    shows('Ruta', 'Imprimir', 'Recibo de pago', 'Cuenta', 'Pagado por', 'Fecha', '2 nov 2026', 'Método');
    shows('Tarjeta', 'Visa ···· 4242', 'Concepto', 'Estudiante', 'Monto', 'Saldo a favor', 'Total', '$120.00');
    shows('Nota: Entregado en ventanilla', 'Registrado el 2 nov 2026', 'por Ada Admin.');
    expect(screen()).not.toContain('Anular pago');
    expect(screen()).not.toMatch(RAW_KEY);
  });

  it('reads in English, with what people wrote as written @FR-LOC-001.13 @BR-LOC-001.8', async () => {
    await switchTo('en');
    await open('/mine/P1', receipt());
    shows('Breadcrumb', 'Print', 'Payment receipt', 'Account', 'Paid by', 'Date', 'Nov 2, 2026', 'Method', 'Card');
    shows('Visa ···· 4242', 'Description', 'Student', 'Amount', 'Credit balance', 'Total');
    shows('Note: Entregado en ventanilla', 'Recorded on Nov 2, 2026', 'by Ada Admin.');
    shows('Mensualidad — marzo 2026', 'Familia Pérez Ruiz', 'Liceo Norte', 'Ana Pérez');
    inEnglish();
  });

  it.each([
    ['es', 'Transferencia / ACH', 'Referencia', 'Registrado el'],
    ['en', 'Bank transfer / ACH', 'Reference', 'Recorded on'],
  ] as const)('reads an offline payment (%s)', async (language, method, label, recorded) => {
    await switchTo(language);
    const offline = receipt({ method: 'BANK_TRANSFER', reference: 'ACH-777', cardBrand: null, cardLast4: null });
    await open('/staff/P1', { ...offline, createdBy: null, note: null, creditAmount: 0 });
    shows(method, label, 'ACH-777', recorded);
    expect(element().querySelector('footer')?.textContent).toMatch(/2026, .*\.$/);
    expect(element().querySelector('footer')?.textContent).not.toMatch(/ (por|by) /);
    if (language === 'en') inEnglish();
  });

  it('names a credit payment and an unknown card brand in English', async () => {
    await switchTo('en');
    await open('/mine/P1', receipt({ cardBrand: 'other' }));
    shows('Card ···· 4242');
    inEnglish();
  });

  it.each([
    ['es', 'ANULADO', 'Anulado el 3 nov 2026 por Ada Admin: “Cobro duplicado”. Reembolso de prueba mock_refund_1.'],
    ['en', 'VOIDED', 'Voided on Nov 3, 2026 by Ada Admin: “Cobro duplicado”. Test refund mock_refund_1.'],
  ] as const)('reads a voided receipt (%s) @FR-LOC-001.13', async (language, badge, notice) => {
    await switchTo(language);
    await open('/mine/P1', voided());
    shows(badge);
    const text = element().querySelector('[data-testid="receipt-void"] p')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(text).toBe(notice);
    if (language === 'en') inEnglish();
  });

  it.each([
    ['es', 'Anulado el 3 nov 2026: “Cobro duplicado”.'],
    ['en', 'Voided on Nov 3, 2026: “Cobro duplicado”.'],
  ] as const)('reads a voided notice with no person (%s)', async (language, notice) => {
    await switchTo(language);
    await open('/mine/P1', voided({ voidedBy: null, refundRef: null }));
    expect(element().querySelector('[data-testid="receipt-void"] p')?.textContent?.trim()).toBe(notice);
  });

  it.each([
    ['es', 'No pudimos cargar el recibo', 'Reintentar'],
    ['en', 'We couldn’t load the receipt', 'Try again'],
  ] as const)('says it could not be loaded, and retries (%s)', async (language, text, retry) => {
    await switchTo(language);
    await open('/mine/P1', new Failure());
    shows(text, retry);
    button(element(), retry).click();
    await settle({ [RECEIPT]: receipt() });
    shows('R-000003');
  });

  it.each([
    [403, 'No tienes acceso a esta cuenta', 'You don’t have access to this receipt'],
    [404, 'Pago no encontrado', 'We couldn’t find this receipt'],
  ])('says it was refused (%s) with the API’s reason, without a retry', async (status, reason, ours) => {
    await open('/mine/P1', new Failure(status, { message: reason }));
    expect(element().querySelector('[role="alert"]')?.textContent?.trim()).toBe(reason);
    expect(button(element(), 'Reintentar')).toBeUndefined();

    await switchTo('en');
    await draw();
    http.expectOne(RECEIPT).flush({ message: ours }, { status, statusText: 'Error' });
    await settle();
    expect(element().querySelector('[role="alert"]')?.textContent?.trim()).toBe(ours);
    inEnglish();
  });

  it('asks again on a language switch, keeping the receipt even if that fails @FR-LOC-001.13', async () => {
    manages = true;
    await open('/staff/P1', receipt());
    await switchTo('en');
    await draw();
    const again = http.expectOne(RECEIPT);
    expect(again.request.method).toBe('GET');
    expect(again.request.headers.get('Accept-Language')).toBe('en');
    shows('Payment receipt', 'Mensualidad — marzo 2026', 'Void payment');

    again.flush(null, { status: 500, statusText: 'Error' });
    await settle();
    shows('Mensualidad — marzo 2026', 'We couldn’t load the receipt', 'Try again');
    // It may be out of date, so nothing is voided from it.
    expect(screen()).not.toContain('Void payment');
    inEnglish();
  });

  it('titles the tab with the receipt, follows the language and gives the title back @FR-LOC-001.13', async () => {
    await open('/mine/P1', receipt());
    expect(document.title).toBe('Recibo R-000003 | Skooltrak');
    await switchTo('en');
    await settle({ [RECEIPT]: receipt() });
    expect(document.title).toBe('Receipt R-000003 | Skooltrak');
    await harness.navigateByUrl('/elsewhere');
    await settle();
    expect(document.title).toBe('Account statement | Skooltrak');
  });

  it('keeps the route’s title while there is no receipt to name', async () => {
    await open('/staff/P1', new Failure());
    expect(document.title).toBe('Recibo | Skooltrak');
  });

  it('gives both receipt routes a translated title and back label', () => {
    const all = (routes: typeof DASHBOARD_ROUTES): typeof DASHBOARD_ROUTES =>
      routes.flatMap((route) => [route, ...all(route.children ?? [])]);
    const routes = all(DASHBOARD_ROUTES);
    const mine = routes.find((route) => route.path === 'parent/finances/receipts/:id');
    const staff = routes.find((route) => route.path === 'financial-module')?.children?.find((r) => r.path === 'payments/:id');
    expect(mine?.data).toMatchObject({ titleKey: 'financeTitles.receipt', backLabel: 'nav.accountStatement' });
    expect(staff?.data).toEqual({ titleKey: 'financeTitles.receipt' });
  });

  describe('voiding', () => {
    const reason = () => dialog().querySelector('textarea') as HTMLTextAreaElement;
    const words = () => screenText(dialog());
    const type = async (text: string) => {
      reason().value = text;
      reason().dispatchEvent(new Event('input'));
      await settle();
    };
    const start = async (answer = receipt()) => {
      manages = true;
      await open('/staff/P1', answer);
      button(element(), 'Anular pago').click();
      await settle();
    };

    it('asks in Spanish as before', async () => {
      await start();
      expect(words()).toContain('Anular pago R-000003');
      expect(words()).toContain('Se registrará un reembolso de prueba a la tarjeta. El recibo conserva su número');
      expect(words()).toContain('Motivo');
      expect(words()).toContain('Volver');
    });

    it('says nothing of a refund for an offline payment', async () => {
      await switchTo('en');
      manages = true;
      await open('/staff/P1', receipt({ method: 'YAPPY', reference: 'Y-1' }));
      button(element(), 'Void payment').click();
      await settle();
      expect(words()).not.toContain('refund');
      expect(words()).toContain('is marked VOIDED');
      inEnglish(words());
    });

    it('keeps the typed reason on a language switch and sends nothing, then voids in that language', async () => {
      await start();
      await type('Cobro duplicado');

      await switchTo('en');
      await draw();
      // Only the receipt is asked for again.
      const asked = http.match(() => true);
      expect(asked.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`GET ${RECEIPT}`]);
      asked[0].flush(receipt());
      await settle();
      expect(reason().value).toBe('Cobro duplicado');
      expect(words()).toContain('Void payment R-000003');
      expect(words()).toContain('A test refund to the card will be recorded.');
      expect(words()).toContain('Reason');
      expect(words()).toContain('Go back');
      inEnglish(words());

      button(dialog(), 'Void payment').click();
      await draw();
      const sent = http.expectOne(VOID);
      expect(sent.request.headers.get('Accept-Language')).toBe('en');
      expect(sent.request.body).toEqual({ reason: 'Cobro duplicado' });
      sent.flush(voided());
      await settle();
      expect(dialog()).toBeNull();
      shows('VOIDED', 'Test refund');
      expect(screen()).not.toContain('Void payment');
    });

    it.each([
      [{ message: 'The payment has already been voided' }, 'The payment has already been voided'],
      [null, 'Couldn’t complete the action'],
    ])('keeps the dialog open when voiding is refused (%j)', async (body, shown) => {
      await switchTo('en');
      manages = true;
      await open('/staff/P1', receipt());
      button(element(), 'Void payment').click();
      await settle();
      await type('Duplicado');
      button(dialog(), 'Void payment').click();
      await draw();
      http.expectOne(VOID).flush(body, { status: 409, statusText: 'Conflict' });
      await settle();
      expect(toast.showError).toHaveBeenCalledWith(shown);
      expect(reason().value).toBe('Duplicado');
    });
  });

  it('keeps the dialog’s own words in Spanish for a caller that gives none', () => {
    const fixture = TestBed.createComponent(ReasonDialog);
    fixture.componentRef.setInput('data', { message: 'Quedará cancelado.', confirmText: 'Cancelar cargo', submit: vi.fn() });
    TestBed.inject(I18n);
    fixture.detectChanges();
    const text = screenText(fixture.nativeElement);
    expect(text).toContain('Quedará cancelado.');
    expect(text).toContain('Motivo');
    expect(text).toContain('Volver');
    expect(text).toContain('Cancelar cargo');
  });
});
