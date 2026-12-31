import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import { vi } from 'vitest';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { financeEn } from '../finance/i18n/finance.en';
import { financeEs } from '../finance/i18n/finance.es';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import ParentFinances from './parent-finances';
import ParentPay from './parent-pay';

const ACCOUNTS = '/api/v1/finance/me/accounts';
const CHECKOUT = '/api/v1/finance/me/checkout';
const SPANISH = differing(financeEs, financeEn);

const charge = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  studentId: 'st1',
  description: `Cuota ${id}`,
  source: 'FEE',
  year: 2026,
  dueDate: '2099-03-10',
  grossAmount: 100,
  discountAmount: 0,
  netAmount: 100,
  paidAmount: 0,
  outstanding: 100,
  status: 'PENDING',
  cancelledAt: null,
  cancelReason: null,
  ...over,
});

const payment = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  receiptNumber: `R-00000${id}`,
  method: 'CARD',
  status: 'COMPLETED',
  amount: 50,
  receivedAt: '2026-11-02',
  reference: null,
  creditAmount: 0,
  account: { id: 'A1', number: 'C-0001', name: 'Familia Pérez Ruiz' },
  ...over,
});

const student = (id: string, name: string) => ({ id, name, classGroup: null });

const account = (over: Record<string, unknown> = {}) => ({
  id: 'A1',
  number: 'C-0001',
  name: 'Familia Pérez Ruiz',
  students: [student('st1', 'Ana Pérez'), student('st2', 'Beto Pérez'), student('st3', 'Caro Pérez')],
  guardians: [],
  dueAmount: 260,
  overdueAmount: 100,
  overdueDays: 5,
  creditAmount: 5,
  school: { id: 's1', name: 'Liceo Norte', currencyCode: 'USD' },
  charges: [
    charge('uno', { status: 'OVERDUE', dueDate: '2020-03-10' }),
    charge('dos', { status: 'PARTIAL', paidAmount: 40, outstanding: 60 }),
    charge('tres', { status: 'PAID', paidAmount: 100, outstanding: 0, dueDate: '2020-02-10' }),
    charge('cuatro', { studentId: null }),
  ],
  payments: [
    payment('1'),
    payment('2', { method: 'BANK_TRANSFER', status: 'VOIDED' }),
    payment('3', { method: 'YAPPY' }),
    payment('4', { method: 'CREDIT' }),
  ],
  ...over,
});

const other = account({
  id: 'A2',
  number: 'C-0002',
  school: { id: 's2', name: 'Liceo Sur', currencyCode: 'USD' },
  charges: [],
  payments: [],
});

