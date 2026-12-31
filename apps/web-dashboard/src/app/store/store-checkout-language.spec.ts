import { SchoolContext } from '#/shared';
import { Confirmation, Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { RAW_KEY } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import { storeEn } from './i18n/store.en';
import { storeEs } from './i18n/store.es';
import Checkout from './pages/checkout';
import OrderConfirmation from './pages/order-confirmation';
import OrderDetail from './pages/order-detail';
import OrdersList from './pages/orders-list';
import { adminDeliveryText, deliveryText } from './store-format';
import { Storefront } from './storefront.service';

const CART = '/api/v1/store/cart';
const OPTIONS = '/api/v1/store/checkout/options';
const CHECKOUT = '/api/v1/store/checkout';
const PAY = '/api/v1/store/payments/process';
const ORDERS = '/api/v1/store/orders';
const ORDER = '/api/v1/store/orders/o1';
const SPANISH = differing(storeEs, storeEn);

const line = {
  id: 'c1',
  studentId: 'ana',
  student: { id: 'ana', firstName: 'Ana' },
  quantity: 2,
  variant: { label: 'M', stock: 5, product: { name: 'Polo E2E', price: '10' } },
};
const ticketLine = {
  id: 'c2',
  studentId: 'ana',
  student: { id: 'ana', firstName: 'Ana' },
  quantity: 1,
  variant: { label: 'Única', stock: 5, product: { name: 'Festival', price: '5', fulfillment: 'DIGITAL' } },
};
const options = (over: Record<string, unknown> = {}) => ({
  methods: ['FAMILY_ACCOUNT', 'CARD'],
  hasDigital: true,
  familyAccountUnavailable: null,
  children: [{ id: 'ana', firstName: 'Ana', classGroupName: '7°A', deliveryMethods: ['CLASSROOM', 'PICKUP'] }],
  canBuyForMe: false,
  selfDeliveryMethods: [],
  pickupLocation: 'Biblioteca',
  pickupHours: '7:30',
  ...over,
});
const order = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  number: 12,
  numberLabel: 'T-0012',
  createdAt: '2026-12-10T15:00:00.000Z',
  status: 'PENDING',
  paymentStatus: 'PENDING',
  paymentMethod: 'CARD',
  deliveryMethod: 'CLASSROOM',
  classGroupName: '7°A',
  studentName: 'Ana',
  forSelf: false,
  total: '20',
  notes: 'Sin apuro',
  pickupCode: null,
  cancelReason: null,
  pickup: { enabled: true, location: 'Biblioteca', hours: '7:30' },
  items: [{ id: 'i1', quantity: 2, unitPrice: '10', variantLabel: 'M', product: { name: 'Polo E2E' } }],
  ...over,
});

