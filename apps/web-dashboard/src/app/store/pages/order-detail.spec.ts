import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { Confirmation, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import OrderDetail from './order-detail';

/** STO-001-S16: the order page shows the note and method, *Pagar* and *Cancelar pedido* (BR .10, .19). */
describe('OrderDetail (STO-001-S16)', () => {
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn(() => of(true));
  const base = {
    id: 'o1',
    numberLabel: 'T-0012',
    createdAt: '2026-12-10T15:00:00.000Z',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    paymentMethod: 'CARD',
    total: '20',
    notes: 'Talla para 4.º grado',
    pickupCode: null,
    cancelReason: null,
    items: [{ id: 'i1', quantity: 2, unitPrice: '10', variantLabel: 'M', product: { name: 'Polo E2E' } }],
  };

  async function render(order: Record<string, unknown>, query: Record<string, string> = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => query[k] ?? null } } } },
      ],
    });
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OrderDetail);
    fixture.componentRef.setInput('id', 'o1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/orders/o1').flush({ ...base, ...order });
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  async function settle(fixture: { detectChanges: () => void }) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  afterEach(() => http.verify());

  it('shows the note, the method and Pago pendiente with Pagar and Cancelar pedido', async () => {
    const { el } = await render({});
    expect(q(el, 'order-notes')?.textContent).toContain('Talla para 4.º grado');
    expect(q(el, 'order-method')?.textContent).toContain('Tarjeta');
    expect(q(el, 'order-payment')?.textContent).toContain('Pago pendiente');
    expect(q(el, 'pay-order')).not.toBeNull();
    expect(q(el, 'cancel-order')).not.toBeNull();
  });

  it('says who it is for: a child, Para mí for an own purchase, — for a guardian without a child', async () => {
    expect(q((await render({ studentName: 'Ana', forSelf: false })).el, 'order-for')?.textContent).toContain('Para Ana');
    TestBed.resetTestingModule();
    expect(q((await render({ studentName: null, forSelf: true })).el, 'order-for')?.textContent).toContain('Para mí');
    TestBed.resetTestingModule();
    expect(q((await render({ studentName: null, forSelf: false })).el, 'order-for')?.textContent?.trim()).toBe('—');
  });

  it('after a failed payment says so, until it is paid', async () => {
    const { el } = await render({ paymentStatus: 'FAILED' }, { pago: 'fallido' });
    expect(q(el, 'payment-failed')?.textContent).toContain(
      'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.',
    );
  });

  it('a paid order has no Pagar, and a pay-at-pickup order reads Pagas al retirar', async () => {
    const paid = await render({ paymentStatus: 'PAID', status: 'CONFIRMED' });
    expect(q(paid.el, 'pay-order')).toBeNull();
    expect(q(paid.el, 'cancel-order')).not.toBeNull();
    TestBed.resetTestingModule();
    const counter = await render({ paymentMethod: 'COUNTER' });
    expect(q(counter.el, 'order-payment')?.textContent).toContain('Pagas al retirar');
    expect(q(counter.el, 'pay-order')).toBeNull();
  });

  it('offers no cancel once the store started on it, and none for a cancelled or delivered order', async () => {
    for (const status of ['PROCESSING', 'READY', 'DELIVERED', 'CANCELLED']) {
      TestBed.resetTestingModule();
      const { el } = await render({ status, paymentStatus: 'PAID' });
      expect(q(el, 'cancel-order')).toBeNull();
    }
  });

  it('Pagar runs the payment and reloads', async () => {
    const { fixture, el } = await render({});
    q(el, 'pay-order')!.click();
    const payment = http.expectOne('/api/v1/store/payments/process');
    expect(payment.request.body).toEqual({ orderIds: ['o1'], simulateSuccess: true });
    payment.flush({});
    await settle(fixture);
    http.expectOne('/api/v1/store/orders/o1').flush({ ...base, status: 'CONFIRMED', paymentStatus: 'PAID' });
    await settle(fixture);
    expect(q(el, 'order-payment')?.textContent).toContain('Pagado');
    expect(q(el, 'pay-order')).toBeNull();
  });

  it('Cancelar pedido asks first, cancels and shows the order as Cancelado', async () => {
    const { fixture, el } = await render({});
    q(el, 'cancel-order')!.click();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: '¿Cancelar el pedido T-0012?' }));
    http.expectOne('/api/v1/store/orders/o1/cancel').flush({});
    await settle(fixture);
    http.expectOne('/api/v1/store/orders/o1').flush({ ...base, status: 'CANCELLED', paymentStatus: 'PENDING' });
    await settle(fixture);
    expect(q(el, 'order-status')?.textContent).toContain('Cancelado');
    expect(q(el, 'cancel-order')).toBeNull();
  });

  it('does not cancel when the buyer says no', async () => {
    confirm.mockReturnValueOnce(of(false));
    const { el } = await render({});
    q(el, 'cancel-order')!.click();
    http.expectNone('/api/v1/store/orders/o1/cancel');
  });
});