describe('Family finances in Spanish and English (LOC-001-S13)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('../finance/i18n/finance.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { hasPermission: () => true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string | RegExp) =>
    [...element().querySelectorAll('button')].find((b) => {
      const text = b.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return typeof label === 'string' ? text === label : label.test(text);
    }) as HTMLButtonElement;
  const settle = (answers: Record<string, unknown> = {}) => serve(fixture, answers);
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
  };

  async function render(
    component: Type<unknown>,
    answers: Record<string, unknown>,
    inputs: Record<string, unknown> = {},
  ) {
    const created = TestBed.createComponent(component);
    fixture = created;
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    await settle(answers);
  }

  const pick = async (description: string) => {
    element().querySelector<HTMLInputElement>(`input[aria-label$="${description}"]`)?.click();
    await settle();
  };

  describe('the statement', () => {
    const answers = { [ACCOUNTS]: [account(), other] };

    it('reads in Spanish as before @FR-LOC-001.7', async () => {
      await render(ParentFinances, answers);
      shows(
        'Estado de cuenta',
        'Lo que tienes pendiente con el colegio de tus hijos.',
        'Colegio',
        'Liceo Norte · Cuenta',
      );
      shows(
        'Por pagar',
        'Vencido',
        'Saldo a favor',
        'Ana, Beto y Caro',
        'Tienda y otros',
        'Pendiente',
        'Pagado en parte',
        'Pagado',
      );
      shows(
        'Venció 10 mar 2020',
        'Vence 10 mar 2099',
        'pagado $40.00',
        'Seleccionar Cuota uno',
        'Pagos y recibos',
        'Anulado',
      );
      shows('Tarjeta', 'Transferencia / ACH', 'Yappy');
      expect(screen()).not.toMatch(RAW_KEY);

      await pick('Cuota uno');
      shows('1 cargo', 'Pagar (1) · $100.00');
      await pick('Cuota dos');
      shows('2 cargos', 'Pagar (2) · $160.00');
    });

    it('reads in English, with names and descriptions as written @BR-LOC-001.8', async () => {
      await speakEnglish();
      await render(ParentFinances, answers);
      shows(
        'Account statement',
        'What you owe your children’s school.',
        'School',
        'Liceo Norte · Account',
        'Amount due',
      );
      shows(
        'Overdue',
        'Credit balance',
        'Ana, Beto, and Caro',
        'Store and other charges',
        'Pending',
        'Partly paid',
        'Paid',
      );
      shows(
        'Was due Mar 10, 2020',
        'Due Mar 10, 2099',
        '$40.00 paid',
        'Select Cuota uno',
        'Payments and receipts',
        'Voided',
      );
      shows('Card', 'Bank transfer / ACH', 'Yappy', 'Credit balance', 'Cuota cuatro');
      inEnglish();

      await pick('Cuota uno');
      shows('1 charge', 'Pay (1) · $100.00');
      await pick('Cuota dos');
      shows('2 charges', 'Pay (2) · $160.00');
      inEnglish();
    });

    it('asks again when the language changes, keeping the screen and what was picked', async () => {
      await render(ParentFinances, answers);
      await pick('Cuota uno');

      await switchTo('en');
      fixture.detectChanges();
      TestBed.tick();
      const again = http.expectOne(ACCOUNTS);
      expect(again.request.headers.get('Accept-Language')).toBe('en');
      shows('Cuota uno', 'Pay (1) · $100.00');

      again.flush(null, { status: 500, statusText: 'Error' });
      await settle();
      shows('Cuota uno', 'Pay (1) · $100.00');
      expect(screen()).not.toContain('Couldn’t load');
      inEnglish();
    });

    it.each([
      ['es', 'No tienes hijos vinculados o el colegio aún no ha registrado cargos.'],
      ['en', 'You don’t have any linked children, or the school hasn’t added any charges yet.'],
    ] as const)('says there is no account yet (%s)', async (language, text) => {
      await switchTo(language);
      await render(ParentFinances, { [ACCOUNTS]: [] });
      shows(text);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No hay cargos en esta cuenta.'],
      ['en', 'There are no charges on this account.'],
    ] as const)('says the account has no charges (%s)', async (language, text) => {
      await switchTo(language);
      await render(ParentFinances, { [ACCOUNTS]: [other] });
      shows(text);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Reintentar'],
      ['en', 'Try again'],
    ] as const)('says it could not be loaded, and retries (%s)', async (language, retry) => {
      await switchTo(language);
      await render(ParentFinances, { [ACCOUNTS]: new Failure() });
      shows(retry);
      expect(screen()).not.toContain(language === 'es' ? 'No tienes hijos' : 'linked children');
      if (language === 'en') inEnglish();
      button(retry).click();
      await settle(answers);
      shows('Cuota uno');
    });
  });

  describe('the payment page', () => {
    const answers = { [ACCOUNTS]: [account()] };
    const inputs = { account: 'A1', charges: 'uno,dos,cuatro' };

    const field = (selector: string) => element().querySelector<HTMLInputElement>(selector) as HTMLInputElement;
    const amountOf = (description: string) => field(`input[aria-label$="${description}"]`);
    const type = async (input: HTMLInputElement, value: string, event = 'input') => {
      input.value = value;
      input.dispatchEvent(new Event(event));
      await settle();
    };
    const fillCard = async (number = '4242 4242 4242 4242', expiry = '12/99', cvv = '123', holder = 'Paula Pérez') => {
      await type(field('[autocomplete="cc-name"]'), holder);
      await type(field('[autocomplete="cc-number"]'), number);
      await type(field('[autocomplete="cc-exp"]'), expiry);
      await type(field('[autocomplete="cc-csc"]'), cvv);
    };
    /** Clicks without answering: `serve` would take the request the test wants to read. */
    const submit = async () => {
      element().querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };
    const error = () => element().querySelector('[data-testid="pay-error"]')?.textContent?.trim();

    it('reads in Spanish as before @FR-LOC-001.7', async () => {
      await render(ParentPay, answers, inputs);
      shows(
        'Estado de cuenta',
        'Pagar',
        'Paga los cargos que elegiste con tu tarjeta.',
        'Liceo Norte · Cuenta',
        'Cargo',
        'Debe',
      );
      shows(
        'A pagar',
        'Ana Pérez · vence 10 mar 2020',
        'Cuenta · vence 10 mar 2099',
        'Monto a pagar de Cuota uno',
        'Total',
      );
      shows('Puedes pagar una parte de uno de los cargos; los demás se pagan completos.', 'Tarjeta', 'Modo de prueba');
      shows('Tarjetas de prueba', 'Aprobada', 'Rechazada', 'Fondos insuficientes', 'No se cobra nada real.');
      shows('Nombre en la tarjeta', 'Número de tarjeta', 'Vencimiento (MM/AA)', 'CVV', 'Pagar $260.00');
      expect(screen()).not.toMatch(RAW_KEY);
    });

    it('reads in English @FR-LOC-001.7', async () => {
      await speakEnglish();
      await render(ParentPay, answers, inputs);
      shows(
        'Account statement',
        'Pay',
        'Pay the charges you chose with your card.',
        'Liceo Norte · Account',
        'Charge',
        'Owed',
      );
      shows(
        'To pay',
        'Ana Pérez · due Mar 10, 2020',
        'Account · due Mar 10, 2099',
        'Amount to pay for Cuota uno',
        'Total',
      );
      shows(
        'You can pay part of one charge. The others are paid in full.',
        'Card',
        'Test mode',
        'Test cards',
        'Approved',
      );
      shows(
        'Declined',
        'Insufficient funds',
        'No real money is charged.',
        'Name on card',
        'Card number',
        'Expiry date (MM/YY)',
      );
      shows('Pay $260.00');
      inEnglish();
    });

    it.each([
      ['es', '6011000000000004', 'Tarjeta'],
      ['en', '6011000000000004', 'Card'],
      ['en', '4242', 'Visa'],
    ] as const)('names the card brand (%s, %s)', async (language, number, brand) => {
      await switchTo(language);
      await render(ParentPay, answers, inputs);
      await type(field('[autocomplete="cc-number"]'), number);
      expect(element().querySelectorAll('ui-field')[1].textContent).toContain(brand);
    });

    it.each([
      [{ uno: '0' }, 'Cada monto debe ser mayor que cero', 'Each amount must be more than zero'],
      [{ uno: '101' }, 'Un monto supera lo que debe el cargo', 'An amount is more than the charge owes'],
      [{ uno: '10', dos: '10' }, 'Solo un cargo puede pagarse en parte', 'Only one charge can be partly paid'],
    ])('refuses the amounts %j in both languages', async (amounts, es, en) => {
      await render(ParentPay, answers, inputs);
      for (const [id, value] of Object.entries(amounts)) await type(amountOf(`Cuota ${id}`), value, 'change');
      shows(es);
      await switchTo('en');
      await settle();
      shows(en);
      inEnglish();
    });

    it('refuses less than the minimum in both languages', async () => {
      await render(ParentPay, answers, { account: 'A1', charges: 'uno' });
      await type(amountOf('Cuota uno'), '0.5', 'change');
      shows('El pago mínimo en línea es $1.00');
      await switchTo('en');
      await settle();
      shows('The minimum online payment is $1.00');
      inEnglish();
    });

    it.each([
      [['4242424242424242', '12/99', '123', ' '], 'Escribe el nombre en la tarjeta', 'Enter the name on the card'],
      [['4242424242424241', '12/99', '123'], 'El número de tarjeta no es válido', 'The card number isn’t valid'],
      [['4242424242424242', '13/99', '123'], 'Escribe el vencimiento como MM/AA', 'Enter the expiry date as MM/YY'],
      [['4242424242424242', '01/20', '123'], 'La tarjeta está vencida', 'The card has expired'],
      [['4242424242424242', '12/99', '1'], 'El CVV no es válido', 'The CVV isn’t valid'],
    ])('checks the card %j and follows the language', async (card, es, en) => {
      await render(ParentPay, answers, inputs);
      await fillCard(...(card as [string, string, string, string]));
      await submit();
      expect(error()).toBe(es);
      await switchTo('en');
      await settle();
      expect(error()).toBe(en);
      inEnglish();
      http.expectNone(CHECKOUT);
    });

    it('keeps the partial amount and the card when the language changes, and sends nothing @FR-LOC-001.7', async () => {
      await render(ParentPay, answers, inputs);
      await type(amountOf('Cuota uno'), '25.50', 'change');
      await fillCard();

      await switchTo('en');
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();

      expect(http.match(() => true)).toEqual([]);
      expect(amountOf('Cuota uno').value).toBe('25.50');
      expect(field('[autocomplete="cc-name"]').value).toBe('Paula Pérez');
      expect(field('[autocomplete="cc-number"]').value).toBe('4242 4242 4242 4242');
      expect(field('[autocomplete="cc-exp"]').value).toBe('12/99');
      expect(field('[autocomplete="cc-csc"]').value).toBe('123');
      shows('Pay $185.50');
      inEnglish();
    });

    it('pays once on a double click, in the language on screen @BR-FIN-001.13', async () => {
      await speakEnglish();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await render(ParentPay, answers, inputs);
      await fillCard();
      const pay = element().querySelector<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement;
      pay.click();
      pay.click();
      element().querySelector('form')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      const [sent, ...more] = http.match(CHECKOUT);
      expect(more).toEqual([]);
      expect(sent.request.headers.get('Accept-Language')).toBe('en');
      expect(sent.request.body.card).toEqual({ brand: 'visa', last4: '4242', expMonth: 12, expYear: 2099 });
      shows('Processing…');
      inEnglish();
      sent.flush({ status: 'COMPLETED', receipt: { id: 'P1' } });
      await settle();
      expect(navigate).toHaveBeenCalledWith(['/parent/finances/receipts', 'P1']);
    });

    it.each([
      ['es', 'Fondos insuficientes', 'en', 'Payment declined'],
      ['en', 'Insufficient funds', 'es', 'Pago rechazado'],
    ] as const)(
      'shows why the card was declined (%s), then our own text after a switch @FR-LOC-001.9',
      async (language, reason, next, ours) => {
        await switchTo(language);
        await render(ParentPay, answers, inputs);
        await fillCard('4000000000009995');
        await submit();
        http.expectOne(CHECKOUT).flush({ status: 'DECLINED', message: reason });
        await settle();
        expect(error()).toBe(reason);
        if (language === 'en') inEnglish();
        await switchTo(next);
        await settle();
        expect(error()).toBe(ours);
      },
    );

    it('keeps what was typed when a payment is refused and the charges cannot be asked for again', async () => {
      await speakEnglish();
      await render(ParentPay, answers, inputs);
      await type(amountOf('Cuota uno'), '25', 'change');
      await fillCard();
      await submit();
      http
        .expectOne(CHECKOUT)
        .flush({ message: 'One of the charges has already been paid' }, { status: 409, statusText: 'Conflict' });
      await settle({ [ACCOUNTS]: new Failure() });

      expect(error()).toBe('One of the charges has already been paid');
      expect(amountOf('Cuota uno').value).toBe('25.00');
      expect(field('[autocomplete="cc-number"]').value).toBe('4242 4242 4242 4242');
      inEnglish();
      await switchTo('es');
      await settle();
      expect(error()).toBe('No se pudo procesar el pago');
    });

    it('says the payment could not be processed when the API gives no reason', async () => {
      await speakEnglish();
      await render(ParentPay, answers, inputs);
      await fillCard();
      await submit();
      http.expectOne(CHECKOUT).error(new ProgressEvent('error'));
      await settle(answers);
      expect(error()).toBe('Couldn’t process the payment');
    });

    it.each([
      ['es', 'No hay cargos pendientes para pagar.', 'Volver al estado de cuenta'],
      ['en', 'There are no charges left to pay.', 'Back to the account statement'],
    ] as const)('says there is nothing to pay (%s)', async (language, text, link) => {
      await switchTo(language);
      await render(ParentPay, answers, { account: 'A1', charges: 'tres' });
      shows(text);
      expect(element().querySelector('a[href="/parent/finances"].link')?.textContent?.trim()).toBe(link);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Reintentar', 'No hay cargos pendientes'],
      ['en', 'Try again', 'no charges left'],
    ] as const)(
      'says the charges could not be loaded, not that there are none, and retries (%s)',
      async (language, retry, nothing) => {
        await switchTo(language);
        await render(ParentPay, { [ACCOUNTS]: new Failure() }, inputs);
        shows(retry);
        expect(screen()).not.toContain(nothing);
        if (language === 'en') inEnglish();
        button(retry).click();
        await settle(answers);
        shows('Cuota uno');
      },
    );
  });

  it('names the tabs of both pages @FR-LOC-001.7', async () => {
    const all = (routes: Routes): Routes => routes.flatMap((route) => [route, ...all(route.children ?? [])]);
    const titleOf = (path: string) => all(DASHBOARD_ROUTES).find((route) => route.path === path)?.data?.['titleKey'];
    const i18n = TestBed.inject(I18n);
    const titles = () => [titleOf('parent/finances'), titleOf('parent/finances/pay')].map((key) => i18n.t(key));

    expect(titles()).toEqual(['Estado de cuenta', 'Pagar']);
    await speakEnglish();
    expect(titles()).toEqual(['Account statement', 'Pay']);
  });
});
