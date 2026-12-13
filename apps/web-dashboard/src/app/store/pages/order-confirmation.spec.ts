import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import OrderConfirmation, { nextSteps } from './order-confirmation';

/** STO-001-S16 FR .18: ¡Pedido recibido!, the number and what happens next. */
describe('OrderConfirmation (STO-001-S16)', () => {
  const pickup = { enabled: true, location: 'Biblioteca E2E', hours: '7:30 a 9:00' };

  it('builds the next steps from pickup and payment', () => {
    expect(nextSteps({ paymentMethod: 'CARD', paymentStatus: 'PAID', pickup })).toEqual([
      'Te avisaremos cuando esté listo para retirar en Biblioteca E2E (7:30 a 9:00).',
      'Pagado con tarjeta.',
    ]);
    expect(nextSteps({ paymentMethod: 'COUNTER', paymentStatus: 'PENDING', pickup })).toEqual([
      'Te avisaremos cuando esté listo para retirar en Biblioteca E2E (7:30 a 9:00).',
      'Pagas al retirarlo.',
    ]);
    expect(nextSteps({ paymentMethod: 'COUNTER', paymentStatus: 'PENDING', pickup: { ...pickup, enabled: false } })).toEqual([
      'Pagas al retirarlo.',
    ]);
    expect(nextSteps({ paymentMethod: 'CARD', paymentStatus: 'PENDING', pickup: null })).toEqual([]);
  });

  it('shows the number, the total, the method and the links', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OrderConfirmation);
    fixture.componentRef.setInput('id', 'o1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/orders/o1').flush({
      id: 'o1',
      numberLabel: 'T-0012',
      total: '20',
      paymentMethod: 'CARD',
      paymentStatus: 'PAID',
      pickup,
    });
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('¡Pedido recibido!');
    expect(el.querySelector('[data-testid="order-number"]')?.textContent).toBe('T-0012');
    expect(el.querySelector('[data-testid="order-method"]')?.textContent).toContain('Tarjeta');
    expect(el.querySelector('[data-testid="next-steps"]')?.textContent).toContain('Pagado con tarjeta.');
    expect(el.textContent).toContain('Ver mis pedidos');
    expect(el.textContent).toContain('Seguir comprando');
    http.verify();
  });
  it('links to the store orders and catalog, not to a path under the confirmation route', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            {
              path: 'store/:schoolSlug',
              children: [{ path: 'order-confirmation/:id', component: OrderConfirmation }],
            },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/store/colegio-e2e/order-confirmation/o1');
    http.expectOne('/api/v1/store/orders/o1').flush({
      id: 'o1',
      numberLabel: 'T-0012',
      total: '20',
      paymentMethod: 'CARD',
      paymentStatus: 'PAID',
      pickup,
    });
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    const hrefs = Array.from((harness.fixture.nativeElement as HTMLElement).querySelectorAll('a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['/store/colegio-e2e/orders', '/store/colegio-e2e']);
    http.verify();
  });
});
