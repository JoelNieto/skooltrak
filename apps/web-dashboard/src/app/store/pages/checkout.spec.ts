import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Storefront } from '../storefront.service';
import Checkout from './checkout';

/** STO-001-S16 FR .18 / BR .14: summary, pickup place, note, the offered methods and one button. */
describe('Checkout (STO-001-S16)', () => {
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;
  const cartLines = [{ id: 'c1', quantity: 2, product: { name: 'Polo E2E', price: '10' }, variant: { label: 'M', stock: 5 } }];

  async function render(methods: string[]) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const school = TestBed.inject(SchoolContext);
    school.currentSchoolId.set('s1');
    school.currencyCode.set('USD');
    TestBed.inject(Storefront).info.set({
      status: 'OPEN',
      pickupEnabled: true,
      pickupLocation: 'Biblioteca E2E',
      pickupHours: '7:30 a 9:00',
    } as never);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Checkout);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/cart').flush(cartLines);
    http.expectOne((r) => r.url === '/api/v1/store/checkout/options').flush({ methods });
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

  it('shows the summary, the pickup place and no fake card form', async () => {
    const { el } = await render(['CARD']);
    expect(el.querySelector('[data-testid="checkout-lines"]')?.textContent).toContain('Polo E2E');
    expect(el.querySelector('[data-testid="checkout-total"]')?.textContent).toContain('20.00');
    expect(el.querySelector('[data-testid="checkout-pickup"]')?.textContent).toContain('Biblioteca E2E (7:30 a 9:00)');
    expect(el.textContent).not.toContain('Nombre en la tarjeta');
    expect(el.textContent).not.toContain('simulado');
  });

  it('with card only offers Tarjeta, a "Pagar" button and the failed-payment switch', async () => {
    const { el } = await render(['CARD']);
    expect(el.querySelectorAll('input[type="radio"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="method-CARD"]')?.textContent).toContain('Tarjeta');
    expect(label(el)).toContain('Pagar USD 20.00');
    expect(el.querySelector('[data-testid="simulate-fail"]')).not.toBeNull();
  });

  it('with only pay at pickup says "Confirmar pedido" and has no failed-payment switch', async () => {
    const { el } = await render(['COUNTER']);
    expect(el.querySelector('[data-testid="method-COUNTER"]')?.textContent).toContain('Pagar al retirar');
    expect(label(el)).toContain('Confirmar pedido · USD 20.00');
    expect(el.querySelector('[data-testid="simulate-fail"]')).toBeNull();
  });

  it('a teacher chooses between the two, and the button follows the choice', async () => {
    const { fixture, el } = await render(['CARD', 'COUNTER']);
    expect(el.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    (el.querySelector('[data-testid="method-COUNTER"] input') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(submit(el).textContent).toContain('Confirmar pedido');
  });

  it('pays by card: places the order with the trimmed note, runs the payment and goes to the confirmation', async () => {
    const { fixture, el } = await render(['CARD']);
    const note = el.querySelector('[data-testid="checkout-note"]') as HTMLTextAreaElement;
    note.value = '  Talla para 4.º grado ';
    note.dispatchEvent(new Event('input'));
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body).toEqual({ schoolId: 's1', paymentMethod: 'CARD', notes: 'Talla para 4.º grado' });
    checkout.flush({ id: 'o1' });
    const payment = http.expectOne('/api/v1/store/payments/process');
    expect(payment.request.body).toEqual({ orderId: 'o1', simulateSuccess: true });
    payment.flush({ id: 'o1', paymentStatus: 'PAID' });
    await settle(fixture);
    expect(navigate.mock.calls[0][0]).toEqual(['../order-confirmation', 'o1']);
  });

  it('a failed payment leaves the order and sends the buyer to it', async () => {
    const { fixture, el } = await render(['CARD']);
    (el.querySelector('[data-testid="simulate-fail"]') as HTMLInputElement).click();
    fixture.detectChanges();
    submit(el).click();
    http.expectOne('/api/v1/store/checkout').flush({ id: 'o2' });
    const payment = http.expectOne('/api/v1/store/payments/process');
    expect(payment.request.body).toEqual({ orderId: 'o2', simulateSuccess: false });
    payment.flush({ id: 'o2', paymentStatus: 'FAILED' });
    await settle(fixture);
    expect(navigate.mock.calls[0][0]).toEqual(['../orders', 'o2']);
    expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { pago: 'fallido' } });
  });

  it('pay at pickup only places the order', async () => {
    const { fixture, el } = await render(['COUNTER']);
    submit(el).click();
    const checkout = http.expectOne('/api/v1/store/checkout');
    expect(checkout.request.body).toMatchObject({ paymentMethod: 'COUNTER' });
    checkout.flush({ id: 'o3' });
    await settle(fixture);
    http.expectNone('/api/v1/store/payments/process');
    expect(navigate.mock.calls[0][0]).toEqual(['../order-confirmation', 'o3']);
  });

  it('says so when the store offers no method', async () => {
    const { el } = await render([]);
    expect(el.querySelector('[data-testid="checkout-no-methods"]')?.textContent).toContain('No hay un método de pago');
    expect(submit(el).disabled).toBe(true);
  });
});
