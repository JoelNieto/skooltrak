import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Storefront } from '../storefront.service';
import Checkout from './checkout';

/**
 * STO-001-S16 FR .18 / BR .14 and STO-001-S08 FR .17 / BR .13: summary, a delivery choice per child, note, the offered
 * methods and one button; one order per child and one payment for all of them.
 */
describe('Checkout (STO-001-S16, S08)', () => {
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;
  const line = (id: string, studentId: string | null, name: string | null) => ({
    id,
    studentId,
    student: studentId ? { id: studentId, firstName: name } : null,
    quantity: 2,
    variant: { label: 'M', stock: 5, product: { name: 'Polo E2E', price: '10' } },
  });
  const ticket = (id: string, studentId: string | null, name: string | null) => ({
    id,
    studentId,
    student: studentId ? { id: studentId, firstName: name } : null,
    quantity: 2,
    variant: { label: 'Única', stock: 5, product: { name: 'Entrada E2E', price: '5', fulfillment: 'DIGITAL', eventAt: '2026-12-20T19:00:00Z' } },
  });
  const ana = { id: 'ana', firstName: 'Ana', classGroupName: '7°A E2E', deliveryMethods: ['CLASSROOM', 'PICKUP'] };
  const beto = { id: 'beto', firstName: 'Beto', classGroupName: '7°A E2E', deliveryMethods: ['CLASSROOM', 'PICKUP'] };
  const options = (over: Record<string, unknown> = {}) => ({
    methods: ['CARD'],
    hasDigital: false,
    familyAccountUnavailable: null,
    children: [ana],
    canBuyForMe: false,
    selfDeliveryMethods: [],
    pickupLocation: 'Biblioteca E2E',
    pickupHours: '7:30 a 9:00',
    ...over,
  });

  async function render(opts: Record<string, unknown> = {}, lines = [line('c1', 'ana', 'Ana')]) {
    TestBed.configureTestingModule({ providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const school = TestBed.inject(SchoolContext);
    school.currentSchoolId.set('s1');
    school.currencyCode.set('USD');
    TestBed.inject(Storefront).info.set({ status: 'OPEN' } as never);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Checkout);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/cart').flush(lines);
    http.expectOne((r) => r.url === '/api/v1/store/checkout/options').flush(options(opts));
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  /** One turn for the effects and requests that follow a click; the cart refetch after checkout is answered empty. */
  async function settle(fixture: { detectChanges: () => void }) {
    for (let i = 0; i < 2; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      http.match((r) => r.url === '/api/v1/store/cart').forEach((r) => r.flush([]));
    }
  }
  const submit = (el: HTMLElement) => el.querySelector('[data-testid="checkout-submit"]') as HTMLButtonElement;
  const label = (el: HTMLElement) => (submit(el).textContent ?? '').replace(/\s/g, ' ');

  afterEach(() => http.verify());

  it('shows the summary and a delivery choice for the child, classroom first and chosen', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid="checkout-lines"]')?.textContent).toContain('Polo E2E');
    expect(el.querySelector('[data-testid="checkout-lines"]')?.textContent).toContain('20.00');
    expect(el.querySelector('[data-testid="checkout-total"]')?.textContent).toContain('20.00');
    expect(el.querySelector('[data-testid="checkout-delivery-title"]')?.textContent).toContain('Para Ana');
    expect(el.querySelector('[data-testid="delivery-ana-CLASSROOM"]')?.textContent).toContain('En su salón · 7°A E2E');
    expect(el.querySelector('[data-testid="delivery-ana-PICKUP"]')?.textContent).toContain('Retiro en la tienda · Biblioteca E2E (7:30 a 9:00)');
    expect((el.querySelector('[data-testid="delivery-ana-CLASSROOM"] input') as HTMLInputElement).checked).toBe(true);
    expect(el.textContent).not.toContain('Nombre en la tarjeta');
  });

  it('a child without a group offers pickup only, and nothing blocks the checkout with pickup off too', async () => {
    const dani = { id: 'dani', firstName: 'Dani', classGroupName: null, deliveryMethods: ['PICKUP'] };
    const one = await render({ children: [dani] }, [line('c1', 'dani', 'Dani')]);
    expect(one.el.querySelector('[data-testid="delivery-dani-CLASSROOM"]')).toBeNull();
    expect((one.el.querySelector('[data-testid="delivery-dani-PICKUP"] input') as HTMLInputElement).checked).toBe(true);
  });

  it('says "Retiro en la tienda no está disponible para Dani" and cannot be confirmed', async () => {
    const dani = { id: 'dani', firstName: 'Dani', classGroupName: null, deliveryMethods: [] };
    const { el } = await render({ children: [dani] }, [line('c1', 'dani', 'Dani')]);
    expect(el.querySelector('[data-testid="checkout-blocked"]')?.textContent).toContain(
      'Retiro en la tienda no está disponible para Dani',
    );
    expect(submit(el).disabled).toBe(true);
  });

  it('a teacher gets "Para mí" with pickup only', async () => {
    const { el } = await render(
      { methods: ['CARD', 'COUNTER'], children: [], canBuyForMe: true, selfDeliveryMethods: ['PICKUP'] },
      [line('c1', null, null)],
    );
    expect(el.querySelector('[data-testid="checkout-delivery-title"]')?.textContent).toContain('Para mí');
    expect(el.querySelector('[data-testid="delivery-me-CLASSROOM"]')).toBeNull();
    expect(el.querySelector('[data-testid="delivery-me-PICKUP"]')).not.toBeNull();
  });

  it('a child with a ticket and a polo gets one delivery choice for the polo and a note for the tickets (STO-001-S10)', async () => {
    const { fixture, el } = await render({}, [line('c1', 'ana', 'Ana'), ticket('c2', 'ana', 'Ana')]);
    expect(el.querySelectorAll('[data-testid="checkout-delivery"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="checkout-digital"]')?.textContent).toContain('Para Ana');
    expect(el.querySelector('[data-testid="checkout-digital"]')?.textContent).toContain('Entrega digital: verás los códigos al confirmar.');
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body.deliveries).toEqual([{ studentId: 'ana', method: 'CLASSROOM' }]);
    checkout.flush({ orders: [] });
    await settle(fixture);
  });

  it('a cart of only tickets needs no delivery and sends none (STO-001-S10)', async () => {
    const { fixture, el } = await render({}, [ticket('c2', 'ana', 'Ana')]);
    expect(el.querySelector('[data-testid="checkout-delivery"]')).toBeNull();
    expect(submit(el).disabled).toBe(false);
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body.deliveries).toEqual([]);
    checkout.flush({ orders: [] });
    await settle(fixture);
  });

  it('says tickets are paid with card or family account when neither is offered (STO-001-S10)', async () => {
    const { el } = await render({ methods: [], hasDigital: true }, [ticket('c2', 'ana', 'Ana')]);
    expect(el.querySelector('[data-testid="checkout-no-methods"]')?.textContent).toContain(
      'Las entradas digitales se pagan con tarjeta o cuenta familiar.',
    );
    expect(submit(el).disabled).toBe(true);
  });

  it('with card only offers Tarjeta, a "Pagar" button and the failed-payment switch', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('[data-testid^="method-"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="method-CARD"]')?.textContent).toContain('Tarjeta');
    expect(label(el)).toContain('Pagar $20.00');
    expect(el.querySelector('[data-testid="simulate-fail"]')).not.toBeNull();
  });

  it('with only pay at pickup says "Confirmar pedido" and has no failed-payment switch', async () => {
    const { el } = await render({ methods: ['COUNTER'] });
    expect(el.querySelector('[data-testid="method-COUNTER"]')?.textContent).toContain('Pagar al retirar');
    expect(label(el)).toContain('Confirmar pedido · $20.00');
    expect(el.querySelector('[data-testid="simulate-fail"]')).toBeNull();
  });

  it('offers "Cargar a mi cuenta familiar" first and chosen, and confirms with "Confirmar pedido" (STO-001-S09)', async () => {
    const { fixture, el } = await render({ methods: ['FAMILY_ACCOUNT', 'CARD'] });
    const methods = Array.from(el.querySelectorAll('[data-testid^="method-"]')).map((m) => m.getAttribute('data-testid'));
    expect(methods).toEqual(['method-FAMILY_ACCOUNT', 'method-CARD']);
    expect(el.querySelector('[data-testid="method-FAMILY_ACCOUNT"]')?.textContent).toContain('Cargar a mi cuenta familiar');
    expect(el.querySelector('[data-testid="method-FAMILY_ACCOUNT"]')?.textContent).toContain('Se carga a tu cuenta familiar.');
    expect((el.querySelector('[data-testid="method-FAMILY_ACCOUNT"] input') as HTMLInputElement).checked).toBe(true);
    expect(label(el)).toContain('Confirmar pedido · $20.00');
    expect(el.querySelector('[data-testid="simulate-fail"]')).toBeNull();
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body).toMatchObject({ paymentMethod: 'FAMILY_ACCOUNT' });
    checkout.flush({ orders: [{ id: 'o7' }] });
    await settle(fixture);
    http.expectNone('/api/v1/store/payments/process');
    expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { ids: 'o7' } });
  });

  it('says why the family account is not offered when a child has no account', async () => {
    const reason = 'Cuenta familiar no está disponible: Beto Pérez no tiene cuenta en este colegio.';
    const { el } = await render({ familyAccountUnavailable: reason });
    expect(el.querySelector('[data-testid="checkout-family-unavailable"]')?.textContent).toContain(reason);
    expect(el.querySelector('[data-testid="method-FAMILY_ACCOUNT"]')).toBeNull();
  });

  it('a teacher chooses between the two, and the button follows the choice', async () => {
    const { fixture, el } = await render({ methods: ['CARD', 'COUNTER'] });
    expect(el.querySelectorAll('[data-testid^="method-"]')).toHaveLength(2);
    (el.querySelector('[data-testid="method-COUNTER"] input') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(submit(el).textContent).toContain('Confirmar pedido');
  });

  it('pays two children by card: one order each, one payment for both, then the confirmation with both', async () => {
    const { fixture, el } = await render({ children: [ana, beto] }, [line('c1', 'ana', 'Ana'), line('c2', 'beto', 'Beto')]);
    (el.querySelector('[data-testid="delivery-beto-PICKUP"] input') as HTMLInputElement).click();
    fixture.detectChanges();
    const note = el.querySelector('[data-testid="checkout-note"]') as HTMLTextAreaElement;
    note.value = '  Talla para 4.º grado ';
    note.dispatchEvent(new Event('input'));
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body).toEqual({
      schoolId: 's1',
      paymentMethod: 'CARD',
      notes: 'Talla para 4.º grado',
      deliveries: [
        { studentId: 'ana', method: 'CLASSROOM' },
        { studentId: 'beto', method: 'PICKUP' },
      ],
    });
    checkout.flush({ orders: [{ id: 'o1' }, { id: 'o2' }] });
    const payment = http.expectOne('/api/v1/store/payments/process');
    expect(payment.request.body).toEqual({ orderIds: ['o1', 'o2'], simulateSuccess: true });
    payment.flush({ orders: [{ id: 'o1', paymentStatus: 'PAID' }, { id: 'o2', paymentStatus: 'PAID' }] });
    await settle(fixture);
    expect(navigate.mock.calls[0][0]).toEqual(['../order-confirmation']);
    expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { ids: 'o1,o2' } });
  });

  it('a failed payment leaves the order and sends the buyer to it', async () => {
    const { fixture, el } = await render();
    (el.querySelector('[data-testid="simulate-fail"]') as HTMLInputElement).click();
    fixture.detectChanges();
    submit(el).click();
    http.expectOne('/api/v1/store/checkout').flush({ orders: [{ id: 'o2' }] });
    const payment = http.expectOne('/api/v1/store/payments/process');
    expect(payment.request.body).toEqual({ orderIds: ['o2'], simulateSuccess: false });
    payment.flush({ orders: [{ id: 'o2', paymentStatus: 'FAILED' }] });
    await settle(fixture);
    expect(navigate.mock.calls[0][0]).toEqual(['../orders', 'o2']);
    expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { pago: 'fallido' } });
  });

  it('pay at pickup only places the orders', async () => {
    const { fixture, el } = await render({ methods: ['COUNTER'] });
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body).toMatchObject({ paymentMethod: 'COUNTER' });
    checkout.flush({ orders: [{ id: 'o3' }] });
    await settle(fixture);
    http.expectNone('/api/v1/store/payments/process');
    expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { ids: 'o3' } });
  });

  it('says so when the store offers no method', async () => {
    const { el } = await render({ methods: [] });
    expect(el.querySelector('[data-testid="checkout-no-methods"]')?.textContent).toContain('No hay un método de pago');
    expect(submit(el).disabled).toBe(true);
  });
});