describe('Checkout and orders in Spanish and English (LOC-001-S14)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(true));

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/store.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const school = TestBed.inject(SchoolContext);
    school.currentSchoolId.set('s1');
    school.currencyCode.set('USD');
    TestBed.inject(Storefront).info.set({ status: 'OPEN' } as never);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    confirm.mockClear();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const q = (id: string) => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === label,
    ) as HTMLButtonElement;
  const settle = (answers: Record<string, unknown> = {}) => serve(fixture, answers);
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
  };
  const turn = async () => {
    fixture.detectChanges();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  async function render(component: Type<unknown>, answers: Record<string, unknown>, inputs: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await settle(answers);
  }

  describe('checkout', () => {
    const answers = { [CART]: [line, ticketLine], [OPTIONS]: options() };

    it.each([
      [
        'es',
        [
          'Confirmar pedido',
          'Resumen',
          '(Talla M)',
          'Para Ana',
          'En su salón · 7°A',
          'Retiro en la tienda · Biblioteca (7:30)',
          'Para Ana · Entradas digitales',
          'Entrega digital: verás los códigos al confirmar.',
          'Nota para la tienda',
          'Cómo pagas',
          'Cargar a mi cuenta familiar',
          'Se carga a tu cuenta familiar.',
          'Tarjeta',
          'Confirmar pedido · $25.00',
        ],
      ],
      [
        'en',
        [
          'Checkout',
          'Summary',
          '(Size M)',
          'For Ana',
          'To their classroom · 7°A',
          'Pickup at the store · Biblioteca (7:30)',
          'For Ana · Digital tickets',
          'Digital delivery: you’ll see the codes when you confirm.',
          'Note for the store',
          'How you pay',
          'Charge to my family account',
          'It’s charged to your family account.',
          'Card',
          'Place order · $25.00',
        ],
      ],
    ] as const)('reads the checkout (%s)', async (language, texts) => {
      await switchTo(language);
      await render(Checkout, answers);
      shows(...texts, 'Polo E2E', 'Festival');
      if (language === 'en') inEnglish();
    });

    it('keeps the note, the method, the deliveries across a switch, and only reads', async () => {
      await render(Checkout, answers);
      const note = q('checkout-note') as HTMLTextAreaElement;
      note.value = 'Sin apuro';
      note.dispatchEvent(new Event('input'));
      q('delivery-ana-PICKUP')?.querySelector('input')?.click();
      q('method-CARD')?.querySelector('input')?.click();
      // The toggle appears with the card method, and takes its first value a tick later.
      await settle();
      q('simulate-fail')?.click();
      await switchTo('en');
      await turn();
      const asked = http.match(() => true);
      expect(asked.map((r) => [r.request.method, r.request.url])).toEqual([['GET', OPTIONS]]);
      expect(asked[0].request.headers.get('Accept-Language')).toBe('en');
      shows('Pay $25.00', 'Simulate a failed payment');
      asked[0].flush(options());
      await settle();
      expect((q('checkout-note') as HTMLTextAreaElement).value).toBe('Sin apuro');
      expect(q('delivery-ana-PICKUP')?.querySelector('input')?.checked).toBe(true);
      expect(q('method-CARD')?.querySelector('input')?.checked).toBe(true);
      expect((q('simulate-fail') as HTMLInputElement).checked).toBe(true);
      expect(http.match(() => true)).toEqual([]);
      inEnglish();
    });

    it('orders and pays once on a double click, and pays after a failed simulation', async () => {
      await render(Checkout, { ...answers, [OPTIONS]: options({ methods: ['CARD'] }) });
      q('simulate-fail')?.click();
      const submit = q('checkout-submit') as HTMLButtonElement;
      submit.click();
      submit.click();
      const sent = http.expectOne(CHECKOUT);
      sent.flush({ orders: [{ id: 'o1' }] });
      const payment = http.expectOne(PAY);
      expect(payment.request.body).toEqual({ orderIds: ['o1'], simulateSuccess: false });
      submit.click();
      payment.flush({ orders: [{ paymentStatus: 'FAILED' }] });
      submit.click();
      http.expectNone(CHECKOUT);
      http.expectNone(PAY);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['../orders', 'o1'],
        expect.objectContaining({ queryParams: { pago: 'fallido' } }),
      );
    });

    it('shows the API’s reason for the family account, and ours until it answers after a switch', async () => {
      const reason = 'Cuenta familiar no está disponible: Ana no tiene cuenta en este colegio.';
      await render(Checkout, { ...answers, [OPTIONS]: options({ familyAccountUnavailable: reason }) });
      shows(reason);
      await switchTo('en');
      await turn();
      shows('Family account isn’t available for this order.');
      await settle({ [OPTIONS]: options({ familyAccountUnavailable: 'Family account isn’t available: Ana.' }) });
      shows('Family account isn’t available: Ana.');
      inEnglish();
    });

    it('keeps the checkout when asking the options again fails', async () => {
      await render(Checkout, answers);
      await switchTo('en');
      await settle({ [OPTIONS]: new Failure() });
      shows('Place order · $25.00', 'To their classroom · 7°A');
      inEnglish();
    });

    it.each([
      ['es', 'No se pudieron cargar las opciones de pedido.', 'Reintentar', 'no está disponible'],
      ['en', 'Couldn’t load the checkout options.', 'Try again', 'isn’t available'],
    ] as const)('says the options failed, not that nothing is offered, and retries (%s)', async (language, failed, retry, none) => {
      await switchTo(language);
      await render(Checkout, { [CART]: [line], [OPTIONS]: new Failure() });
      shows(failed, retry);
      expect(screen()).not.toContain(none);
      expect((q('checkout-submit') as HTMLButtonElement).disabled).toBe(true);
      if (language === 'en') inEnglish();
      button(retry).click();
      await settle(answers);
      expect((q('checkout-submit') as HTMLButtonElement).disabled).toBe(false);
    });

    it.each([
      ['es', 'No se pudo cargar tu carrito.', 'No hay artículos en el carrito.', 'Reintentar'],
      ['en', 'Couldn’t load your cart.', 'There’s nothing in your cart.', 'Try again'],
    ] as const)('tells a cart that failed from an empty one (%s)', async (language, failed, empty, retry) => {
      await switchTo(language);
      await render(Checkout, { [CART]: new Failure(), [OPTIONS]: options() });
      shows(failed, retry);
      expect(screen()).not.toContain(empty);
      button(retry).click();
      await settle({ [CART]: [], [OPTIONS]: options() });
      shows(empty);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No pudimos confirmar tu pedido.'],
      ['en', 'We couldn’t place your order.'],
    ] as const)('words an order that got no answer (%s)', async (language, text) => {
      await switchTo(language);
      await render(Checkout, answers);
      q('checkout-submit')?.click();
      await settle({ [CHECKOUT]: new Failure(0) });
      expect(toast.showError).toHaveBeenCalledWith(text);
    });
  });

  describe('the confirmation', () => {
    const inputs = { ids: 'o1' };
    const charged = order({ paymentMethod: 'FAMILY_ACCOUNT' });

    it.each([
      [
        'es',
        [
          '¡Pedido recibido!',
          'Para Ana',
          'En su salón · 7°A',
          'Total: $20.00',
          'Método de pago: Cuenta familiar',
          'Lo entregamos en su salón cuando esté listo.',
          'Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.',
          'Ver estado de cuenta',
          'Ver mis pedidos',
          'Seguir comprando',
        ],
      ],
      [
        'en',
        [
          'Order placed!',
          'For Ana',
          'To their classroom · 7°A',
          'Total: $20.00',
          'Payment method: Family account',
          'We’ll deliver it to their classroom when it’s ready.',
          'It was charged to your family account. You can pay it from Account statement.',
          'View account statement',
          'View my orders',
          'Keep shopping',
        ],
      ],
    ] as const)('reads it (%s)', async (language, texts) => {
      await switchTo(language);
      await render(OrderConfirmation, { [ORDER]: charged }, inputs);
      shows(...texts, 'T-0012');
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No se pudo cargar tu pedido.', 'Reintentar', 'Pedido no encontrado.'],
      ['en', 'Couldn’t load your order.', 'Try again', 'Order not found.'],
    ] as const)('tells a failed load from a refused one (%s)', async (language, failed, retry, missing) => {
      await switchTo(language);
      await render(OrderConfirmation, { [ORDER]: new Failure() }, inputs);
      shows(failed, retry);
      expect(screen()).not.toContain(missing);
      if (language === 'en') inEnglish();
      button(retry).click();
      await settle({ [ORDER]: new Failure(404, { message: 'x' }) });
      shows(missing);
      expect(button(retry)).toBeUndefined();
      if (language === 'en') inEnglish();
    });
  });

  describe('my orders', () => {
    const many = [
      order({ status: 'READY', paymentStatus: 'PAID', deliveryMethod: 'PICKUP', pickupCode: '2290' }),
      order({ id: 'o2', numberLabel: 'T-0013', number: 13, studentName: null, forSelf: true }),
      order({ id: 'o3', numberLabel: 'T-0014', number: 14, status: 'CANCELLED', paymentStatus: 'REFUNDED' }),
    ];

    it.each([
      [
        'es',
        ['← Volver a la tienda', 'Mis pedidos', 'En curso', 'Anteriores', 'Listo para retirar', 'Código 2290', 'Nuevo', 'Mí', 'Pagado', 'Pago pendiente', 'Detalle', 'Pagar'],
      ],
      [
        'en',
        ['← Back to the store', 'My orders', 'In progress', 'Past', 'Ready for pickup', 'Code 2290', 'New', 'Me', 'Paid', 'Payment pending', 'Details', 'Pay'],
      ],
    ] as const)('reads several orders (%s)', async (language, texts) => {
      await switchTo(language);
      await render(OrdersList, { [ORDERS]: many });
      shows(...texts);
      expect(element().querySelectorAll('[data-testid="order-row"]')).toHaveLength(2);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Aún no tienes pedidos anteriores.', 'Anteriores'],
      ['en', 'You have no past orders yet.', 'Past'],
    ] as const)('reads one order, and an empty tab (%s)', async (language, empty, past) => {
      await switchTo(language);
      await render(OrdersList, { [ORDERS]: [order()] });
      expect(element().querySelectorAll('[data-testid="order-row"]')).toHaveLength(1);
      expect(q('tab-open')?.textContent).toContain('1');
      q('tab-past')?.click();
      await settle();
      shows(past, empty);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', '¡Pago exitoso!', 'No se pudo completar el pago.', 'Pagar'],
      ['en', 'Payment complete!', 'Couldn’t complete the payment.', 'Pay'],
    ] as const)('pays once, and words both outcomes (%s)', async (language, paid, failed, pay) => {
      await switchTo(language);
      await render(OrdersList, { [ORDERS]: [order()] });
      button(pay).click();
      button(pay).click();
      expect(http.match(PAY)).toHaveLength(1);
      fixture.destroy();
      await render(OrdersList, { [ORDERS]: [order()] });
      button(pay).click();
      await settle({ [PAY]: new Failure(0) });
      expect(toast.showError).toHaveBeenCalledWith(failed);
      button(pay).click();
      await settle({ [PAY]: {}, [ORDERS]: [order({ paymentStatus: 'PAID' })] });
      expect(toast.showSuccess).toHaveBeenCalledWith(paid);
    });

    it('keeps the orders when the refresh fails, and offers to retry', async () => {
      await switchTo('en');
      await render(OrdersList, { [ORDERS]: [order()] });
      button('Pay').click();
      await settle({ [PAY]: {}, [ORDERS]: new Failure() });
      shows('T-0012', 'We couldn’t load your orders.', 'Try again');
      inEnglish();
    });

    it.each([
      ['es', 'No autorizado.'],
      ['en', 'Not allowed.'],
    ] as const)('gives the reason for a refusal, with no tabs (%s)', async (language, reason) => {
      await switchTo(language);
      await render(OrdersList, { [ORDERS]: new Failure(403, { message: reason }) });
      shows(reason);
      expect(q('tab-open')).toBeNull();
    });
  });

  describe('an order', () => {
    const inputs = { id: 'o1' };

    it.each([
      [
        'es',
        'Pedido T-0012',
        ['← Mis pedidos', 'Entrega', 'Método de pago', 'Tarjeta', 'Pago pendiente', 'Tu nota para la tienda', 'Cancelar pedido', 'Artículos', 'Subtotal'],
      ],
      [
        'en',
        'Order T-0012',
        ['← My orders', 'Delivery', 'Payment method', 'Card', 'Payment pending', 'Your note for the store', 'Cancel order', 'Items', 'Subtotal'],
      ],
    ] as const)('reads it, and names the tab with its number (%s)', async (language, title, texts) => {
      await switchTo(language);
      await render(OrderDetail, { [ORDER]: order() }, inputs);
      shows(title, ...texts, 'Sin apuro', 'Polo E2E');
      expect(TestBed.inject(Title).getTitle()).toBe(`${title} | Skooltrak`);
      if (language === 'en') inEnglish();
    });

    it('rewrites the screen and the tab on a switch, asking for nothing', async () => {
      await render(OrderDetail, { [ORDER]: order({ status: 'CANCELLED', cancelReason: 'Sin tela' }) }, inputs);
      await switchTo('en');
      await turn();
      shows('Canceled', 'Reason for cancellation: Sin tela', 'No charge');
      expect(TestBed.inject(Title).getTitle()).toBe('Order T-0012 | Skooltrak');
      expect(http.match(() => true)).toEqual([]);
      inEnglish();
    });

    it.each([
      ['es', 'Cancelar pedido', '¿Cancelar el pedido T-0012?', 'Volver', 'Pedido cancelado.', 'No se pudo cancelar el pedido.'],
      ['en', 'Cancel order', 'Cancel order T-0012?', 'Back', 'Order canceled.', 'Couldn’t cancel the order.'],
    ] as const)('asks before canceling, in whole sentences (%s)', async (language, title, message, back, done, failed) => {
      await switchTo(language);
      await render(OrderDetail, { [ORDER]: order() }, inputs);
      button(title).click();
      expect(confirm).toHaveBeenCalledWith({ title, message, confirmText: title, cancelText: back });
      await settle({ [`${ORDER}/cancel`]: new Failure(0), [ORDER]: order() });
      expect(toast.showError).toHaveBeenCalledWith(failed);
      button(title).click();
      await settle({ [`${ORDER}/cancel`]: {}, [ORDER]: order({ status: 'CANCELLED' }) });
      expect(toast.showSuccess).toHaveBeenCalledWith(done);
    });

    it.each([
      ['es', 'Tus entradas', 'Entrada', 'Estos códigos ya no son válidos.'],
      ['en', 'Your tickets', 'Ticket', 'These codes are no longer valid.'],
    ] as const)('reads tickets (%s)', async (language, heading, ticket, voided) => {
      await switchTo(language);
      const items = [{ id: 'i1', quantity: 1, unitPrice: '5', product: null, tickets: [{ id: 't1', code: 'K7P2' }] }];
      await render(OrderDetail, { [ORDER]: order({ status: 'CANCELLED', deliveryMethod: 'DIGITAL', items }) }, inputs);
      shows(heading, ticket, voided, 'K7P2');
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No se pudo cargar el pedido.', 'Reintentar', 'Pedido no encontrado.'],
      ['en', 'Couldn’t load the order.', 'Try again', 'Order not found.'],
    ] as const)('tells a failed load from a missing order (%s)', async (language, failed, retry, missing) => {
      await switchTo(language);
      await render(OrderDetail, { [ORDER]: new Failure() }, inputs);
      shows(failed, retry);
      expect(screen()).not.toContain(missing);
      button(retry).click();
      await settle({ [ORDER]: new Failure(404, { message: 'x' }) });
      shows(missing);
      expect(button(retry)).toBeUndefined();
      if (language === 'en') inEnglish();
    });

    it('keeps the order when asking again fails', async () => {
      await switchTo('en');
      await render(OrderDetail, { [ORDER]: order() }, inputs);
      button('Pay').click();
      await settle({ [PAY]: {}, [ORDER]: new Failure() });
      shows('Order T-0012', 'Couldn’t load the order.', 'Try again');
      inEnglish();
    });
  });

  describe('the delivery line', () => {
    const o = { deliveryMethod: 'CLASSROOM' as const, classGroupName: '7°A' };

    it('follows the reader for the buyer and stays Spanish for the administration', () => {
      expect(deliveryText(o, 'en')).toBe('To their classroom · 7°A');
      expect(adminDeliveryText(o, 'en')).toBe('En su salón · 7°A');
    });
  });
});
