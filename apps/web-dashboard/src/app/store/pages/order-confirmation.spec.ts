import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { nextSteps } from '../store-format';
import OrderConfirmation from './order-confirmation';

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

  it('tells a family-account order was charged and where to pay it (STO-001-S09)', () => {
    expect(nextSteps({ paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PENDING', pickup, deliveryMethod: 'CLASSROOM' })).toEqual([
      'Lo entregamos en su salón cuando esté listo.',
      'Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.',
    ]);
  });

  it('a paid digital order has no pickup step: the codes are ready (STO-001-S10)', () => {
    expect(nextSteps({ paymentMethod: 'CARD', paymentStatus: 'PAID', pickup, deliveryMethod: 'DIGITAL' })).toEqual([
      'Tus entradas ya están listas: guarda los códigos.',
      'Pagado con tarjeta.',
    ]);
    expect(nextSteps({ paymentMethod: 'CARD', paymentStatus: 'FAILED', pickup, deliveryMethod: 'DIGITAL' })).toEqual([]);
  });

  it('a classroom order is delivered in the classroom, not picked up', () => {
    expect(nextSteps({ paymentMethod: 'CARD', paymentStatus: 'PAID', pickup, deliveryMethod: 'CLASSROOM' })).toEqual([
      'Lo entregamos en su salón cuando esté listo.',
      'Pagado con tarjeta.',
    ]);
  });

  const orderA = {
    id: 'o1',
    numberLabel: 'T-0012',
    total: '20',
    paymentMethod: 'CARD',
    paymentStatus: 'PAID',
    deliveryMethod: 'CLASSROOM',
    studentName: 'Ana',
    classGroupName: '7°A E2E',
    pickup,
  };
  const orderB = { ...orderA, id: 'o2', numberLabel: 'T-0013', total: '5', deliveryMethod: 'PICKUP', studentName: 'Beto', classGroupName: null };

  it('shows a row per order, the total, the method and what happens next', async () => {
    TestBed.configureTestingModule({ providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OrderConfirmation);
    fixture.componentRef.setInput('ids', 'o1,o2');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/orders/o1').flush(orderA);
    http.expectOne('/api/v1/store/orders/o2').flush(orderB);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = Array.from(el.querySelectorAll('[data-testid="order-row"]')).map((r) => r.textContent?.replace(/\s+/g, ' ').trim());
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('T-0012 · Para Ana · En su salón · 7°A E2E · $20.00');
    expect(rows[1]).toContain('T-0013 · Para Beto · Retiro en la tienda · $5.00');
    expect(el.textContent).toContain('¡Pedido recibido!');
    expect(el.querySelector('[data-testid="order-total"]')?.textContent?.replace(/\s+/g, ' ')).toContain('$25.00');
    expect(el.querySelector('[data-testid="order-method"]')?.textContent).toContain('Tarjeta');
    const steps = el.querySelector('[data-testid="next-steps"]')?.textContent ?? '';
    expect(steps).toContain('Lo entregamos en su salón cuando esté listo.');
    expect(steps).toContain('Te avisaremos cuando esté listo para retirar en Biblioteca E2E (7:30 a 9:00).');
    expect(steps).toContain('Pagado con tarjeta.');
    expect(el.textContent).toContain('Ver mis pedidos');
    http.verify();
  });

  it('links to the store orders and catalog, not to a path under the confirmation route', async () => {
    TestBed.configureTestingModule({
      providers: [provideI18n(), 
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            {
              path: 'store/:schoolSlug',
              children: [{ path: 'order-confirmation', component: OrderConfirmation }],
            },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/store/colegio-e2e/order-confirmation?ids=o1');
    http.expectOne('/api/v1/store/orders/o1').flush(orderA);
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    const hrefs = Array.from((harness.fixture.nativeElement as HTMLElement).querySelectorAll('a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['/store/colegio-e2e/orders', '/store/colegio-e2e']);
    http.verify();
  });
});
